"""Windows API sidecar. The desktop window serves the UI from its own assembly."""
import os
import secrets
import socket
import sys
import threading
import time
from pathlib import Path


def configure():
    local = Path(os.environ["LOCALAPPDATA"])
    previous = local / "ChaoShiYuJi"
    default_home = previous if previous.is_dir() else local / "ZiLiHangJian"
    home = Path(os.getenv("ZLHJ_HOME") or os.getenv("CSYJ_HOME") or default_home)
    from dotenv import load_dotenv
    load_dotenv(home / ".env")
    for name in ("data", "log", "export", "upload"):
        directory = home / (name if name == "data" else name + "s")
        directory.mkdir(parents=True, exist_ok=True)
        os.environ[f"XR_{name.upper()}_DIR"] = str(directory)
    os.environ["XR_HOST"] = "127.0.0.1"
    os.environ["XR_TEST_MODE"] = "false"
    from backend.app import trend_scheduler
    # schtasks names are system-wide. Never replace the Web edition's tasks.
    trend_scheduler.TASKS = {t: name + "-Desktop" for t, name in trend_scheduler.TASKS.items()}


def bind_local():
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        sock.bind(("127.0.0.1", 18765))
    except OSError:
        sock.bind(("127.0.0.1", 0))
    return sock


def upgrade_database():
    from alembic import command
    from sqlalchemy import inspect
    from backend.app.archives import migration_config
    from backend.app.database import Base, engine
    from backend.app import models  # noqa: F401

    cfg = migration_config()
    with engine.connect() as connection:
        # Ensure SQLite commits DDL and its Alembic revision together.
        connection.exec_driver_sql("BEGIN IMMEDIATE")
        cfg.attributes["connection"] = connection
        schema = inspect(connection)
        tables = set(schema.get_table_names())
        revision = ("alembic_version" in tables and
                    connection.exec_driver_sql("SELECT version_num FROM alembic_version").first())
        if not revision and "app_settings" in tables:
            # Older desktop builds initialized the ORM tables before running migrations.
            # Only adopt that layout if every pre-archives model table has its expected columns.
            for table in Base.metadata.sorted_tables:
                if table.name == "style_archives" and table.name not in tables:
                    continue
                if (table.name not in tables or
                        {column.name for column in table.columns} !=
                        {column["name"] for column in schema.get_columns(table.name)}):
                    raise RuntimeError(f"本地数据库没有版本记录，且表结构与旧版不匹配：{table.name}")
            command.stamp(cfg, "d6f8a0b2c416")
        command.upgrade(cfg, "head")
        connection.commit()


def serve(sock):
    import uvicorn
    from starlette.responses import JSONResponse
    from backend.app.config import instance_id, settings
    from backend.app.main import app
    from backend.app.prompt_registry import load_registry

    load_registry()
    # Deliver the per-launch credential through the redirected pipe, never
    # through a URL, web storage, command line, or a file in the profile.
    session = secrets.token_hex(32)
    header = b"x-csyj-session"

    async def desktop_app(scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/api/"):
            values = [value for key, value in scope["headers"] if key == header]
            if len(values) != 1 or not secrets.compare_digest(values[0], session.encode("ascii")):
                await JSONResponse({"detail": "请从桌面应用访问工作台"}, status_code=403)(scope, receive, send)
                return
            scope["headers"] = [(key, value) for key, value in scope["headers"] if key != header]
        await app(scope, receive, send)

    class DesktopServer(uvicorn.Server):
        async def startup(self, sockets=None):
            await super().startup(sockets=sockets)
            if self.started:
                print(f"READY {settings.port} {instance_id()} {session}", flush=True)

    server = DesktopServer(uvicorn.Config(
        desktop_app, host=settings.host, port=settings.port, loop="asyncio", http="h11",
        ws="none", lifespan="on", log_config=None, access_log=False,
        timeout_graceful_shutdown=4,
    ))

    def watch_owner():
        # EOF also arrives if the desktop process crashes. No HTTP shutdown route.
        try:
            os.read(sys.stdin.fileno(), 1)
        finally:
            server.should_exit = True
            time.sleep(10)
            os._exit(1)

    threading.Thread(target=watch_owner, daemon=True).start()
    upgrade_database()
    if not server.should_exit:
        server.run(sockets=[sock])


if __name__ == "__main__":
    if sys.argv[1:2] == ["--worker"]:
        configure()
        from backend.app.trend_worker import main
        del sys.argv[1]
        main()
    elif sys.argv[1:] == ["--desktop"]:
        with bind_local() as listener:
            os.environ["XR_PORT"] = str(listener.getsockname()[1])
            configure()
            serve(listener)
    else:
        sys.exit("Launch ZiLiHangJian.exe")
