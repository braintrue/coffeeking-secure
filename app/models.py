"""SQLAlchemy 모델: User, CoffeeTable, Participant."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    TypeDecorator,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app import config
from app.database import Base

TABLE_STATUSES = ("open", "matched", "closed")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """항상 UTC 로 저장하고, 읽을 때는 tz-aware(UTC) 로 돌려주는 DateTime.

    SQLite 는 tz 정보를 버리기 때문에, 같은 코드로 KST 입력(+09:00)을 저장하면
    19:00 이 그대로 남아 시간대가 뒤섞인다. 저장 직전에 UTC 로 변환하고
    읽을 때 UTC 를 붙여 API 응답이 언제나 일관된 절대 시각이 되게 한다.
    """

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect):
        if value is None:
            return None
        if value.tzinfo is None:  # tz 없는 값은 UTC 로 간주한다.
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # 이메일은 소문자로 정규화해 저장한다(app.schemas.Email 이 to_lower 처리).
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)
    nickname: Mapped[str] = mapped_column(String(20), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime(), default=utcnow, server_default=func.now(), nullable=False
    )

    hosted_tables: Mapped[list["CoffeeTable"]] = relationship(
        back_populates="host", cascade="all, delete-orphan"
    )
    participations: Mapped[list["Participant"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover - 디버깅용
        return f"<User id={self.id} email={self.email!r}>"


class CoffeeTable(Base):
    """합석 모집 테이블(=모임). 작성자는 생성과 동시에 1인으로 참여한다."""

    __tablename__ = "coffee_tables"
    __table_args__ = (
        CheckConstraint(
            f"capacity BETWEEN {config.MIN_TABLE_CAPACITY} AND {config.MAX_TABLE_CAPACITY}",
            name="ck_tables_capacity_range",
        ),
        # 정원 초과는 DB 레벨에서도 막는다(애플리케이션 버그 대비 마지막 방어선).
        CheckConstraint("participant_count >= 1 AND participant_count <= capacity", name="ck_tables_not_over_capacity"),
        CheckConstraint("status IN ('open','matched','closed')", name="ck_tables_status"),
        CheckConstraint("discount_per_person >= 0 AND price_per_person > 0", name="ck_tables_price"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    host_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(60), nullable=False)
    cafe_name: Mapped[str] = mapped_column(String(80), nullable=False)
    # 위치 코드(예: "seongsu", "gangnam"). 관심사/위치 기반 필터에 쓴다.
    location_code: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    participant_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="open", index=True, nullable=False)
    price_per_person: Mapped[int] = mapped_column(Integer, default=config.PRICE_PER_PERSON, nullable=False)
    discount_per_person: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    meeting_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime(), default=utcnow, server_default=func.now(), nullable=False
    )

    host: Mapped["User"] = relationship(back_populates="hosted_tables")
    participants: Mapped[list["Participant"]] = relationship(
        back_populates="table", cascade="all, delete-orphan", order_by="Participant.joined_at"
    )

    def __repr__(self) -> str:  # pragma: no cover - 디버깅용
        return f"<CoffeeTable id={self.id} status={self.status} {self.participant_count}/{self.capacity}>"


class Participant(Base):
    """테이블 참여자. (table_id, user_id) 유니크로 중복 참여를 DB에서 차단한다."""

    __tablename__ = "participants"
    __table_args__ = (UniqueConstraint("table_id", "user_id", name="uq_participants_table_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    table_id: Mapped[int] = mapped_column(
        ForeignKey("coffee_tables.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    joined_at: Mapped[datetime] = mapped_column(
        UTCDateTime(), default=utcnow, server_default=func.now(), nullable=False
    )

    table: Mapped["CoffeeTable"] = relationship(back_populates="participants")
    user: Mapped["User"] = relationship(back_populates="participations", lazy="joined")

    def __repr__(self) -> str:  # pragma: no cover - 디버깅용
        return f"<Participant table={self.table_id} user={self.user_id}>"
