# ☕ CoffeeKing — 커피 주문 + 테이블 매칭 네트워킹

커피를 주문하고, **위치·관심사가 비슷한 사람들과 테이블(합석)을 매칭**해 주는 서비스의 백엔드 스켈레톤입니다.
"빠르게 뼈대를 세우되, 인증·DB 트랜잭션·권한·보안은 정석으로" 라는 방향에 맞춰
프레임워크가 해 주는 부분은 그대로 쓰고, **돈과 권한이 걸린 지점은 직접 통제**했습니다.

```
.
├── app/
│   ├── __init__.py
│   ├── config.py      # 환경변수 설정, SECRET_KEY (하드코딩 금지 + 미설정 경고)
│   ├── database.py    # 엔진/세션/Base, SQLite PRAGMA(foreign_keys, WAL, busy_timeout)
│   ├── models.py      # User, CoffeeTable, Participant (+ DB 제약조건, UTC DateTime)
│   ├── security.py    # PBKDF2-HMAC-SHA256 해싱, JWT 발급/검증
│   ├── schemas.py     # Pydantic v2 요청/응답 스키마(길이·범위·패턴 검증)
│   ├── deps.py        # Bearer 토큰 → User 의존성 (401 처리)
│   ├── services.py    # 비즈니스 로직 + 트랜잭션 경계(참여 CAS, 삭제 권한)
│   └── main.py        # FastAPI 라우터/앱
├── tests/
│   ├── conftest.py            # 테스트 전용 DB·환경변수, TestClient, user 헬퍼
│   └── test_coffeeking.py     # 21개 테스트
├── requirements.txt
├── pytest.ini
├── .env.example
└── .gitignore
```

## API

| 메서드 | 경로 | 인증 | 설명 |
| --- | --- | --- | --- |
| GET | `/health` | - | 헬스체크 |
| POST | `/auth/signup` | - | 회원가입 (201 / 이메일 중복 409) |
| POST | `/auth/login` | - | 로그인 → `{"access_token", "token_type", "expires_in", "user"}` |
| GET | `/auth/me` | Bearer | 내 정보 |
| GET | `/tables` | - | 목록. `location_code`, `status`, `limit`, `offset` 필터 |
| GET | `/tables/{id}` | - | 상세(참여자 목록 포함) |
| POST | `/tables` | Bearer | 테이블 생성(작성자 자동 1인 참여) |
| POST | `/tables/{id}/join` | Bearer | 합석 참여. 정원 초과/중복 409 |
| DELETE | `/tables/{id}` | Bearer | 삭제. **작성자만**(타인 403) |

`GET /docs` (Swagger UI), `GET /openapi.json` 도 그대로 쓸 수 있습니다.

### 비즈니스 규칙

- 테이블 정원 **2~6명**(2명 = 1:1, 3명 이상 = 그룹).
- **3인 이상**이면 1인당 **500원 할인**. 응답의 `discount_per_person`, `final_price_per_person` 로 확인.
- 정원이 차면 `status` 가 `open` → **`matched`** 로 자동 전환되고 이후 참여는 거절(409).
- 모든 시각은 **UTC 로 저장·응답**(KST 19:00 입력 → `10:00:00Z`). 표시는 클라이언트에서 변환.

## 로컬 실행

```bash
cd projects/coffeeking
python -m venv .venv && source .venv/bin/activate     # (선택)
pip install -r requirements.txt

cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # → .env 의 SECRET_KEY 에 붙여넣기

uvicorn app.main:app --reload --env-file .env
# http://127.0.0.1:8000/docs
```

`.env` 없이 실행하면 개발용 임시 키를 쓰고 경고를 남깁니다(운영 배포 금지).
DB는 기본으로 프로젝트 폴더의 SQLite 파일(`coffeeking.db`)을 씁니다.

## 테스트

```bash
cd projects/coffeeking
pip install -r requirements.txt
python -m pytest -q          # 35 passed
```

테스트는 `tests/conftest.py` 에서 **임시 SQLite 파일 + 고정 SECRET_KEY** 를 환경변수로 주입하고,
테스트마다 스키마를 drop/create 해 서로 영향을 주지 않습니다(개발 DB는 건드리지 않음).
`python -m pytest -v` 로 케이스 이름을 함께 볼 수 있습니다.

## 배포 (Render)

저장소 루트의 `render.yaml` 이 Blueprint 로 웹 서비스와 PostgreSQL 을 함께 정의합니다.
Render 대시보드에서 **New → Blueprint** → 이 저장소를 고르면 `coffeeking-api`(웹)와
`coffeeking-db`(PostgreSQL)가 생성됩니다.

- `ENVIRONMENT=production`, `SECRET_KEY` 는 Render 가 자동 생성(`generateValue`), `DATABASE_URL` 은 DB 연결 문자열 주입.
- 운영에서는 `SECRET_KEY` 가 없거나 32자 미만이면 앱이 **부팅 시점에 RuntimeError 로 실패**합니다(약한 키로 토큰이 위조 가능해지는 것보다 안전).
- `DATABASE_URL` 이 `postgres://` / `postgresql://` 로 와도 `postgresql+psycopg://` 로 자동 정규화되어 psycopg v3 드라이버로 붙습니다.
- 헬스체크 경로는 `GET /health` 입니다.
- 무료 플랜은 웹 서비스가 일정 시간 미사용 시 슬립되고, 무료 PostgreSQL 은 만료 정책이 있으니 장기 운영 전 Render 요금/정책을 확인하세요.

