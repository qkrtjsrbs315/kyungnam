"""Copy an existing SQLite backup into EMPTY Postgres, preserving all IDs and data.

Refuses a nonempty destination. Source is opened read-only. Run before starting
the API for the first time, so its default-user seed does not populate Postgres.
"""
import argparse
from pathlib import Path

from sqlalchemy import MetaData, create_engine, func, select, text

from app.database import Base, migration_engine
from app.migrations import ensure_schema


def copy_database(source_path: Path) -> dict[str, int]:
    if migration_engine.dialect.name != "postgresql":
        raise RuntimeError("Destination must be PostgreSQL")
    source = create_engine(f"sqlite:///file:{source_path.resolve().as_posix()}?mode=ro&uri=true")
    metadata = MetaData()
    metadata.reflect(bind=source)
    ensure_schema(migration_engine)
    counts = {}
    try:
        with source.connect() as src, migration_engine.begin() as dest:
            dest.execute(text("SELECT pg_advisory_xact_lock(1729163401)"))
            tables = Base.metadata.sorted_tables
            for table in tables:
                if dest.scalar(select(func.count()).select_from(table)):
                    raise RuntimeError(f"Refusing import: destination {table.name} is not empty")
            for table in tables:
                if table.name not in metadata.tables:
                    continue
                old_table = metadata.tables[table.name]
                rows = [dict(row) for row in src.execute(select(old_table)).mappings()]
                if rows:
                    columns = set(table.columns.keys())
                    dest.execute(table.insert(), [{k: v for k, v in row.items() if k in columns} for row in rows])
                    # Compare every source field, including blobs and password hashes.
                    for row in rows:
                        copied = dest.execute(select(table).where(table.c.id == row["id"])).mappings().one()
                        for key, value in row.items():
                            if key not in columns:
                                continue
                            actual = copied[key]
                            # SQLite's timestamps are naive UTC; Postgres returns aware UTC.
                            if hasattr(value, "tzinfo") and value.tzinfo is None and actual is not None:
                                actual = actual.replace(tzinfo=None)
                            if actual != value:
                                raise RuntimeError(f"Verification mismatch: {table.name}.{key}")
                counts[table.name] = len(rows)
                # Keep future inserts above the IDs just copied.
                dest.execute(text(
                    f"SELECT setval(pg_get_serial_sequence('{table.name}', 'id'), "
                    f"COALESCE((SELECT MAX(id) FROM {table.name}), 1), "
                    f"EXISTS (SELECT 1 FROM {table.name}))"
                ))
        return counts
    finally:
        source.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    for table, count in copy_database(args.source).items():
        print(f"PASS: {table}: {count} rows copied and verified")
