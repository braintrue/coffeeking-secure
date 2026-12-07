"""pytest 공통 픽스처.

app 모듈을 import 하기 전에 테스트용 환경변수를 고정한다(엔진이 한 번만 만들어지므로).
"""

from __future__ import annotations

import os
import tempfile
import uuid
from pathlib import Path

_TMP_DIR = Path(tempfile.mkdtemp(prefix="coffeeking-tests-"))
os.environ["DATABASE_URL"] = f"sqlite+pysqlite:///{_TMP_DIR / 'test.db'}"
os.environ["SECRET_KEY"] = "test-secret-key-" + "a" * 40
os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "30"
os.environ["JWT_ISSUER"] = "coffeeking-test"
os.environ["PRICE_PER_PERSON"] = "5000"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402


@pytest.fixture()
def db_schema():
    """테스트마다 깨끗한 스키마를 만든다."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_schema):
    with TestClient(fastapi_app) as test_client:
        yield test_client


@pytest.fixture()
def make_user(client):
    """회원가입 + 로그인 후 (user dict, 인증 헤더) 를 돌려주는 헬퍼."""

    def _make(password: str = "password123", nickname: str = "커피러버") -> tuple[dict, dict[str, str]]:
        email = f"user-{uuid.uuid4().hex[:10]}@example.com"
        signup = client.post(
            "/auth/signup",
            json={"email": email, "password": password, "nickname": nickname},
        )
        assert signup.status_code == 201, signup.text
        login = client.post("/auth/login", json={"email": email, "password": password})
        assert login.status_code == 200, login.text
        body = login.json()
        return body["user"], {"Authorization": f"Bearer {body['access_token']}"}

    return _make
