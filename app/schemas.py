"""Pydantic v2 요청/응답 스키마. 입력은 길이·범위·패턴까지 검증한다."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, computed_field

from app import config

# --- 재사용 타입 -------------------------------------------------------------
# email-validator 추가 의존성 없이 패턴으로 검증한다.
_EMAIL_PATTERN = r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+$"

Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=5, max_length=254, pattern=_EMAIL_PATTERN),
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Nickname = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=20)]
LocationCode = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, min_length=2, max_length=24, pattern=r"^[a-z0-9_\-]{2,24}$")]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
CafeName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]

TableStatus = Literal["open", "matched", "closed"]


# --- 인증 -------------------------------------------------------------------
class SignupRequest(BaseModel):
    email: Email
    password: Password
    nickname: Nickname


class LoginRequest(BaseModel):
    email: Email
    password: Password


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: Email
    nickname: str
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserOut


# --- 테이블 -----------------------------------------------------------------
class TableCreateRequest(BaseModel):
    title: Title
    cafe_name: CafeName
    location_code: LocationCode
    capacity: int = Field(default=3, ge=config.MIN_TABLE_CAPACITY, le=config.MAX_TABLE_CAPACITY)
    meeting_at: datetime | None = None


class ParticipantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    nickname: str
    joined_at: datetime

    @classmethod
    def from_model(cls, participant) -> "ParticipantOut":
        return cls(user_id=participant.user_id, nickname=participant.user.nickname, joined_at=participant.joined_at)


class TableOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    cafe_name: str
    location_code: str
    capacity: int
    participant_count: int
    status: TableStatus
    price_per_person: int
    discount_per_person: int
    meeting_at: datetime | None
    host_id: int
    created_at: datetime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def final_price_per_person(self) -> int:
        """할인이 반영된 1인 결제 금액."""
        return self.price_per_person - self.discount_per_person


class TableDetailOut(TableOut):
    participants: list[ParticipantOut] = Field(default_factory=list)

    @classmethod
    def from_model(cls, table) -> "TableDetailOut":
        base = TableOut.model_validate(table)
        return cls(
            **base.model_dump(),
            participants=[ParticipantOut.from_model(p) for p in table.participants],
        )
