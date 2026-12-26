"""Apply only additive migrations, using DATABASE_URL_UNPOOLED when supplied."""
from app.database import migration_engine
from app.migrations import ensure_schema

if __name__ == "__main__":
    ensure_schema(migration_engine)
    print("PASS: additive schema migrations applied")
