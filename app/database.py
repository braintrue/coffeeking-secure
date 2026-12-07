"""DB 엔진 / 세션 / Base 선언."""

from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app import config


class Base(DeclarativeBase):
    """모든 모델의 선언적 Base."""


def _engine_kwargs() -> dict:
    kwargs: dict = {"pool_pre_ping": True, "future": True}
    if config.DATABASE_URL.startswith("sqlite"):
        # TestClient / 스레드에서도 같은 커넥션을 쓸 수 있게 한다.
        kwargs["connect_args"] = {"check_same_thread": False, "timeout": 30}
    return kwargs


engine = create_engine(config.DATABASE_URL, **_engine_kwargs())


if config.DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record):  # pragma: no cover - 인프라 코드
        # 외래키 강제, WAL(읽기/쓰기 동시성), 락 대기 시간.
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)


def get_db() -> Generator[Session, None, None]:
    """FastAPI 의존성: 요청 단위 세션."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """테이블 생성(개발/테스트용). 운영에서는 Alembic 마이그레이션을 쓴다."""
    from app import models  # noqa: F401  (Base.metadata 에 모델을 등록하기 위한 import)

    Base.metadata.create_all(bind=engine)
