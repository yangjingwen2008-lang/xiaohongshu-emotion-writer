from collections.abc import Generator

from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings


settings.ensure_directories()
# Open existing databases in place, including their SQLite WAL and shared-memory files.
_legacy_database = settings.data_dir / "chaoshi_yuji.db"
_database = _legacy_database if _legacy_database.is_file() else settings.data_dir / "zili_hangjian.db"
DATABASE_URL = f"sqlite:///{_database.as_posix()}"


class Base(DeclarativeBase):
    pass


def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


def sqlite_engine(url: str):
    result = create_engine(url, connect_args={"check_same_thread": False, "timeout": 30})
    event.listen(result, "connect", _set_sqlite_pragmas)
    return result


engine = sqlite_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, class_=Session, expire_on_commit=False)


def get_db(archive: str = "default") -> Generator[Session, None, None]:
    if archive == "default":
        with SessionLocal() as session:
            yield session
        return
    from .archives import archive_session, UnknownArchive
    try:
        session = archive_session(archive)
    except UnknownArchive as exc:
        raise HTTPException(status_code=404, detail="找不到这个风格档案") from exc
    with session:
        yield session
