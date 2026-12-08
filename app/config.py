"""애플리케이션 설정.

모든 값은 환경변수에서 읽는다. 비밀값(SECRET_KEY)은 절대 코드에 하드코딩하지 않는다.

- 운영 배포(ENVIRONMENT=production|prod)에서는 `SECRET_KEY` 가 없거나 약하면
  import 시점에 RuntimeError 로 즉시 실패한다(fail-fast). 잘못된 키로 서비스가
  떠서 토큰이 전부 위조 가능해지는 것보다, 부팅 실패가 안전하다.
- 개발/테스트(ENVIRONMENT 미설정, development, test, local 등)에서는 기존처럼
  개발용 임시 키를 쓰고 경고만 남긴다.
- Render/Heroku 는 `postgres://` 또는 `postgresql://` 형태의 DATABASE_URL 을 준다.
  SQLAlchemy 2.0 + psycopg v3 드라이버로 바로 붙도록 `postgresql+psycopg://` 로 정규화한다.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

logger = logging.getLogger("coffeeking.config")

BASE_DIR = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# 실행 환경 구분
# ---------------------------------------------------------------------------
# ENVIRONMENT 를 우선 쓰고, 없으면 APP_ENV 로 fallback 한다(Render 밖 배포 도구 호환).
ENVIRONMENT: str = (
    (os.getenv("ENVIRONMENT") or os.getenv("APP_ENV") or "development").strip().lower()
)
IS_PRODUCTION: bool = ENVIRONMENT in ("production", "prod")

# ---------------------------------------------------------------------------
# 보안: JWT 서명 키
# ---------------------------------------------------------------------------
_DEV_FALLBACK_SECRET = "dev-only-insecure-secret-do-not-deploy-" + "0" * 16

_INSECURE_SECRET_VALUES = {"", "change-me", "replace-me-with-openssl-or-secrets-token_urlsafe-48"}
_MIN_SECRET_LENGTH = 32

SECRET_KEY: str = (os.getenv("SECRET_KEY") or "").strip()

_SECRET_IS_PLACEHOLDER = (
    not SECRET_KEY or SECRET_KEY in _INSECURE_SECRET_VALUES or SECRET_KEY == _DEV_FALLBACK_SECRET
)

if IS_PRODUCTION:
    if _SECRET_IS_PLACEHOLDER or len(SECRET_KEY) < _MIN_SECRET_LENGTH:
        raise RuntimeError(
            "SECRET_KEY must be set to a strong random value (at least 32 chars) in production."
        )
elif _SECRET_IS_PLACEHOLDER:
    # 개발/테스트: 편의를 위해 임시 키로 계속 진행하되 경고를 남긴다.
    SECRET_KEY = _DEV_FALLBACK_SECRET
    logger.warning(
        "SECRET_KEY 가 설정되지 않아 개발용 임시 키를 사용합니다. "
        "운영 배포 전 반드시 SECRET_KEY 환경변수를 설정하세요. "
        "예) SECRET_KEY=$(python -c 'import secrets;print(secrets.token_urlsafe(48))')"
    )
elif len(SECRET_KEY) < _MIN_SECRET_LENGTH:
    logger.warning("SECRET_KEY 가 32자 미만으로 짧습니다. HS256 서명 키는 최소 32바이트를 권장합니다.")

JWT_ALGORITHM = "HS256"
JWT_ISSUER = os.getenv("JWT_ISSUER", "coffeeking")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

# ---------------------------------------------------------------------------
# DB
# ---------------------------------------------------------------------------
_POSTGRES_SCHEMES = ("postgres://", "postgresql://")


def normalize_database_url(url: str) -> str:
    """클라우드가 주는 PostgreSQL URL 을 SQLAlchemy + psycopg(v3) 형식으로 바꾼다.

    - `postgres://...`            -> `postgresql+psycopg://...`
    - `postgresql://...`          -> `postgresql+psycopg://...`
    - `postgresql+psycopg://...`  -> 그대로(이미 드라이버 지정됨)
    - sqlite 등 나머지           -> 그대로
    """
    url = (url or "").strip()
    for scheme in _POSTGRES_SCHEMES:
        if url.startswith(scheme):
            return "postgresql+psycopg://" + url[len(scheme) :]
    return url


DATABASE_URL = normalize_database_url(
    os.getenv("DATABASE_URL") or f"sqlite+pysqlite:///{BASE_DIR / 'coffeeking.db'}"
)

# ---------------------------------------------------------------------------
# CORS (쉼표 구분). 기본은 로컬 개발 주소만 허용한다.
# ---------------------------------------------------------------------------
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if origin.strip()
]

# ---------------------------------------------------------------------------
# 서비스 규칙
# ---------------------------------------------------------------------------
PRICE_PER_PERSON = int(os.getenv("PRICE_PER_PERSON", "5000"))  # 기본 1인 커피값(원)
DISCOUNT_PER_PERSON = 500  # 3인 이상일 때 1인당 할인액(원)
DISCOUNT_MIN_PARTICIPANTS = 3  # 할인이 시작되는 인원
MAX_TABLE_CAPACITY = 6
MIN_TABLE_CAPACITY = 2
