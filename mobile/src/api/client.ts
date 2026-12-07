/**
 * CoffeeKing API 클라이언트.
 *
 * - Base URL: EXPO_PUBLIC_API_URL (없으면 플랫폼 기본값)
 *     Android 에뮬레이터 → http://10.0.2.2:8000 (호스트 PC 의 localhost)
 *     iOS 시뮬레이터/웹  → http://localhost:8000
 *     Expo Go 실기기      → PC 의 LAN IP 를 .env 에 직접 넣어야 한다
 * - 인증: Authorization: Bearer <JWT>
 * - 401 을 받으면 토큰을 지우고 구독자(앱 루트)에게 세션 만료를 알린다.
 */
import { Platform } from 'react-native';

import { clearAccessToken, getAccessToken } from '../storage/tokenStorage';
import type {
  AuthToken,
  CoffeeTable,
  CreateTablePayload,
  LoginPayload,
  SignupPayload,
  TableDetail,
  User,
} from './types';

/** 에뮬레이터/시뮬레이터에서 호스트 머신에 붙는 기본 주소 */
const DEFAULT_BASE_URL: string =
  Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';

const configuredBaseUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').trim();

/** 후행 슬래시를 제거해 `${BASE}/tables` 조합에서 `//` 가 생기지 않게 한다. */
export const API_BASE_URL: string = (configuredBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');

/** 느린 네트워크에서 화면이 영원히 로딩에 걸리지 않도록 요청 상한을 둔다. */
const REQUEST_TIMEOUT_MS = 10_000;

/** 서버 에러를 화면에서 그대로 쓸 수 있게 감싼 예외. */
export class ApiError extends Error {
  /** HTTP 상태 코드. 네트워크 실패는 0. */
  readonly status: number;
  /** 서버가 준 원본 detail (문자열 또는 FastAPI 422 배열) */
  readonly detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

/* ------------------------------------------------------------------ */
/* 401(세션 만료) 구독                                                 */
/* ------------------------------------------------------------------ */

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/**
 * 401 이 발생했을 때 호출될 리스너 등록. 해제 함수를 돌려준다.
 * 화면마다 401 처리를 흩어 놓지 않고 앱 루트 한 곳에서 로그인 화면으로 되돌린다.
 */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  unauthorizedListeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn('[api] onUnauthorized 리스너 오류', error);
    }
  });
}

/* ------------------------------------------------------------------ */
/* 에러 메시지 파싱                                                     */
/* ------------------------------------------------------------------ */

const STATUS_FALLBACK_MESSAGES: Record<number, string> = {
  400: '요청이 올바르지 않습니다.',
  401: '로그인이 필요합니다.',
  403: '권한이 없습니다.',
  404: '요청한 정보를 찾을 수 없습니다.',
  409: '이미 처리된 요청입니다.',
  422: '입력값을 확인해 주세요.',
  429: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  500: '서버 오류가 발생했습니다.',
};

/**
 * FastAPI 는 HTTPException 을 {"detail": "메시지"} 로,
 * 요청 검증 실패(422)는 {"detail": [{"loc": [...], "msg": "...", "type": "..."}]} 로 준다.
 * 두 형태와 비-JSON 응답을 모두 사람이 읽을 수 있는 한 줄로 바꾼다.
 */
export function parseErrorMessage(payload: unknown, status: number): string {
  if (typeof payload === 'string' && payload.trim().length > 0) {
    // JSON 이 아닌 응답(프록시 HTML 오류 페이지 등)은 너무 길면 자른다.
    const text = payload.trim();
    return text.length > 200 ? `${text.slice(0, 200)}…` : text;
  }

  if (payload && typeof payload === 'object') {
    const detail = (payload as { detail?: unknown }).detail;

    if (typeof detail === 'string' && detail.trim().length > 0) {
      return detail;
    }

    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (item && typeof item === 'object' && typeof (item as { msg?: unknown }).msg === 'string') {
            return (item as { msg: string }).msg;
          }
          return null;
        })
        .filter((message): message is string => Boolean(message));

      if (messages.length > 0) {
        return Array.from(new Set(messages)).join('\n');
      }
    }
  }

  return STATUS_FALLBACK_MESSAGES[status] ?? `요청이 실패했습니다. (HTTP ${status})`;
}

