"""설정 모듈 단위 테스트.

검증 항목
- 운영(production/prod)에서 SECRET_KEY 가 없거나 약하면 import 시점에 RuntimeError(fail-fast).
- 운영에서 32자 이상의 강한 키를 주면 정상 로딩.
- 개발/테스트에서는 키가 없어도 예전처럼 개발용 fallback 으로 뜬다(기존 테스트 보호).
- Render/Heroku 가 주는 `postgres://`, `postgresql://` DATABASE_URL 이
  `postgresql+psycopg://` 로 정규화된다(이미 정규화된 값·sqlite 는 그대로).

주의: `importlib.reload(config)` 는 모듈 전역을 제자리에서 덮어쓴다.
따라서 테스트가 끝나면 반드시 원래 환경변수로 되돌리고 다시 reload 해서
다른 테스트 파일(app.security 등이 config.SECRET_KEY 를 참조)에 영향을 주지 않게 한다.
"""

from __future__ import annotations

import contextlib
import importlib
import os
from typing import Iterator

import pytest

from app import config

# reload 에 영향을 주는 환경변수만 저장/복원한다.
_MANAGED_ENV_KEYS = ("ENVIRONMENT", "APP_ENV", "SECRET_KEY", "DATABASE_URL")

_STRONG_SECRET = "unit-test-strong-secret-" + "b" * 40  # 32자 이상
_BASE_ENV = {
    "SECRET_KEY": "test-secret-key-" + "a" * 40,
    "DATABASE_URL": "sqlite+pysqlite:///:memory:",
}


@contextlib.contextmanager
def reloaded_config(**overrides: str | None) -> Iterator[object]:
    """주어진 환경변수로 config 를 다시 로딩하고, 끝나면 원상복구한다.

    overrides 값이 None 이면 해당 환경변수를 삭제(unset)한다.
    """
    saved = {key: os.environ.get(key) for key in _MANAGED_ENV_KEYS}
    try:
        for key in _MANAGED_ENV_KEYS:
            os.environ.pop(key, None)
        os.environ.update(_BASE_ENV)
        for key, value in overrides.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        yield importlib.reload(config)
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        importlib.reload(config)


# ---------------------------------------------------------------------------
# SECRET_KEY fail-fast (운영)
# ---------------------------------------------------------------------------


def test_production_without_secret_key_fails_fast():
    with pytest.raises(RuntimeError, match="SECRET_KEY must be set"):
        with reloaded_config(ENVIRONMENT="production", SECRET_KEY=None):
            pass  # pragma: no cover - reload 자체가 예외로 끝난다


def test_production_with_short_secret_key_fails_fast():
    with pytest.raises(RuntimeError, match="SECRET_KEY must be set"):
        with reloaded_config(ENVIRONMENT="production", SECRET_KEY="short-key-31-chars-or-less"):
            pass  # pragma: no cover


def test_production_with_change_me_placeholder_fails_fast():
    with pytest.raises(RuntimeError, match="SECRET_KEY must be set"):
        with reloaded_config(ENVIRONMENT="production", SECRET_KEY="change-me"):
            pass  # pragma: no cover


def test_prod_alias_is_treated_as_production():
    with pytest.raises(RuntimeError, match="SECRET_KEY must be set"):
        with reloaded_config(ENVIRONMENT=" prod ", SECRET_KEY=None):
            pass  # pragma: no cover


def test_production_with_strong_secret_key_loads():
    with reloaded_config(ENVIRONMENT="production", SECRET_KEY=_STRONG_SECRET) as cfg:
        assert cfg.ENVIRONMENT == "production"
        assert cfg.IS_PRODUCTION is True
        assert cfg.SECRET_KEY == _STRONG_SECRET


def test_environment_is_normalized_and_app_env_is_fallback():
    with reloaded_config(ENVIRONMENT=None, APP_ENV="  Production  ", SECRET_KEY=_STRONG_SECRET) as cfg:
        assert cfg.ENVIRONMENT == "production"
        assert cfg.IS_PRODUCTION is True


def test_development_without_secret_key_uses_fallback():
    with reloaded_config(ENVIRONMENT="development", SECRET_KEY=None) as cfg:
        assert cfg.IS_PRODUCTION is False
        assert cfg.SECRET_KEY == cfg._DEV_FALLBACK_SECRET
        assert len(cfg.SECRET_KEY) >= 32


def test_test_environment_without_secret_key_does_not_raise():
    with reloaded_config(ENVIRONMENT="test", SECRET_KEY=None) as cfg:
        assert cfg.IS_PRODUCTION is False
        assert cfg.SECRET_KEY


# ---------------------------------------------------------------------------
# DATABASE_URL 정규화
# ---------------------------------------------------------------------------


def test_postgres_scheme_is_normalized_to_psycopg():
    with reloaded_config(
        ENVIRONMENT="production",
        SECRET_KEY=_STRONG_SECRET,
        DATABASE_URL="postgres://user:pass@host.example.com:5432/db",
    ) as cfg:
        assert cfg.DATABASE_URL == "postgresql+psycopg://user:pass@host.example.com:5432/db"


def test_postgresql_scheme_is_normalized_to_psycopg():
    with reloaded_config(
        ENVIRONMENT="production",
        SECRET_KEY=_STRONG_SECRET,
        DATABASE_URL="postgresql://user:pass@host.example.com/db",
    ) as cfg:
        assert cfg.DATABASE_URL == "postgresql+psycopg://user:pass@host.example.com/db"


def test_already_normalized_postgres_url_is_untouched():
    url = "postgresql+psycopg://user:pass@host.example.com/db"
    with reloaded_config(ENVIRONMENT="production", SECRET_KEY=_STRONG_SECRET, DATABASE_URL=url) as cfg:
        assert cfg.DATABASE_URL == url


def test_sqlite_url_is_untouched():
    url = "sqlite+pysqlite:///:memory:"
    with reloaded_config(DATABASE_URL=url) as cfg:
        assert cfg.DATABASE_URL == url


def test_normalize_database_url_helper_is_idempotent():
    assert (
        config.normalize_database_url("postgres://u:p@h/db")
        == "postgresql+psycopg://u:p@h/db"
    )
    assert (
        config.normalize_database_url("postgresql+psycopg://u:p@h/db")
        == "postgresql+psycopg://u:p@h/db"
    )


# ---------------------------------------------------------------------------
# 복원 확인: 이 파일의 테스트 뒤에도 conftest 가 세팅한 값이 유지된다
# ---------------------------------------------------------------------------


def test_module_state_restored_after_reloads():
    assert config.DATABASE_URL.startswith("sqlite+pysqlite:///")
    assert config.SECRET_KEY == os.environ["SECRET_KEY"]
    assert config.IS_PRODUCTION is False
