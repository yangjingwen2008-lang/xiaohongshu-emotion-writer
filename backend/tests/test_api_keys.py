import logging

import httpx
import keyring
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from backend.app.config import settings
from backend.app.database import Base, SessionLocal, engine
from backend.app.main import app
from backend.app.routes.system import WritingSetup, save_writing_setup
from backend.app.schemas import SetupRequest
from backend.app.security import LEGACY_SERVICE_NAME, SERVICE_NAME, RedactingFilter, secret_store


@pytest.fixture
def keys(test_credentials):
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    return test_credentials


def test_renamed_credentials_prefer_new_entry_and_preserve_legacy_on_rollback(monkeypatch):
    username = "deepseek_api_key"
    entries = {(LEGACY_SERVICE_NAME, username): "old-key"}
    monkeypatch.setattr(keyring, "get_password", lambda service, user: entries.get((service, user)))
    monkeypatch.setattr(keyring, "set_password", lambda service, user, key: entries.update({(service, user): key}))
    monkeypatch.setattr(keyring, "delete_password", lambda service, user: entries.pop((service, user)))

    assert secret_store.get("deepseek") == "old-key"
    with pytest.raises(RuntimeError, match="cancel"):
        with secret_store.updating({"deepseek": "new-key"}):
            assert secret_store.get("deepseek") == "new-key"
            raise RuntimeError("cancel")
    assert entries == {(LEGACY_SERVICE_NAME, username): "old-key"}
    secret_store.set("deepseek", "saved-key")
    assert entries[SERVICE_NAME, username] == secret_store.get("deepseek") == "saved-key"
    assert entries[LEGACY_SERVICE_NAME, username] == "old-key"


def test_padded_keys_are_trimmed_and_blanks_do_not_overwrite_credentials(keys):
    client = TestClient(app)
    body = {"tavily_api_key": "  test-search  ", "deepseek_api_key": " write-demo ", "deepseek_model": " test "}
    assert client.post("/api/setup", json=body).status_code == 200
    assert keys == {"tavily_api_key": "test-search", "deepseek_api_key": "write-demo"}
    assert "test-search" not in repr(SetupRequest(**body))
    assert client.post("/api/setup", json={**body, "tavily_api_key": "   ", "deepseek_api_key": "\t"}).is_success
    status = client.get("/api/setup/status")
    assert keys == {"tavily_api_key": "test-search", "deepseek_api_key": "write-demo"}
    assert status.json()["deepseek_model"] == "test"
    assert status.json()["tavily_configured"] and status.json()["writing_configured"]
    assert "test-search" not in status.text and "write-demo" not in status.text


@pytest.mark.parametrize(("route", "body", "field"), [
    ("writing", {"provider": "qwen"}, "api_key"),
    ("", {"deepseek_model": "test", "deepseek_api_key": "valid-first"}, "tavily_api_key"),
    ("image", {"enabled": False}, "api_key"),
    ("ocr", {"mode": "paddle", "base_url": "http://localhost:8080"}, "api_key"),
])
@pytest.mark.parametrize("invalid", ["secret-demo\nsecond", "Bearer secret-demo", "secret-demo中文"])
def test_keys_are_validated_before_storing_without_echo(keys, route, body, field, invalid):
    path = "/api/setup" + ("/" + route if route else "")
    response = TestClient(app).post(path, json={**body, field: invalid})
    assert response.status_code in {400, 422}
    assert "secret-demo" not in response.text and "valid-first" not in response.text
    assert not keys


def test_keyring_failure_does_not_report_success_or_expose_credentials(monkeypatch, keys):
    client = TestClient(app, raise_server_exceptions=False)

    def fail(*args):
        raise OSError("simulated failure for private-example")

    for setter in (fail, lambda *args: None):
        monkeypatch.setattr(keyring, "set_password", setter)
        result = client.post("/api/setup/writing", json={"provider": "qwen", "api_key": "private-example"})
        assert result.status_code == 503 and "private-example" not in result.text
        assert client.get("/api/setup/status").json()["writing_provider"] == "deepseek"
    monkeypatch.setattr(keyring, "get_password", fail)
    monkeypatch.setattr(settings, "qwen_api_key", "   fallback-demo   ")
    assert secret_store.get("qwen") == "fallback-demo"
    assert "fallback-demo" not in repr(settings)
    monkeypatch.setattr(settings, "qwen_api_key", "  ")
    assert secret_store.get("qwen") is None