/* ------------------------------------------------------------------ */
/* 공통 요청 처리                                                       */
/* ------------------------------------------------------------------ */

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  /** false 면 Authorization 헤더를 붙이지 않는다(공개 엔드포인트). */
  auth?: boolean;
}

async function readPayload(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return null;
  }
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = options;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = await getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    const message = controller.signal.aborted
      ? '서버 응답이 없습니다. 잠시 후 다시 시도해 주세요.'
      : `서버에 연결할 수 없습니다. API 주소(${API_BASE_URL})와 네트워크를 확인해 주세요.`;
    throw new ApiError(message, 0, error);
  } finally {
    clearTimeout(timeout);
  }

  // 토큰이 만료·폐기됐거나 위조된 경우: 저장된 토큰을 즉시 버리고 로그인 화면으로 되돌린다.
  if (response.status === 401) {
    await clearAccessToken();
    notifyUnauthorized();
  }

  if (!response.ok) {
    const payload = await readPayload(response);
    throw new ApiError(parseErrorMessage(payload, response.status), response.status, payload);
  }

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  return (await readPayload(response)) as T;
}

/* ------------------------------------------------------------------ */
/* 엔드포인트                                                           */
/* ------------------------------------------------------------------ */

export const api = {
  /** POST /auth/signup → 201 UserOut (토큰은 주지 않는다) */
  signup(payload: SignupPayload): Promise<User> {
    return request<User>('/auth/signup', { method: 'POST', body: payload, auth: false });
  },

  /** POST /auth/login → access_token + user */
  login(payload: LoginPayload): Promise<AuthToken> {
    return request<AuthToken>('/auth/login', { method: 'POST', body: payload, auth: false });
  },

  /** GET /auth/me → 현재 사용자 (앱 시작 시 토큰 유효성 확인용) */
  me(): Promise<User> {
    return request<User>('/auth/me');
  },

  /**
   * GET /tables?location_code=...&limit=...
   * 서버는 인증 없이 조회를 허용한다(목록만 공개, 쓰기는 인증 필요).
   */
  listTables(locationCode?: string | null): Promise<CoffeeTable[]> {
    // RN 의 URLSearchParams 구현은 플랫폼별 편차가 있어 문자열로 직접 조립한다.
    const query = ['limit=50'];
    if (locationCode) {
      query.push(`location_code=${encodeURIComponent(locationCode)}`);
    }
    return request<CoffeeTable[]>(`/tables?${query.join('&')}`, { auth: false });
  },

  /** GET /tables/{id} → 참여자 목록 포함 상세 */
  getTable(tableId: number): Promise<TableDetail> {
    return request<TableDetail>(`/tables/${tableId}`, { auth: false });
  },

  /** POST /tables → 201 TableOut (작성자는 서버가 자동으로 1인 참여시킨다) */
  createTable(payload: CreateTablePayload): Promise<CoffeeTable> {
    return request<CoffeeTable>('/tables', { method: 'POST', body: payload });
  },

  /** POST /tables/{id}/join → 갱신된 TableOut. 정원 초과·중복 참여는 409 */
  joinTable(tableId: number): Promise<CoffeeTable> {
    return request<CoffeeTable>(`/tables/${tableId}/join`, { method: 'POST' });
  },

  /** DELETE /tables/{id} → 204. 작성자가 아니면 403 */
  deleteTable(tableId: number): Promise<void> {
    return request<void>(`/tables/${tableId}`, { method: 'DELETE' });
  },
};
