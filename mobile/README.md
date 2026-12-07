# ☕ CoffeeKing Mobile (Expo + TypeScript)

`coffeeking-secure` 백엔드(FastAPI)와 연동되는 React Native 앱입니다.
커피 한 잔 값으로 열리는 **테이블(합석) 매칭** 보드 — 로그인/회원가입, 장소별 테이블 목록, 합석 참여,
본인 테이블 삭제, 새 테이블 열기를 제공합니다.

- SDK: **Expo SDK 58** · React Native 0.88 · React 19 · TypeScript(strict)
- 실행: 안드로이드 실기기 **Expo Go** / 에뮬레이터 / 웹 미리보기

```
로그인·회원가입  ─▶  테이블 보드(장소 필터, 당겨서 새로고침)  ─▶  새 테이블 열기(모달)
                            └─ 합석하기 / 내 테이블 삭제
```

---

## 1. 사전 준비

| 항목 | 필요한 것 |
| --- | --- |
| Node.js | 20 LTS 이상 (개발 환경에서는 24.23.0 LTS 로 검증) |
| 폰 | Android 기기에 **Expo Go** 앱 설치 (Play 스토어) |
| 백엔드 | `projects/coffeeking` FastAPI 서버 (Python 3.12) |
| 네트워크 | 폰과 개발 PC가 **같은 Wi-Fi** |

---

## 2. 백엔드 실행

```bash
cd projects/coffeeking
pip install -r requirements.txt

cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # → .env 의 SECRET_KEY 에 붙여넣기

# 실기기(Expo Go)에서 붙으려면 0.0.0.0 으로 바인딩해야 한다.
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- `http://<PC의 LAN IP>:8000/docs` 가 PC 브라우저에서 열리면 준비 완료입니다.
- PC의 LAN IP 확인: `ip addr`(Linux/macOS) · `ipconfig`(Windows) → `192.168.x.x` 형태.
- 방화벽이 8000 포트 인바운드를 막고 있으면 폰에서 접속되지 않습니다.

---

## 3. API 주소 설정

앱은 `EXPO_PUBLIC_API_URL` 을 읽고, 없으면 플랫폼 기본값을 씁니다.

| 실행 환경 | 설정 값 | 비고 |
| --- | --- | --- |
| Android **에뮬레이터** | (설정 불필요) `http://10.0.2.2:8000` | 에뮬레이터에서 호스트 PC의 localhost |
| iOS 시뮬레이터 / 웹 | (설정 불필요) `http://localhost:8000` | |
| **실기기 + Expo Go** | `http://192.168.0.10:8000` (본인 PC IP) | `.env` 필수 |

```bash
cd projects/coffeeking/mobile
cp .env.example .env
# .env 안의 EXPO_PUBLIC_API_URL 을 PC의 LAN IP 로 바꾼다.
```

> `EXPO_PUBLIC_` 접두사가 붙은 값만 앱 번들에 주입됩니다.
> 여기에 **비밀 키를 넣지 마세요** — 번들에 그대로 포함되어 누구나 꺼낼 수 있습니다.

---

## 4. 앱 실행

```bash
cd projects/coffeeking/mobile
npm install          # 최초 1회 (node_modules 는 git 에서 제외됨)
npx expo start       # Metro 번들러 + QR 코드
```

- **실기기**: 터미널의 QR 코드를 Expo Go(Android)로 스캔. 같은 Wi-Fi가 아니면 `npx expo start --tunnel`.
- **에뮬레이터**: `npm run android` (또는 실행 중인 Metro에서 `a`).
- **웹 미리보기**: `npm run web` — 빠른 UI 확인용. 보안 저장소가 `localStorage` 로 대체됩니다(아래 보안 항목 참고).

> Node.js 버전이 낮거나 Expo Go의 SDK가 58이 아니면 실행이 거절됩니다.
> Expo Go 는 항상 최신 SDK만 지원하므로, 폰의 Expo Go 앱을 최신으로 유지하세요.

---

## 5. 화면과 기능