## 보안 설계 포인트

### 1) 비밀번호: PBKDF2-HMAC-SHA256 + 사용자별 salt
- `hashlib.pbkdf2_hmac("sha256", …)` 16바이트 랜덤 salt, **260,000회** 반복.
- 저장 형식 `pbkdf2_sha256$<iterations>$<salt>$<dk>` — 반복 횟수를 함께 저장해 나중에 비용을 올려도 기존 사용자 검증이 가능.
- 비교는 `hmac.compare_digest` (타이밍 공격 방지).
- bcrypt/passlib 로 바꾸고 싶으면 `hash_password`/`verify_password` 두 함수만 교체하면 된다(스키마에 알고리즘명이 들어 있음).

### 2) JWT: HS256, exp 필수, alg 고정
- `SECRET_KEY` 는 **환경변수에서만** 읽는다(코드에 키 없음). 미설정이면 개발용 키 + `WARNING` 로그, `ENVIRONMENT=production` 에서는 로딩 실패.
- 클레임: `sub`(문자열 사용자 id), `iat`, `exp`, `iss`, `typ`. 디코딩 시 `require=["exp","iat","sub"]` + `verify_iss`.
- `algorithms=["HS256"]` 를 **명시**해 `alg: none` / RS↔HS 알고리즘 혼동 공격을 차단(테스트로 확인).
- 서명 위조·만료·형식 오류는 모두 **401 + `WWW-Authenticate: Bearer`**.

### 3) IDOR 방어: 삭제 권한은 DB의 host_id 로만 판정
- `DELETE /tables/{id}` 는 본문/쿼리로 받은 사용자 id 를 신뢰하지 않고, **토큰 주체 → DB의 `host_id`** 와 비교.
- 타인 테이블 삭제 시 **403**, 없는 테이블은 404. 테스트에서 403 이후에도 테이블이 그대로 남는 것까지 확인.

### 4) 동시 합석(Race Condition): 조건부 UPDATE = compare-and-set
읽고-검사하고-쓰는 방식(`SELECT` 후 `count < capacity` 검사 → `INSERT`)은 동시 요청에서 정원을 초과한다.
그래서 좌석 확보를 **단일 UPDATE** 로 원자화했습니다.

```sql
UPDATE coffee_tables
   SET participant_count = participant_count + 1
 WHERE id = :id
   AND status = 'open'
   AND participant_count < capacity              -- 좌석이 남아 있을 때만
   AND id NOT IN (SELECT table_id FROM participants WHERE user_id = :uid)
```

- `rowcount == 1` 인 요청만 좌석을 얻고, 0 이면 409(정원 초과/중복)로 거절 → **초과 판매 불가**.
- 참여자 INSERT 는 `UNIQUE(table_id, user_id)` 가 최후 방어선(중복 참여 시 좌석 증가도 함께 롤백).
- 할인액과 `matched` 전환도 **같은 트랜잭션**에서 `CASE` UPDATE 로 처리해 "3명인데 할인 0원" 같은 중간 상태가 남지 않는다.
- DB 레벨에도 `CHECK (participant_count BETWEEN 1 AND capacity)` 를 걸어 애플리케이션 버그 시에도 정원 초과 행이 생기지 않는다.
- 이 방식은 SQLite/PostgreSQL/MySQL 에서 동일하게 동작한다(SQLite 는 WAL + `busy_timeout`).
- 테스트: 남은 자리 1개에 5명이 동시에 참여 → **정확히 1명 성공, 4명 409**, 최종 `2/2 matched`.

### 5) 입력 검증
- Pydantic v2 로 이메일 형식·길이, 비밀번호 8~128자, 닉네임 2~20자, 정원 2~6, 위치 코드 패턴(`^[a-z0-9_-]{2,24}$`)을 검증 → 잘못된 입력은 **422**.
- SQL 은 전부 SQLAlchemy 파라미터 바인딩(문자열 조합 없음) → SQL 인젝션 차단.
- 로그인 실패 메시지를 "이메일 또는 비밀번호가 올바르지 않습니다"로 통일하고, 없는 계정에도 더미 해시 연산을 수행 → **계정 열거(user enumeration) 완화**.
- 응답 스키마(`UserOut`)에 `password_hash` 가 없어 해시가 노출되지 않는다.

### 6) 그 밖에
- CORS 는 환경변수 목록만 허용, 쿠키 미사용(`allow_credentials=False`) → CSRF 표면 최소화.
- 비밀값·DB 파일·가상환경은 `.gitignore` 로 제외(`.env.example` 만 커밋).

## 다음 단계(포트폴리오 확장 후보)

- 테이블 **나가기/취소** + 대기열, 정원 변경, 신고/차단.
- `refresh token` + 짧은 access token, 로그인 시도 rate limit(IP·계정 기준).
- Alembic 마이그레이션, PostgreSQL + Docker Compose, GitHub Actions(CI에서 pytest).
- 프론트엔드(지도 기반 위치 선택, 관심사 태그)와 카페 메뉴/주문 도메인 연결.
