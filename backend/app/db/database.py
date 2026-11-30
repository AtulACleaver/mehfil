from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings

db_url = settings.normalized_database_url
is_sqlite = db_url.startswith("sqlite")
connect_args = {"check_same_thread": False, "timeout": 30} if is_sqlite else {}
engine_kwargs: dict = {"connect_args": connect_args, "pool_pre_ping": True}
if settings.is_vercel and not is_sqlite:
    engine_kwargs["poolclass"] = NullPool

engine = create_engine(db_url, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA busy_timeout=15000;")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_dj_session_columns() -> None:
    """Safely add newly introduced DJSession columns to existing SQLite/Postgres tables."""
    inspector = inspect(engine)
    if "dj_sessions" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("dj_sessions")}
    additions = {
        "preferred_device_id": "VARCHAR(128)",
        "preferred_device_name": "VARCHAR(256)",
        "user_volume_percent": "INTEGER DEFAULT 80",
        "last_start_position_ms": "INTEGER DEFAULT 0",
        "intro_skip_reason": "TEXT",
        "planned_transition_ms": "INTEGER",
        "transition_reason": "TEXT",
        "playback_error": "TEXT",
        "sim_is_playing": "BOOLEAN DEFAULT FALSE",
        "sim_base_progress_ms": "INTEGER DEFAULT 0",
        "sim_started_at": "FLOAT DEFAULT 0.0",
    }
    with engine.begin() as conn:
        for col_name, col_type in additions.items():
            if col_name not in existing:
                conn.execute(text(f"ALTER TABLE dj_sessions ADD COLUMN {col_name} {col_type}"))


def init_db():
    from app.db import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    _ensure_dj_session_columns()