### `src/screens/AuthScreen.tsx` — 로그인 / 회원가입
- 탭 하나로 로그인 ↔ 회원가입 전환.
- 입력 검증: 이메일 형식, 비밀번호 8~128자, 닉네임 2~20자 (서버 `app/schemas.py` 와 같은 규칙으로 **먼저** 걸러 불필요한 왕복을 줄임).
- 회원가입은 `POST /auth/signup`(201, UserOut) 후 곧바로 `POST /auth/login` 으로 토큰을 받아 자동 로그인.
- 서버 에러 문구(`이미 가입된 이메일입니다.`, `이메일 또는 비밀번호가 올바르지 않습니다.`)를 그대로 표시.
- 비밀번호 표시/숨기기, 키보드 회피(KeyboardAvoidingView).

### `src/screens/BoardScreen.tsx` — 테이블 보드
- 장소 필터 칩: **전체 / 강남(gangnam) / 성수(seongsu) / 홍대(hongdae) / 잠실(jamsil) / 판교(pangyo)** → `GET /tables?location_code=...`
- 카드: 장소 배지 · 제목 · `matched`/`open` 배지 · 카페명 · **모집 인원 `2/4명`** · 1인당 최종 가격(`final_price_per_person`) · 정가 취소선 + 할인 칩 + 할인 안내.
- **당겨서 새로고침**(RefreshControl), 로딩/에러/빈 목록 상태 처리, 에러 시 "다시 시도".
- **합석하기**: `POST /tables/{id}/join` → 응답으로 받은 최신 테이블로 해당 카드만 교체(인원·할인·status 즉시 반영). 정원 초과·중복 참여(409)는 서버 문구를 그대로 토스트로 보여 주고 목록을 새로 고침.
- **테이블 삭제**: `host_id === 내 id` 인 카드에만 버튼 노출 → 확인 다이얼로그 → `DELETE /tables/{id}`(204) → 목록에서 제거. 최종 권한 판정은 서버(403)가 한다.
- 필터를 연달아 바꿔도 **늦게 도착한 이전 응답이 화면을 덮지 않도록** 요청 순번으로 무시.

### `src/components/CreateTableModal.tsx` — 새 테이블 열기
- 제목(2~60자), 장소(프리셋 칩 + 직접 입력), 카페 이름(2~80자), 정원 스테퍼(**2~6명**).
- `POST /tables` — 서버가 작성자를 자동으로 1번째 참여자로 넣고 `participant_count=1`, `status=open` 으로 응답.
- 생성 후 필터 밖 장소면 필터를 "전체"로 되돌려 결과를 바로 확인시킴.

### `src/components/TableCard.tsx`
- 카드 한 건의 표시 + 버튼 활성/비활성 판단(내 테이블·마감·정원 초과).

---

## 6. 백엔드 API 대응표

| 앱 함수 (`src/api/client.ts`) | 엔드포인트 | 요청 | 응답 |
| --- | --- | --- | --- |
| `api.signup` | `POST /auth/signup` | `{email, password, nickname}` | 201 `User` |
| `api.login` | `POST /auth/login` | `{email, password}` | `{access_token, token_type, expires_in, user}` |
| `api.me` | `GET /auth/me` (Bearer) | – | `User` |
| `api.listTables` | `GET /tables?limit=50&location_code=` | – (공개) | `CoffeeTable[]` |
| `api.getTable` | `GET /tables/{id}` | – (공개) | `TableDetail`(참여자 포함) |
| `api.createTable` | `POST /tables` (Bearer) | `{title, cafe_name, location_code, capacity}` | 201 `CoffeeTable` |
| `api.joinTable` | `POST /tables/{id}/join` (Bearer) | – | `CoffeeTable` (정원 초과/중복 409) |
| `api.deleteTable` | `DELETE /tables/{id}` (Bearer) | – | 204 (타인 403) |

응답 필드는 백엔드 Pydantic 스키마와 **이름 그대로** 맞췄습니다:
`location_code`, `cafe_name`, `capacity`, `participant_count`, `price_per_person`,
`discount_per_person`, `final_price_per_person`, `status`(`open|matched|closed`), `host_id`, `meeting_at`.

