"""도메인 로직(트랜잭션 경계 포함).

핵심: 정원 초과 동시 참여를 막기 위해 "읽고 → 검사하고 → 쓰기" 대신
DB의 조건부 UPDATE(compare-and-set)로 좌석을 원자적으로 확보한다.
이 방식은 SQLite/PostgreSQL/MySQL 모두에서 같은 코드로 동작한다.
"""

from __future__ import annotations

from sqlalchemy import case, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import config
from app.models import CoffeeTable, Participant, User


class ServiceError(Exception):
    """서비스 계층 공통 예외."""


class TableNotFound(ServiceError):
    pass


class TableFull(ServiceError):
    pass


class AlreadyJoined(ServiceError):
    pass


class NotTableOwner(ServiceError):
    pass


def _refresh(session: Session, table_id: int) -> CoffeeTable:
    table = session.get(CoffeeTable, table_id, populate_existing=True)
    if table is None:  # pragma: no cover - 방금 갱신한 행이 사라진 경우
        raise TableNotFound(f"table {table_id} not found")
    return table


def get_table(session: Session, table_id: int) -> CoffeeTable:
    table = session.get(CoffeeTable, table_id)
    if table is None:
        raise TableNotFound(f"table {table_id} not found")
    return table


def create_table(session: Session, host: User, *, title: str, cafe_name: str, location_code: str,
                 capacity: int, meeting_at=None) -> CoffeeTable:
    """테이블을 만들고 작성자를 1인으로 자동 참여시킨다."""
    if not (config.MIN_TABLE_CAPACITY <= capacity <= config.MAX_TABLE_CAPACITY):
        raise ServiceError("capacity out of range")

    table = CoffeeTable(
        host_id=host.id,
        title=title,
        cafe_name=cafe_name,
        location_code=location_code,
        capacity=capacity,
        participant_count=1,
        status="open",
        price_per_person=config.PRICE_PER_PERSON,
        discount_per_person=0,
        meeting_at=meeting_at,
    )
    session.add(table)
    try:
        session.flush()
        session.add(Participant(table_id=table.id, user_id=host.id))
        session.commit()
    except IntegrityError:
        session.rollback()
        raise
    return _refresh(session, table.id)


def _join_conflict_reason(session: Session, table_id: int, user_id: int) -> ServiceError:
    """조건부 UPDATE 가 실패한 이유를 404 / 409(중복) / 409(정원) 중 하나로 판별한다."""
    table = session.get(CoffeeTable, table_id)
    if table is None:
        return TableNotFound(f"table {table_id} not found")
    duplicate = session.execute(
        select(Participant.id).where(Participant.table_id == table_id, Participant.user_id == user_id)
    ).first()
    if duplicate is not None:
        return AlreadyJoined("이미 참여한 테이블입니다.")
    return TableFull("정원이 가득 찼습니다.")


def join_table(session: Session, table_id: int, user: User) -> CoffeeTable:
    """테이블 참여. 정원 초과/중복 참여/마감 상태는 각각 예외로 알린다.

    한 트랜잭션 안에서 단일 조건부 UPDATE 로 인원을 +1 하므로, 같은 순간에 여러 명이
    참여를 눌러도 정원을 넘는 UPDATE 는 rowcount 0 이 되어 실패한다(Race Condition 방어).
    """
    already = session.execute(
        select(Participant.id).where(Participant.table_id == table_id, Participant.user_id == user.id)
    ).first()
    if already is not None:
        raise AlreadyJoined("이미 참여한 테이블입니다.")

    seat_taken = session.execute(
        update(CoffeeTable)
        .where(
            CoffeeTable.id == table_id,
            CoffeeTable.status == "open",
            CoffeeTable.participant_count < CoffeeTable.capacity,
            # 같은 사용자가 중복으로 좌석을 잡지 못하게 DB 조건에도 넣는다.
            ~CoffeeTable.id.in_(select(Participant.table_id).where(Participant.user_id == user.id)),
        )
        .values(participant_count=CoffeeTable.participant_count + 1)
        .execution_options(synchronize_session=False)
    ).rowcount == 1

    if not seat_taken:
        session.rollback()
        raise _join_conflict_reason(session, table_id, user.id)

    session.add(Participant(table_id=table_id, user_id=user.id))
    try:
        session.flush()
    except IntegrityError:
        # 유니크 제약(table_id, user_id) 최후 방어선. 좌석 +1 도 함께 롤백된다.
        session.rollback()
        raise AlreadyJoined("이미 참여한 테이블입니다.")

    # 인원이 바뀌었으니 할인액과 상태를 같은 트랜잭션에서 원자적으로 갱신한다.
    session.execute(
        update(CoffeeTable)
        .where(CoffeeTable.id == table_id)
        .values(
            discount_per_person=case(
                (CoffeeTable.participant_count >= config.DISCOUNT_MIN_PARTICIPANTS,
                 config.DISCOUNT_PER_PERSON),
                else_=0,
            ),
            status=case(
                (CoffeeTable.participant_count >= CoffeeTable.capacity, "matched"),
                else_="open",
            ),
        )
        .execution_options(synchronize_session=False)
    )
    session.commit()
    return _refresh(session, table_id)


def delete_table(session: Session, table_id: int, user: User) -> None:
    """테이블 삭제. 작성자 본인만 가능하다(IDOR 방어).

    소유권 판단은 요청 본문이 아니라 DB에 저장된 host_id 로만 한다.
    """
    table = session.get(CoffeeTable, table_id)
    if table is None:
        raise TableNotFound(f"table {table_id} not found")
    if table.host_id != user.id:
        raise NotTableOwner("테이블 작성자만 삭제할 수 있습니다.")
    # 참여자 행은 relationship cascade 로 함께 삭제된다.
    session.delete(table)
    session.commit()


def list_tables(session: Session, *, location_code: str | None = None, status: str | None = None,
                limit: int = 20, offset: int = 0) -> list[CoffeeTable]:
    stmt = select(CoffeeTable)
    if location_code:
        stmt = stmt.where(CoffeeTable.location_code == location_code)
    if status:
        stmt = stmt.where(CoffeeTable.status == status)
    stmt = stmt.order_by(CoffeeTable.created_at.desc(), CoffeeTable.id.desc()).limit(limit).offset(offset)
    return list(session.execute(stmt).scalars().all())
