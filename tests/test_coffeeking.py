"""CoffeeKing 핵심 시나리오 테스트.

- 인증(회원가입/로그인/토큰 위조·만료)
- 테이블 생성 → 참여 → 정원 도달 시 matched 전환 + 3인 이상 500원 할인
- 정원 초과 참여 409
- 타인 테이블 삭제 403 (IDOR 방어)
- 동시 참여 경쟁(Race Condition)에서 정원 초과 없음
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app import config, services
from app.database import SessionLocal
from app.models import CoffeeTable, Participant, User
from app.security import create_access_token


def _new_table(client, headers, *, capacity: int = 3, location_code: str = "seongsu", title: str = "성수 커피 모임"):
    response = client.post(
        "/tables",
        headers=headers,
        json={
            "title": title,
            "cafe_name": "어니언 성수",
            "location_code": location_code,
            "capacity": capacity,
            "meeting_at": "2026-12-12T19:00:00+09:00",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


# ---------------------------------------------------------------------------
# 인증
# ---------------------------------------------------------------------------
def test_signup_and_login_issue_token(client):
    signup = client.post(
        "/auth/signup",
        json={"email": "Alice@Example.com", "password": "password123", "nickname": "앨리스"},
    )
    assert signup.status_code == 201, signup.text
    created = signup.json()
    assert created["email"] == "alice@example.com"  # 소문자 정규화
    assert "password" not in created and "password_hash" not in created

    login = client.post("/auth/login", json={"email": "alice@example.com", "password": "password123"})
    assert login.status_code == 200, login.text
    body = login.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["user"]["id"] == created["id"]

    me = client.get("/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"


def test_duplicate_signup_rejected(client):
    payload = {"email": "dup@example.com", "password": "password123", "nickname": "중복"}
    assert client.post("/auth/signup", json=payload).status_code == 201
    assert client.post("/auth/signup", json=payload).status_code == 409


def test_login_with_wrong_password_is_401(client):
    client.post("/auth/signup", json={"email": "bob@example.com", "password": "password123", "nickname": "밥"})
    wrong = client.post("/auth/login", json={"email": "bob@example.com", "password": "wrong-password"})
    assert wrong.status_code == 401
    unknown = client.post("/auth/login", json={"email": "nobody@example.com", "password": "password123"})
    assert unknown.status_code == 401
    # 계정 존재 여부가 응답으로 드러나지 않아야 한다.
    assert wrong.json()["detail"] == unknown.json()["detail"]


def test_input_validation_rejects_weak_payload(client):
    short_pw = client.post(
        "/auth/signup", json={"email": "cv@example.com", "password": "short", "nickname": "검증"}
    )
    assert short_pw.status_code == 422
    bad_email = client.post(
        "/auth/signup", json={"email": "not-an-email", "password": "password123", "nickname": "검증"}
    )
    assert bad_email.status_code == 422

    login = client.post("/auth/login", json={"email": "cv2@example.com", "password": "password123"})
    assert login.status_code == 401
    # 비밀번호를 저장하지 않았는지도 확인
    assert client.post("/auth/signup", json={"email": "cv@example.com", "password": "password123", "nickname": "검증"}).status_code == 201


def test_tampered_or_expired_token_is_401(client, make_user):
    user, headers = make_user()
    token = headers["Authorization"].split(" ", 1)[1]

    # 1) 서명 위조
    forged = token[:-3] + ("abc" if token[-3:] != "abc" else "xyz")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401

    # 2) alg=none 변조
    payload = jwt.decode(token, options={"verify_signature": False})
    none_token = jwt.encode(payload, key=None, algorithm="none")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {none_token}"}).status_code == 401

    # 3) 만료된 토큰
    expired, _ = create_access_token(user["id"], expires_delta=timedelta(seconds=-5))
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    # 4) 헤더 없음 / 형식 오류
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer"}).status_code == 401


# ---------------------------------------------------------------------------
# 테이블 생성 / 참여 / 매칭 / 할인
# ---------------------------------------------------------------------------
def test_create_table_requires_auth(client):
    body = {"title": "무단 생성", "cafe_name": "어니언", "location_code": "seongsu", "capacity": 3}
    assert client.post("/tables", json=body).status_code == 401


def test_create_table_validation(client, make_user):
    _, headers = make_user()
    too_small = client.post(
        "/tables",
        headers=headers,
        json={"title": "1인 테이블", "cafe_name": "어니언", "location_code": "seongsu", "capacity": 1},
    )
    assert too_small.status_code == 422
    bad_location = client.post(
        "/tables",
        headers=headers,
        json={"title": "위치 코드", "cafe_name": "어니언", "location_code": "성수동!!", "capacity": 3},
    )
    assert bad_location.status_code == 422


def test_full_flow_match_and_discount(client, make_user):
    host, host_headers = make_user(nickname="호스트")
    table = _new_table(client, host_headers, capacity=3)
    assert table["status"] == "open"
    assert table["participant_count"] == 1  # 작성자 자동 참여
    assert table["price_per_person"] == 5000
    assert table["discount_per_person"] == 0
    assert table["final_price_per_person"] == 5000

    _, h2 = make_user(nickname="두번째")
    second = client.post(f"/tables/{table['id']}/join", headers=h2)
    assert second.status_code == 200, second.text
    assert second.json()["participant_count"] == 2
    assert second.json()["status"] == "open"
    assert second.json()["discount_per_person"] == 0  # 2인은 할인 없음

    _, h3 = make_user(nickname="세번째")
    third = client.post(f"/tables/{table['id']}/join", headers=h3)
    assert third.status_code == 200, third.text
    body = third.json()
    assert body["participant_count"] == 3
    assert body["discount_per_person"] == 500  # 3인 이상 1인 500원 할인
    assert body["final_price_per_person"] == 4500
    assert body["status"] == "matched"  # 정원 도달 → 매칭 완료

    # KST 19:00 입력은 UTC(10:00Z)로 정규화되어 저장/응답된다.
    assert body["meeting_at"].endswith("Z") or body["meeting_at"].endswith("+00:00")
    assert "10:00:00" in body["meeting_at"]

    detail = client.get(f"/tables/{table['id']}")
    assert detail.status_code == 200
    detail_body = detail.json()
    assert len(detail_body["participants"]) == 3
    assert {p["nickname"] for p in detail_body["participants"]} == {"호스트", "두번째", "세번째"}


def test_four_person_table_discount_only_from_third(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers, capacity=4, location_code="gangnam")

    _, h2 = make_user()
    client.post(f"/tables/{table['id']}/join", headers=h2)
    _, h3 = make_user()
    joined3 = client.post(f"/tables/{table['id']}/join", headers=h3).json()
    assert joined3["discount_per_person"] == 500
    assert joined3["status"] == "open"  # 3/4 이므로 아직 open

    _, h4 = make_user()
    joined4 = client.post(f"/tables/{table['id']}/join", headers=h4).json()
    assert joined4["participant_count"] == 4
    assert joined4["discount_per_person"] == 500
    assert joined4["status"] == "matched"


def test_join_over_capacity_returns_409(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers, capacity=2)

    _, h2 = make_user()
    assert client.post(f"/tables/{table['id']}/join", headers=h2).status_code == 200

    _, h3 = make_user()
    rejected = client.post(f"/tables/{table['id']}/join", headers=h3)
    assert rejected.status_code == 409
    assert "정원" in rejected.json()["detail"]

    # 실제 인원도 늘지 않았는지 DB에서 확인
    detail = client.get(f"/tables/{table['id']}").json()
    assert detail["participant_count"] == 2
    assert len(detail["participants"]) == 2
    assert detail["status"] == "matched"


def test_duplicate_join_returns_409(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers, capacity=4)
    _, h2 = make_user()
    assert client.post(f"/tables/{table['id']}/join", headers=h2).status_code == 200
    again = client.post(f"/tables/{table['id']}/join", headers=h2)
    assert again.status_code == 409
    assert "이미 참여" in again.json()["detail"]

    host_again = client.post(f"/tables/{table['id']}/join", headers=host_headers)
    assert host_again.status_code == 409


def test_join_unknown_table_is_404(client, make_user):
    _, headers = make_user()
    assert client.post("/tables/9999/join", headers=headers).status_code == 404


def test_join_requires_auth(client, make_user):
    _, headers = make_user()
    table = _new_table(client, headers)
    assert client.post(f"/tables/{table['id']}/join").status_code == 401


def test_list_tables_filters_by_location_code(client, make_user):
    _, headers = make_user()
    _new_table(client, headers, location_code="seongsu", title="성수 모임")
    _new_table(client, headers, location_code="gangnam", title="강남 모임")

    all_tables = client.get("/tables").json()
    assert len(all_tables) == 2

    seongsu = client.get("/tables", params={"location_code": "seongsu"}).json()
    assert [t["location_code"] for t in seongsu] == ["seongsu"]
    assert seongsu[0]["title"] == "성수 모임"

    none = client.get("/tables", params={"location_code": "hongdae"}).json()
    assert none == []

    bad = client.get("/tables", params={"location_code": "성수!!"})
    assert bad.status_code == 422


# ---------------------------------------------------------------------------
# 삭제 / IDOR
# ---------------------------------------------------------------------------
def test_owner_can_delete_own_table(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers, capacity=3)
    _, h2 = make_user()
    client.post(f"/tables/{table['id']}/join", headers=h2)

    deleted = client.delete(f"/tables/{table['id']}", headers=host_headers)
    assert deleted.status_code == 204
    assert client.get(f"/tables/{table['id']}").status_code == 404

    # 참여자 행도 함께 정리되어야 한다.
    with SessionLocal() as session:
        assert session.query(Participant).filter_by(table_id=table["id"]).count() == 0


def test_other_user_cannot_delete_table_403(client, make_user):
    _, host_headers = make_user(nickname="호스트")
    table = _new_table(client, host_headers, capacity=3)
    _, other_headers = make_user(nickname="침입자")

    forbidden = client.delete(f"/tables/{table['id']}", headers=other_headers)
    assert forbidden.status_code == 403, forbidden.text

    # 테이블은 그대로 남아 있어야 한다(IDOR 방어 실패 시 사라졌을 것).
    still_there = client.get(f"/tables/{table['id']}")
    assert still_there.status_code == 200
    assert still_there.json()["host_id"] == table["host_id"]


def test_other_participant_cannot_delete_table_403(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers, capacity=3)
    _, h2 = make_user()
    client.post(f"/tables/{table['id']}/join", headers=h2)

    assert client.delete(f"/tables/{table['id']}", headers=h2).status_code == 403
    assert client.get(f"/tables/{table['id']}").status_code == 200


def test_delete_requires_auth_and_unknown_table(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers)
    assert client.delete(f"/tables/{table['id']}").status_code == 401
    assert client.delete("/tables/4242", headers=host_headers).status_code == 404


# ---------------------------------------------------------------------------
# Race Condition: 동시 참여
# ---------------------------------------------------------------------------
def test_concurrent_joins_never_exceed_capacity(client, make_user):
    _, host_headers = make_user()
    table = _new_table(client, host_headers, capacity=2)  # 남은 자리 1개
    table_id = table["id"]

    contenders: list[int] = []
    for _ in range(5):
        user, _headers = make_user()
        contenders.append(user["id"])

    def attempt(user_id: int) -> str:
        with SessionLocal() as session:
            user = session.get(User, user_id)
            try:
                services.join_table(session, table_id, user)
                return "ok"
            except services.TableFull:
                return "full"
            except services.AlreadyJoined:
                return "duplicate"

    with ThreadPoolExecutor(max_workers=len(contenders)) as pool:
        results = list(pool.map(attempt, contenders))

    assert results.count("ok") == 1, results
    assert results.count("full") == len(contenders) - 1, results

    with SessionLocal() as session:
        stored = session.get(CoffeeTable, table_id)
        assert stored.participant_count == 2
        assert stored.status == "matched"


def test_password_hash_is_salted_and_not_reversible(client, make_user):
    user, _ = make_user(password="password123")
    with SessionLocal() as session:
        stored = session.get(User, user["id"])
        assert stored.password_hash.startswith("pbkdf2_sha256$")
        assert "password123" not in stored.password_hash

    # 같은 비밀번호라도 사용자마다 해시가 달라야 한다(salt).
    _, _ = make_user(password="password123")
    with SessionLocal() as session:
        hashes = {u.password_hash for u in session.query(User).all()}
        assert len(hashes) == 2


def test_token_uses_configured_secret_and_algorithm():
    token, ttl = create_access_token(123)
    payload = jwt.decode(token, config.SECRET_KEY, algorithms=["HS256"], issuer=config.JWT_ISSUER)
    assert payload["sub"] == "123"
    assert payload["iss"] == config.JWT_ISSUER
    assert ttl == config.ACCESS_TOKEN_EXPIRE_MINUTES * 60

    # 다른 키로는 검증되지 않는다.
    with pytest.raises(jwt.InvalidSignatureError):
        jwt.decode(token, "other-key-" + "b" * 32, algorithms=["HS256"], issuer=config.JWT_ISSUER)