`meeting_at` 은 서버가 **UTC(ISO-8601)** 로 주므로 화면에서 기기 시간대로 변환해 표시합니다(`src/utils/format.ts`).

---

## 7. 보안 포인트

1. **JWT는 `expo-secure-store` 에 저장** (`src/storage/tokenStorage.ts`)
   - iOS는 **Keychain**, Android는 **Keystore 기반 암호화 저장소**를 씁니다. `AsyncStorage` 는 평문(파일)이라 루팅·백업·디버그 빌드에서 토큰이 그대로 노출됩니다.
   - 접근성은 `WHEN_UNLOCKED_THIS_DEVICE_ONLY` — 기기가 잠금 해제된 동안만 읽히고, **다른 기기 백업으로 복원되지 않습니다.**
   - 저장/조회/삭제 실패는 예외를 삼키지 않고 `false`·`null` 로 돌려 화면이 상태를 알 수 있게 했습니다.
2. **401 → 자동 로그아웃** (`src/api/client.ts`)
   - 응답이 401이면 토큰을 **즉시 삭제**하고 `onUnauthorized` 구독자(App 루트)에게 알려 로그인 화면으로 되돌립니다. 화면마다 401 처리가 흩어지지 않습니다.
   - 앱 시작 시 저장된 토큰으로 `GET /auth/me` 를 호출해 유효성 확인 후 보드로 진입(만료 토큰이면 바로 로그인 화면). 네트워크 오류로 확인만 실패한 경우 토큰을 지우지 않습니다.
3. **클라이언트 입력 검증은 서버 검증의 보조**
   - 서버와 같은 규칙(이메일 패턴, 비밀번호 8~128자, 닉네임 2~20자, 정원 2~6, `location_code` 패턴)으로 미리 막지만, **최종 판정은 항상 서버**입니다. 422 응답의 `detail` 배열도 사람이 읽을 수 있는 문구로 파싱합니다.
4. **권한은 화면이 아니라 서버가 판정**
   - 삭제 버튼은 `host_id` 가 내 id일 때만 노출하지만, 실제 차단은 서버의 403(IDOR 방어)입니다. 앱은 403/404 를 그대로 안내합니다.
5. **동시성**: 정원 초과 합석은 서버의 조건부 UPDATE(CAS)가 최종 판정합니다. 앱은 409 를 받으면 목록을 새로 고침해 실제 상태를 다시 보여 줍니다.
6. **평문 HTTP는 개발 전용**
   - 기본값이 `http://10.0.2.2:8000` / `http://localhost:8000` 인 것은 로컬 개발 편의를 위해서입니다. 배포 시에는 **HTTPS** 주소를 `EXPO_PUBLIC_API_URL` 로 넣고, Android 스탠드얼론 빌드에서는 cleartext HTTP 를 허용하지 마세요.
7. **웹 fallback 경고**
   - 웹에는 SecureStore가 없어 `localStorage` 로 대체합니다(XSS 노출). **웹은 UI 미리보기용**이며, 실제 서비스 웹은 `httpOnly + Secure + SameSite` 쿠키로 옮겨야 합니다.
8. **로그에 비밀값을 남기지 않음**: 토큰·비밀번호는 `console.log` 하지 않습니다.

### 알려진 한계 (다음 단계 후보)
- 리프레시 토큰이 없어 액세스 토큰 수명(기본 60분)이 지나면 재로그인이 필요합니다.
- 토큰 탈취 대비 서버 측 토큰 폐기(블랙리스트)·회전이 없습니다.
- 인증서 피닝(pinning), 화면 캡처 차단(`expo-screen-capture`)은 미적용입니다.

---

## 8. 프로젝트 구조

