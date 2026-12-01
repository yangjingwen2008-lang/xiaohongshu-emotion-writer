"""Each writing archive has its own articles, version sequences and FTS index."""
from functools import lru_cache
from pathlib import Path
from threading import Lock
from uuid import UUID

from alembic import command
from alembic.config import Config
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from .config import ROOT_DIR, settings
from .database import SessionLocal, engine, sqlite_engine
from .models import AppSetting, PluginRegistryVersion, PluginSecurityAssessment, StyleArchive


DEFAULT_ARCHIVE = "default"
_migration_lock = Lock()


class UnknownArchive(ValueError):
    pass


def list_archives(db: Session) -> list[StyleArchive]:
    if not db.get(StyleArchive, DEFAULT_ARCHIVE):
        db.execute(insert(StyleArchive).values(id=DEFAULT_ARCHIVE, name="默认风格").on_conflict_do_nothing())
        db.commit()
    return list(db.scalars(select(StyleArchive).order_by(StyleArchive.created_at, StyleArchive.id)))


@lru_cache(maxsize=16)
def _archive_engine(directory: Path, archive_id: str) -> Engine:
    directory.mkdir(parents=True, exist_ok=True)
    result = sqlite_engine(f"sqlite:///{(directory / (archive_id + '.db')).as_posix()}")
    config = Config()
    config.set_main_option("script_location", str(ROOT_DIR / "backend" / "migrations"))
    # Serialize Alembic's environment and SQLite DDL across threads and processes.
    try:
        with _migration_lock, result.connect() as connection:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
            connection.commit()
        from .memory_retrieval import ensure_search_index_current
        with Session(result) as db:
            ensure_search_index_current(db)
    except Exception:
        result.dispose()
        raise
    return result


def archive_session(archive_id: str) -> Session:
    if archive_id == DEFAULT_ARCHIVE:
        return SessionLocal()
    try:
        if str(UUID(archive_id)) != archive_id:
            raise ValueError
    except ValueError as exc:
        raise UnknownArchive(archive_id) from exc
    with SessionLocal() as catalog:
        if not catalog.get(StyleArchive, archive_id):
            raise UnknownArchive(archive_id)
    database = _archive_engine(settings.data_dir / "style_archives", archive_id)
    shared = (AppSetting, StyleArchive, PluginSecurityAssessment, PluginRegistryVersion)
    return Session(bind=database, binds={model: engine for model in shared},
                   expire_on_commit=False, info={"archive": archive_id})
