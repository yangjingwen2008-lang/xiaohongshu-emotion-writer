"""Exercise the installer payload without registering it in the developer's profile."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import zipfile
from contextlib import contextmanager
from functools import partial
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

root = Path(__file__).resolve().parents[1]
setup = root / "release/windows/ZiLiHangJian-Setup-x64.exe"
work = Path(tempfile.mkdtemp(prefix="验收 ", dir=root / ".work/desktop"))
app = work / "字里行间"
home = work / "profile"
env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("XR_", "PYTHON"))}
env.update(ZLHJ_HOME=str(home), PATH=r"C:\Windows\System32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0")
local = build_opener(ProxyHandler({}))


def fetch(port, route, payload=None, *, session=None):
    data = json.dumps(payload).encode() if payload else None
    req = Request(f"http://127.0.0.1:{port}/{route}", data, {"Content-Type": "application/json"})
    if session:
        req.add_header("X-CSYJ-Session", session)
    with local.open(req, timeout=10) as response:
        return response.read()


def expect_error(port, route, status, session=None):
    try:
        fetch(port, route, session=session)
    except HTTPError as exc:
        assert exc.code == status, route
    else:
        raise AssertionError(f"Desktop HTTP server exposed /{route}")


@contextmanager
def service():
    binary = app / "service/RainService.exe"
    with (work / "server.log").open("ab") as log:
        child = subprocess.Popen([binary, "--desktop"], cwd=work, stdin=subprocess.PIPE,
                                 stdout=subprocess.PIPE, stderr=log, env=env,
                                 creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            line = child.stdout.readline().decode("ascii").split()
            assert len(line) == 4 and line[0] == "READY" and len(line[3]) == 64, work
            port = int(line[1])
            get = partial(fetch, port, session=line[3])
            health = json.loads(get("api/health"))
            assert health["app"] == "字里行间" and health["status"] == "ok" and health["instance_id"] == line[2]
            yield port, get
        finally:
            child.stdin.close()
            try:
                assert child.wait(timeout=12) == 0, work
            except subprocess.TimeoutExpired:
                child.kill()
                raise
            child.stdout.close()
        with socket.socket() as probe:
            probe.settimeout(0.4)
            assert probe.connect_ex(("127.0.0.1", port)) != 0


def main():
    print(work, flush=True)
    # Simulate a 0.2.0 upgrade with an unrelated file next to the old UI.
    legacy = app / "service/_internal"
    previous = ["frontend/dist/index.html", "frontend/dist/assets/index-CcM2H_kd.js",
                "backend/migrations/env.py", "backend/prompts/registry.json",
                "backend/plugins/manifests/deepseek-llm.json"]
    for file in [app / "ChaoShiYuJi.exe", app / "service/RainService.exe", *[legacy / path for path in previous]]:
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(b"old")
    sentinel = legacy / "frontend/dist/keep.txt"
    sentinel.write_bytes(b"preserve")
    # NSIS consumes an unquoted /D= through the end of the command line, even with spaces.
    subprocess.run(f'"{setup}" /S /EXTRACT /D={app}', cwd=work, env=env,
                   check=True, timeout=100, creationflags=subprocess.CREATE_NO_WINDOW)
    stage = root / ".work/desktop/app"
    for source in stage.rglob("*"):
        if source.is_file():
            assert source.read_bytes() == (app / source.relative_to(stage)).read_bytes(), source
    assert not (app / "Uninstall.exe").exists()
    assert not (app / "ChaoShiYuJi.exe").exists()
    assert sentinel.read_bytes() == b"preserve"
    assert not any((legacy / path).exists() for path in previous)
    forbidden = {".html", ".js", ".css", ".map", ".tsx", ".py", ".woff2", ".pack"}
    assert not any(file.suffix.lower() in forbidden for file in app.rglob("*") if file.is_file())
    pack = root / ".work/desktop/web.pack"
    assert pack.read_bytes() in (app / "ZiLiHangJian.exe").read_bytes()
    dist = root / ".work/desktop/web"
    with zipfile.ZipFile(pack) as bundle:
        for file in dist.rglob("*"):
            if file.is_file():
                assert bundle.read(file.relative_to(dist).as_posix()) == file.read_bytes(), file
    print("PASS upgrade cleanup, extracted package and embedded UI match staging", flush=True)
    with socket.socket() as busy:
        try:
            busy.bind(("127.0.0.1", 18765))
            busy.listen()
        except OSError:
            pass
        with service() as (port, get):
            assert port not in (8765, 18765)
            routes = [file.relative_to(dist).as_posix() for file in dist.rglob("*") if file.is_file()]
            for route in ["", "docs", "redoc", "openapi.json", *routes]:
                expect_error(port, route, 404)
            expect_error(port, "api/contents", 403)
            expect_error(port, "api/plugins/manifests", 403, "0" * 64)
            previous_session = get.keywords["session"]
            for route in ("setup/status", "contents", "style-archives", "plugins/manifests",
                          "plugins/tools", "trends/candidates", "style-training/profile"):
                json.loads(get("api/" + route))
            catalog = json.loads(get("api/style-archives"))
            assert [item["name"] for item in catalog] == ["默认风格", "薄瓷 · 日本文学"]
            porcelain = "?archive=" + catalog[1]["id"]
            preset = json.loads(get("api/style-training/profile" + porcelain))
            boundary = json.loads(get("api/editorial-constitution" + porcelain))
            assert preset["version"] == boundary["version"] == 1
            assert [len(preset["rules"][key]) for key in ("core_rules", "manual_preferences", "manual_avoid_patterns")] == [4, 2, 2]
            assert sum(map(len, boundary["sections"].values())) == 22
            assert json.loads(get("api/style-training/profile"))["version"] == 0
            archive = json.loads(get("api/style-archives", {"name": "桌面测试"}))["id"]
            assert json.loads(get("api/contents?archive=" + archive)) == []
            assert (home / f"data/style_archives/{archive}.db").is_file()
    with service() as (port, get):
        expect_error(port, "api/style-archives", 403, previous_session)
        assert archive in [item["id"] for item in json.loads(get("api/style-archives"))]
        assert json.loads(get("api/style-training/profile" + porcelain)) == preset
        assert json.loads(get("api/editorial-constitution" + porcelain)) == boundary
    print("PASS separate port, protected API, session rotation, migrations, persistence, shutdown", flush=True)
    subprocess.run([app / "service/RainService.exe", "--worker", "--help"], env=env, cwd=work,
                   check=True, timeout=20, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
    result = subprocess.run([app / "ZiLiHangJian.exe", "--smoke-test"], cwd=work, env=env, timeout=100)
    log = (home / "logs/desktop.log").read_text(encoding="utf-8")
    assert result.returncode == 0 and "PASS WebView2 React" in log, log[-1800:]
    assert "Finished server process" in log, log[-1000:]
    print("PASS scheduled worker entry, WebView2, React, graceful close")
    legacy_database = os.getenv("CSYJ_SMOKE_LEGACY_DB")
    if legacy_database:
        legacy_home = work / "legacy-profile"
        (legacy_home / "data").mkdir(parents=True)
        shutil.copyfile(legacy_database, legacy_home / "data/chaoshi_yuji.db")
        env["ZLHJ_HOME"] = str(legacy_home)
        for _ in range(2):
            with service() as (_, get):
                archives = json.loads(get("api/style-archives"))
                assert any(item["id"] == "default" for item in archives)
        assert not (legacy_home / "data/zili_hangjian.db").exists()
        print("PASS recovered an unversioned desktop database and relaunched")


if __name__ == "__main__":
    main()