```
mobile/
├── App.tsx                        # 세션 복원 · 401 처리 · 화면 분기
├── index.ts                       # Expo 엔트리
├── app.json                       # 앱 이름/slug/패키지, expo-secure-store 플러그인
├── .env.example                   # EXPO_PUBLIC_API_URL 예시
├── src/
│   ├── api/
│   │   ├── client.ts              # Base URL, fetch 래퍼, 에러 파싱, 401 자동 로그아웃
│   │   └── types.ts               # 백엔드 스키마와 1:1 타입
│   ├── storage/
│   │   └── tokenStorage.ts        # expo-secure-store (+ 웹 localStorage fallback)
│   ├── screens/
│   │   ├── AuthScreen.tsx
│   │   └── BoardScreen.tsx
│   ├── components/
│   │   ├── TableCard.tsx
│   │   └── CreateTableModal.tsx
│   ├── utils/
│   │   ├── format.ts             # 금액/시각 포매터
│   │   └── validation.ts         # 서버와 같은 입력 검증 규칙(화면·테스트 공용)
│   └── theme.ts                  # 색·간격·장소 코드 라벨
├── __tests__ 위치: src/{api,storage,utils}/__tests__/*.test.ts
└── tsconfig.json                  # strict + jest 타입
```

---

## 9. 검증

```bash
cd projects/coffeeking/mobile
npm install
npm run typecheck       # tsc --noEmit
npm test                # jest (jest-expo)
npx expo-doctor         # 의존성·설정 진단
npx expo export --platform android --output-dir /tmp/expo-export-android   # Metro 번들 실제 생성
```

| 검증 | 명령 | 결과 |
| --- | --- | --- |
| 타입 | `npx tsc --noEmit` | **에러 0건** (앱 + 테스트 포함, strict) |
| 테스트 | `npm test` | **4 스위트 / 35 테스트 통과** |
| 프로젝트 진단 | `npx expo-doctor` | **20/20 통과** |
| 번들 | `npx expo export --platform android` | Hermes 번들 생성 성공(614 모듈) |
| 웹 번들 | `npx expo export --platform web` | 생성 성공 |

테스트가 고정하는 것:

- `src/storage/__tests__/tokenStorage.test.ts` — 토큰이 **SecureStore**(키 이름·`WHEN_UNLOCKED_THIS_DEVICE_ONLY`)에 저장되고, 저장소 예외가 앱을 죽이지 않는지.
  → 누군가 구현을 `AsyncStorage` 로 되돌리면 이 테스트가 깨집니다.
- `src/api/__tests__/client.test.ts` — 요청 경로/메서드/헤더, 인증이 필요한 곳에만 Bearer 부착, **401 시 토큰 삭제 + 세션 만료 통보**, 네트워크 실패(status 0), FastAPI 에러 형태(`detail` 문자열 / 422 배열) 파싱, 204 처리.
- `src/utils/__tests__/validation.test.ts` — 이메일·비밀번호·닉네임·정원(2~6)·장소 코드 규칙이 백엔드 Pydantic 제약과 같은지.
- `src/utils/__tests__/format.test.ts` — 금액 콤마 표기, UTC→기기 시간대 변환.


---

## 10. 문제 해결

| 증상 | 원인 | 해결 |
| --- | --- | --- |
| `서버에 연결할 수 없습니다. API 주소(http://10.0.2.2:8000)...` | 실기기인데 에뮬레이터 기본값을 쓰는 중 | `.env` 에 PC의 LAN IP 설정 후 **Metro 재시작** |
| 앱이 계속 로그인 화면으로 돌아옴 | 액세스 토큰 만료(기본 60분) 또는 서버 `SECRET_KEY` 변경으로 기존 토큰 무효화 | 다시 로그인. 서버 `.env` 의 `SECRET_KEY` 를 고정 |
| QR 스캔 후 연결 실패 | 폰과 PC가 다른 네트워크 | 같은 Wi-Fi 사용 또는 `npx expo start --tunnel` |
| `The project is incompatible with this version of Expo Go` | Expo Go SDK 불일치 | Expo Go 최신 업데이트(프로젝트는 SDK 58) |
| `합석하기`가 409 | 이미 참여했거나 정원이 참 | 토스트 문구 확인 후 목록 새로 고침 |
| `삭제`가 403 | 내가 연 테이블이 아님 | 작성자만 삭제 가능(서버 정책) |

---

## 11. 라이선스 메모

`LICENSE` 는 Expo 템플릿에서 함께 받은 파일(MIT, 650 Industries)입니다. 저장소 라이선스 정책에 맞게 교체하거나 삭제하세요.
