"""비밀번호 해싱과 JWT 발급/검증.

외부 의존성 없이 표준 라이브러리만으로 안전하게 처리한다.
- 비밀번호: PBKDF2-HMAC-SHA256, 사용자별 16바이트 랜덤 salt, 260,000회 반복.
- 서명 비교는 hmac.compare_digest 로 타이밍 공격을 피한다.
- JWT: HS256, exp/iat/sub/iss 클레임, 검증 시 algorithms 를 명시해 alg 혼동 공격을 막는다.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt

from app import config

_PBKDF2_ALGORITHM = "pbkdf2_sha256"
_PBKDF2_ITERATIONS = 260_000
_SALT_BYTES = 16

# 존재하지 않는 사용자로 로그인을 시도할 때도 같은 연산을 수행해 응답 시간 차이로
# 계정 존재 여부를 알 수 없게 한다(user enumeration 완화).
_DUMMY_HASH = (
    f"{_PBKDF2_ALGORITHM}${_PBKDF2_ITERATIONS}$"
    + "00" * _SALT_BYTES
    + "$"
    + hashlib.pbkdf2_hmac("sha256", b"dummy-password", b"\x00" * _SALT_BYTES, _PBKDF2_ITERATIONS).hex()
)


def hash_password(password: str) -> str:
    """PBKDF2-HMAC-SHA256 으로 해싱한 문자열을 돌려준다.

    형식: ``pbkdf2_sha256$<iterations>$<salt_hex>$<dk_hex>``
    (반복 횟수와 salt 를 함께 저장하므로 나중에 비용을 올려도 기존 해시 검증이 가능하다.)
    """
    if not isinstance(password, str) or not password:
        raise ValueError("password must be a non-empty string")
    salt = secrets.token_bytes(_SALT_BYTES)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS)
    return f"{_PBKDF2_ALGORITHM}${_PBKDF2_ITERATIONS}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    """평문 비밀번호와 저장된 해시를 상수 시간으로 비교한다."""
    if not stored_hash:
        return False
    try:
        algorithm, iterations_text, salt_hex, hash_hex = stored_hash.split("$")
        if algorithm != _PBKDF2_ALGORITHM:
            return False
        iterations = int(iterations_text)
        salt = bytes.fromhex(salt_hex)
    except (ValueError, AttributeError):
        return False

    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(derived.hex(), hash_hex)


def verify_password_dummy(password: str) -> bool:
    """사용자가 없을 때 호출하는 더미 검증(항상 False)."""
    verify_password(password, _DUMMY_HASH)
    return False


def create_access_token(
    subject: int | str, expires_delta: timedelta | None = None
) -> tuple[str, int]:
    """액세스 토큰과 만료까지 남은 초를 돌려준다."""
    now = datetime.now(timezone.utc)
    ttl = expires_delta if expires_delta is not None else timedelta(minutes=config.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload: dict[str, Any] = {
        # PyJWT 2.10+ 는 sub 를 문자열로 강제한다.
        "sub": str(subject),
        "iat": now,
        "exp": now + ttl,
        "iss": config.JWT_ISSUER,
        "typ": "access",
    }
    token = jwt.encode(payload, config.SECRET_KEY, algorithm=config.JWT_ALGORITHM)
    return token, int(ttl.total_seconds())


def decode_access_token(token: str) -> dict[str, Any]:
    """토큰을 검증하고 클레임을 돌려준다. 실패 시 jwt.PyJWTError 를 던진다."""
    return jwt.decode(
        token,
        config.SECRET_KEY,
        algorithms=[config.JWT_ALGORITHM],  # alg 혼동(none/RS256) 공격 차단
        issuer=config.JWT_ISSUER,
        options={"require": ["exp", "iat", "sub"], "verify_exp": True, "verify_iss": True},
    )