@pytest.mark.parametrize("old", [None, "original"])
def test_failed_writing_commit_restores_previous_credential(keys, monkeypatch, old):
    if old:
        keys["openai_api_key"] = old

    def fail():
        raise OperationalError("commit", {}, Exception("disk full"))

    with SessionLocal() as db:
        monkeypatch.setattr(db, "commit", fail)
        with pytest.raises(HTTPException) as error:
            save_writing_setup(WritingSetup(provider="openai", api_key="changed"), db)
        assert error.value.status_code == 503
    assert keys.get("openai_api_key") == old


@pytest.mark.parametrize("text", [
    "Authorization: Bearer private-example==",
    '{"api_key": "private-example"}',
    "x-api-key: private-example",
])
def test_log_redaction_does_not_leave_the_token_behind(text):
    record = logging.makeLogRecord({"msg": "request %s", "args": (text,)})
    assert RedactingFilter().filter(record)
    assert "private-example" not in record.getMessage()


def test_second_key_failure_rolls_back_first_key_and_model(keys, monkeypatch):
    keys["deepseek_api_key"] = "old-write"
    original = keyring.set_password

    def fail_second(service, name, value):
        original(service, name, value)
        if name == "tavily_api_key":
            raise OSError("write failed after updating credential")

    monkeypatch.setattr(keyring, "set_password", fail_second)
    client = TestClient(app)
    body = {"deepseek_api_key": "next-write", "tavily_api_key": "next-search", "deepseek_model": "changed"}
    assert client.post("/api/setup", json=body).status_code == 503
    assert keys == {"deepseek_api_key": "old-write"}
    assert client.get("/api/setup/status").json()["deepseek_model"] == settings.deepseek_model


def test_oversized_key_is_rejected_without_truncation_and_blank_model_cannot_replace_existing_key(keys):
    client = TestClient(app)
    keys["openai_api_key"] = "saved"
    response = client.post("/api/setup/writing", json={"provider": "openai", "api_key": "a" * 513})
    assert response.status_code == 400 and "a" * 50 not in response.text
    assert client.post("/api/setup", json={"deepseek_model": "   ", "tavily_api_key": "key"}).status_code == 422
    assert keys == {"openai_api_key": "saved"}


@pytest.mark.parametrize("bad_response", [[], {"error": "test-search"}, {"results": {}}, {"results": [{"score": "invalid"}]}])
def test_search_connection_rejects_malformed_success_responses_without_disclosing_data(keys, monkeypatch, bad_response):
    keys["tavily_api_key"] = "test-search"
    calls = []

    def respond(request):
        calls.append(request)
        return httpx.Response(200, json=bad_response)

    client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: client(transport=httpx.MockTransport(respond), **kwargs))
    response = TestClient(app).post("/api/setup/test/tavily")
    assert response.status_code == 502
    assert "test-search" not in response.text
    assert len(calls) == 1 and calls[0].headers["Authorization"] == "Bearer test-search"


def test_usage_errors_do_not_invalidate_a_successful_writing_response(monkeypatch, keys):
    keys["deepseek_api_key"] = "test-writing"

    def respond(request):
        assert request.headers["Authorization"] == "Bearer test-writing"
        return httpx.Response(200, json={
            "choices": [{"message": {"content": '{"ok":true}'}}],
            "usage": {"prompt_tokens": "unknown", "completion_tokens": {}},
        })

    client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: client(transport=httpx.MockTransport(respond), **kwargs))
    response = TestClient(app).post("/api/setup/test/writing")
    assert response.status_code == 200 and response.json()["ok"]
    assert "test-writing" not in response.text
