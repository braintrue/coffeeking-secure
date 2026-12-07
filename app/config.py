"""애플리케이션 설정.

모든 값은 환경변수에서 읽는다. 비밀값(SECRET_KEY)은 절대 코드에 하드코딩하지 않는다.
운영 배포 시에는 반드시 `SECRET_KEY` 를 설정해야 하며, 미설정 시에는 개발용 임시 키를
쓰고 경고를 남긴다(개발 편의를 위한 fallback).
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

logger = logging.getLogger("coffeeking.config")

BASE_DIR = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# 보안: JWT 서명 키
# ---------------------------------------------------------------------------
_DEV_FALLBACK_SECRET = "dev-only-insecure-secret-do-not-deploy-" + "0" * 16

SECRET_KEY: str = (os.getenv("SECRET_KEY") or "").strip()

if not SECRET_KEY or SECRET_KEY == "change-me":
    SECRET_KEY = _DEV_FALLBACK_SECRET
    logger.warning(
        "SECRET_KEY 가 설정되지 않아 개발용 임시 키를 사용합니다. "
        "운영 배포 전 반드시 SECRET_KEY 환경변수를 설정하세요. "
        "예) SECRET_KEY=$(python -c 'import secrets;print(secrets.token_urlsafe(48))')"
    )
elif len(SECRET_KEY) < 32:
    logger.warning("SECRET_KEY 가 32자 미만으로 짧습니다. HS256 서명 키는 최소 32바이트를 권장합니다.")

JWT_ALGORITHM = "HS256"
JWT_ISSUER = os.getenv("JWT_ISSUER", "coffeeking")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

# ---------------------------------------------------------------------------
# DB
# ---------------------------------------------------------------------------
DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite+pysqlite:///{BASE_DIR / 'coffeeking.db'}"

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
