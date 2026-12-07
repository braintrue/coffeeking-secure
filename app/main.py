"""CoffeeKing API: 커피 주문 + 위치/관심사 기반 테이블 매칭 네트워킹 서비스."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import config, services
from app.database import get_db, init_db
from app.deps import get_current_user
from app.models import CoffeeTable, Participant, User
from app.schemas import (
    LoginRequest,
    SignupRequest,
    TableCreateRequest,
    TableDetailOut,
    TableOut,
    TokenOut,
    UserOut,
)
from app.security import create_access_token, hash_password, verify_password, verify_password_dummy

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="CoffeeKing API",
    version="0.1.0",
    description="커피 한 잔으로 이어지는 테이블 매칭 네트워킹",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,  # 토큰은 Authorization 헤더로만 받는다(쿠키 미사용).
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


# ---------------------------------------------------------------------------
# 헬스체크
# ---------------------------------------------------------------------------
@app.get("/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# 인증
# ---------------------------------------------------------------------------
@app.post("/auth/signup", response_model=UserOut, status_code=status.HTTP_201_CREATED, tags=["auth"])
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> User:
    existing = db.execute(select(User.id).where(User.email == payload.email)).first()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="이미 가입된 이메일입니다.")

    user = User(
        email=payload.email,
        nickname=payload.nickname,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # 동시 가입 경쟁: 유니크 제약이 최종 판정한다.
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="이미 가입된 이메일입니다.")
    db.refresh(user)
    return user


@app.post("/auth/login", response_model=TokenOut, tags=["auth"])
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenOut:
    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is None:
        # 사용자 유무를 구분해 주지 않는다(계정 열거 방지) + 더미 연산으로 시간 차이 완화.
        verify_password_dummy(payload.password)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="이메일 또는 비밀번호가 올바르지 않습니다.")
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="이메일 또는 비밀번호가 올바르지 않습니다.")

    token, expires_in = create_access_token(user.id)
    return TokenOut(access_token=token, expires_in=expires_in, user=UserOut.model_validate(user))


@app.get("/auth/me", response_model=UserOut, tags=["auth"])
def me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


# ---------------------------------------------------------------------------
# 테이블(모임)
# ---------------------------------------------------------------------------
@app.get("/tables", response_model=list[TableOut], tags=["tables"])
def list_tables(
    location_code: str | None = Query(default=None, min_length=2, max_length=24, pattern=r"^[a-z0-9_\-]{2,24}$"),
    table_status: str | None = Query(default=None, alias="status", pattern=r"^(open|matched|closed)$"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[CoffeeTable]:
    return services.list_tables(
        db, location_code=location_code, status=table_status, limit=limit, offset=offset
    )


@app.get("/tables/{table_id}", response_model=TableDetailOut, tags=["tables"])
def get_table(table_id: int, db: Session = Depends(get_db)) -> TableDetailOut:
    try:
        table = services.get_table(db, table_id)
    except services.TableNotFound:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="테이블을 찾을 수 없습니다.")
    return TableDetailOut.from_model(table)


@app.post("/tables", response_model=TableOut, status_code=status.HTTP_201_CREATED, tags=["tables"])
def create_table(
    payload: TableCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CoffeeTable:
    return services.create_table(
        db,
        current_user,
        title=payload.title,
        cafe_name=payload.cafe_name,
        location_code=payload.location_code,
        capacity=payload.capacity,
        meeting_at=payload.meeting_at,
    )


@app.post("/tables/{table_id}/join", response_model=TableOut, tags=["tables"])
def join_table(
    table_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CoffeeTable:
    try:
        return services.join_table(db, table_id, current_user)
    except services.TableNotFound:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="테이블을 찾을 수 없습니다.")
    except services.AlreadyJoined as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    except services.TableFull as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


@app.delete("/tables/{table_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["tables"])
def delete_table(
    table_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    try:
        services.delete_table(db, table_id, current_user)
    except services.TableNotFound:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="테이블을 찾을 수 없습니다.")
    except services.NotTableOwner:
        # 존재 여부를 숨기지 않고 403 으로 명확히 거절한다(IDOR 방어).
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="테이블 작성자만 삭제할 수 있습니다.")
