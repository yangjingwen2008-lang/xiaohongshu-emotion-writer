import json
from base64 import b64decode
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from backend.app.article_import import ArticleImportError, parse_article
from backend.app.database import Base, engine
from backend.app.main import app
from backend.app.ocr import OcrError
from backend.app.security import secret_store


def docx(body):
    file = BytesIO()
    with ZipFile(file, "w") as archive:
        archive.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/'
                         'wordprocessingml/2006/main"><w:body>' + body + "</w:body></w:document>")
    return file.getvalue()


def no_ocr():
    pytest.fail("A document with a text layer should not call any image recognition tool")


def test_documents_preserve_chinese_text_and_reading_order():
    document = docx("<w:p><w:r><w:t>雨</w:t><w:t>停了。</w:t></w:r></w:p>"
                    "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>天晴。</w:t></w:r></w:p></w:tc></w:tr></w:tbl>")
    assert parse_article("训练.DOCX", document, no_ocr) == "雨停了。\n天晴。"
    for encoding in ["utf-8-sig", "utf-16", "gb18030"]:
        assert parse_article("随笔.TXT", "窗外的雨\r\n还在落".encode(encoding), no_ocr) == "窗外的雨\n还在落"
    assert parse_article("excerpt.md", ("雨" * 20001).encode(), no_ocr) == "雨" * 20001


def test_native_word_97_document_reads_chinese_and_latin_paragraphs():
    file = Path(__file__).parent / "fixtures" / "training-word97.doc"
    assert parse_article(file.name, file.read_bytes(), no_ocr).splitlines() == [
        "雨从清晨落到傍晚。", "她把窗台上的书收好，等末班车经过。", "The evening rain, 2468.",
    ]


@pytest.mark.parametrize(("name", "data"), [("x.png", b"hello"), ("x.docx", b"PK"), ("x.doc", b"plain text"),
                                           ("x.txt", b"PK\0\0"), ("x.pdf", b"pdf"), ("x.exe", b"file")])
def test_invalid_files_are_not_accepted_as_training_text(name, data):
    with pytest.raises((ArticleImportError, OcrError)):
        parse_article(name, data, no_ocr)


def image_bytes(fmt="PNG"):
    file = BytesIO()
    image = Image.new("RGB", (360, 120), "white")
    ImageDraw.Draw(image).text((20, 20), "OCR 2468", fill="black")
    image.save(file, fmt)
    return file.getvalue()


@contextmanager
def recognition_server():
    calls = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            calls.append((self.path, self.headers, body))
            if self.path.endswith("/ocr"):
                raw = body["file"]
                reply = {"result": {"ocrResults": [{"prunedResult": {"rec_texts": ["OCR 2468"]}}]}}
            elif self.path.endswith("/messages"):
                raw = body["messages"][0]["content"][0]["source"]["data"]
                reply = {"content": [{"type": "text", "text": "OCR 2468"}], "stop_reason": "end_turn"}
            else:
                raw = body["messages"][0]["content"][1]["image_url"]["url"].split(",", 1)[1]
                reply = {"choices": [{"message": {"content": "OCR 2468"}, "finish_reason": "stop"}]}
            assert Image.open(BytesIO(b64decode(raw, validate=True))).format in {"JPEG", "PNG"}
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(reply).encode())

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}", calls
        finally:
            server.shutdown()
            thread.join()


@pytest.fixture
def client(monkeypatch):
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    keys = {}
    monkeypatch.setattr(secret_store, "read_credential", keys.get)
    monkeypatch.setattr(secret_store, "write_credential", keys.__setitem__)
    return TestClient(app)


@pytest.mark.parametrize(("mode", "path", "key_header"), [
    ("paddle", "/ocr", "Authorization"), ("openai", "/v1/chat/completions", "Authorization"),
    ("anthropic", "/v1/messages", "x-api-key"),
])
def test_saved_tool_serves_training_and_screenshots(client, mode, path, key_header):
    assert client.get("/api/setup/ocr").json()["mode"] == "windows"
    with recognition_server() as (base, calls):
        fields = {"mode": mode, "base_url": base + path, "model": "" if mode == "paddle" else "vision-model"}
        saved = client.post("/api/setup/ocr", json={**fields, "api_key": "sample-test-key"})
        assert saved.status_code == 200
        assert saved.json()["profiles"][mode]["key_configured"] and "sample-test-key" not in saved.text
        assert not calls
        result = client.post("/api/setup/ocr/test", json=fields)
        assert result.json() == {"text": "OCR 2468"}
        assert calls[0][0] == path and calls[0][1][key_header].endswith("sample-test-key")

        archive = client.post("/api/style-archives", json={"name": "测试风格"}).json()["id"]
        for filename, fmt in (("a.png", "PNG"), ("b.JEPG", "JPEG"), ("c.pdf", "PDF")):
            result = client.post(f"/api/style-training/import?archive={archive}",
                                 files={"file": (filename, image_bytes(fmt))})
            assert result.json() == {"text": "OCR 2468"}
        assert client.get(f"/api/style-training/proposals?archive={archive}").json() == []
        run = client.post("/api/ocr/trends", files={"file": ("trend.png", image_bytes())}).json()
        assert run["provider"] == mode and run["status"] == "pending_confirmation"
        assert run["engine_metadata"]["local_only"] is True

        other = {**fields, "base_url": base + "/another-service"}
        assert client.post("/api/setup/ocr/test", json=other).status_code == 200
        assert calls[-1][1].get(key_header) is None
        assert client.get("/api/setup/ocr").json()["base_url"] == fields["base_url"]
        repeated = client.post("/api/ocr/trends", files={"file": ("again.png", image_bytes())}).json()
        assert repeated["id"] == run["id"]
        client.post("/api/setup/ocr", json=other).raise_for_status()
        changed = client.post("/api/ocr/trends", files={"file": ("again.png", image_bytes())}).json()
        assert changed["id"] != run["id"]
        restored = client.post("/api/setup/ocr", json={"mode": "windows"}).json()
        assert restored["profiles"][mode]["base_url"] == other["base_url"]


def test_bad_remote_settings_cannot_disrupt_text_import(client):
    bad = client.post("/api/setup/ocr", json={"mode": "openai", "model": "vision",
                                              "base_url": "http://example.com", "api_key": "private-test-value"})
    assert bad.status_code == 422 and "private-test-value" not in bad.text
    assert client.post("/api/style-training/import", files={"file": ("一篇.txt", "你好".encode())}).json() == {"text": "你好"}
