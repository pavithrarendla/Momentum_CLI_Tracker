"""Pytest fixtures configuring an isolated in-memory/temp SQLite test database."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Ensure `backend` is on sys.path
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ["APP_ENV"] = "test"
os.environ["ALLOW_LOCAL_DEV_AUTH"] = "true"
os.environ["AI_PROVIDER"] = "rule_based"
os.environ["AI_API_KEY"] = ""
os.environ["SECRET_KEY"] = "test-secret-key-momentum-32-bytes-minimum"

from app.core.database import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_momentum.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    Base.metadata.create_all(bind=engine)

    app = create_app()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c

    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def auth_headers(client: TestClient, email: str, full_name: str = "Test User") -> dict:
    resp = client.post(
        "/api/v1/auth/dev-session",
        json={"email": email, "full_name": full_name},
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
