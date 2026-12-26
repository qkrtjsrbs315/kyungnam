"""Additive schema updates shared by startup and the explicit migration command."""
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

from .database import Base
from . import models  # noqa: F401 - register tables

COLUMN_MIGRATIONS = [
    ("products", "base_price", "INTEGER"),
    ("products", "memo", "TEXT"),
    ("products", "image_object_key", "TEXT"),
]


def ensure_schema(engine: Engine) -> None:
    # Serialize cold-start migrations on PostgreSQL; no table/data replacement.
    with engine.begin() as connection:
        if connection.dialect.name == "postgresql":
            connection.execute(text("SELECT pg_advisory_xact_lock(1729163401)"))
        Base.metadata.create_all(bind=connection)
        inspector = inspect(connection)
        for table, column, ddl_type in COLUMN_MIGRATIONS:
            columns = {c["name"] for c in inspector.get_columns(table)}
            if column not in columns:
                connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl_type}"))
