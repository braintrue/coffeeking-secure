/**
 * API 클라이언트 계약 테스트.
 * - 요청 경로/메서드/헤더가 백엔드 규격과 맞는지
 * - 401 을 받으면 토큰을 지우고 세션 만료를 알리는지
 * - FastAPI 에러 형태({"detail": "..."} / 422 배열)를 문구로 파싱하는지
 */
jest.mock('../../storage/tokenStorage', () => ({
  getAccessToken: jest.fn(),
  clearAccessToken: jest.fn(),
  saveAccessToken: jest.fn(),
}));

import { clearAccessToken, getAccessToken } from '../../storage/tokenStorage';
import { API_BASE_URL, ApiError, api, onUnauthorized, parseErrorMessage } from '../client';

const getAccessTokenMock = getAccessToken as jest.Mock;
const clearAccessTokenMock = clearAccessToken as jest.Mock;

const fetchMock = jest.fn();
// 테스트에서 전역 fetch 를 교체한다.
global.fetch = fetchMock as unknown as typeof fetch;

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as unknown as Response;
}

function lastCall() {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [
    string,
    { method: string; headers: Record<string, string>; body?: string },
  ];
  return { url, init };
}

describe('API_BASE_URL', () => {
  it('EXPO_PUBLIC_API_URL 이 없으면 플랫폼 기본값(시뮬레이터/웹: localhost)을 쓴다', () => {
    expect(API_BASE_URL).toBe('http://localhost:8000');
  });
});

describe('요청 규격', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAccessTokenMock.mockResolvedValue(null);
  });

  it('signup 은 POST /auth/signup, 인증 헤더 없이 보낸다', async () => {
    const user = { id: 1, email: 'a@b.co', nickname: '창섭', created_at: '2026-12-08T00:00:00Z' };
    fetchMock.mockResolvedValueOnce(response(user, 201));

    await expect(api.signup({ email: 'a@b.co', password: 'password123', nickname: '창섭' })).resolves.toEqual(user);

    const { url, init } = lastCall();
    expect(url).toBe(`${API_BASE_URL}/auth/signup`);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body as string)).toEqual({
      email: 'a@b.co',
      password: 'password123',
      nickname: '창섭',
    });
  });

  it('login 은 토큰과 사용자를 돌려준다', async () => {
    const token = {
      access_token: 'jwt',
      token_type: 'bearer',
      expires_in: 3600,
      user: { id: 1, email: 'a@b.co', nickname: '창섭', created_at: '2026-12-08T00:00:00Z' },
    };
    fetchMock.mockResolvedValueOnce(response(token));

    await expect(api.login({ email: 'a@b.co', password: 'password123' })).resolves.toEqual(token);
    expect(lastCall().url).toBe(`${API_BASE_URL}/auth/login`);
  });

  it('인증이 필요한 요청에는 Bearer 토큰을 붙인다', async () => {
    getAccessTokenMock.mockResolvedValue('jwt-token');
    fetchMock.mockResolvedValueOnce(response([], 200));

    await api.createTable({
      title: '성수 커피',
      cafe_name: '어니언 성수',
      location_code: 'seongsu',
      capacity: 4,
    });

    const { url, init } = lastCall();
    expect(url).toBe(`${API_BASE_URL}/tables`);
    expect(init.headers.Authorization).toBe('Bearer jwt-token');
  });

  it('listTables 는 공개 엔드포인트로 location_code 필터를 쿼리에 넣는다', async () => {
    fetchMock.mockResolvedValueOnce(response([]));

    await api.listTables('seongsu');

    const { url, init } = lastCall();
    expect(url).toBe(`${API_BASE_URL}/tables?limit=50&location_code=seongsu`);
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('location 없이 호출하면 필터 없이 limit 만 붙는다', async () => {
    fetchMock.mockResolvedValueOnce(response([]));
    await api.listTables(null);
    expect(lastCall().url).toBe(`${API_BASE_URL}/tables?limit=50`);
  });

  it('join 은 POST /tables/{id}/join', async () => {
    getAccessTokenMock.mockResolvedValue('jwt-token');
    fetchMock.mockResolvedValueOnce(response({ id: 7 }));

    await api.joinTable(7);
    expect(lastCall().url).toBe(`${API_BASE_URL}/tables/7/join`);
    expect(lastCall().init.method).toBe('POST');
  });

  it('delete 는 204(본문 없음)를 정상 종료로 처리한다', async () => {
    getAccessTokenMock.mockResolvedValue('jwt-token');
    fetchMock.mockResolvedValueOnce(response(undefined, 204));

    await expect(api.deleteTable(7)).resolves.toBeUndefined();
    expect(lastCall().init.method).toBe('DELETE');
  });
});

describe('401 세션 만료', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAccessTokenMock.mockResolvedValue('expired-token');
    clearAccessTokenMock.mockResolvedValue(undefined);
  });

  it('토큰을 삭제하고 구독자에게 알린 뒤 ApiError 를 던진다', async () => {
    const listener = jest.fn();
    const unsubscribe = onUnauthorized(listener);

    fetchMock.mockResolvedValueOnce(response({ detail: '인증이 필요합니다.' }, 401));

    await expect(api.me()).rejects.toMatchObject({ status: 401, message: '인증이 필요합니다.' });
    expect(clearAccessTokenMock).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it('구독을 해제하면 더 이상 알리지 않는다', async () => {
    const listener = jest.fn();
    const unsubscribe = onUnauthorized(listener);
    unsubscribe();

    fetchMock.mockResolvedValueOnce(response({ detail: '유효하지 않은 토큰입니다.' }, 401));

    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('네트워크 오류', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAccessTokenMock.mockResolvedValue(null);
  });

  it('서버에 닿지 않으면 status 0 과 API 주소를 담아 알린다', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));

    const error = await api.login({ email: 'a@b.co', password: 'password123' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toContain(API_BASE_URL);
  });
});

describe('parseErrorMessage', () => {
  it('문자열 detail 을 그대로 쓴다', () => {
    expect(parseErrorMessage({ detail: '이미 가입된 이메일입니다.' }, 409)).toBe(
      '이미 가입된 이메일입니다.',
    );
  });

  it('FastAPI 422 배열을 중복 없이 합친다', () => {
    const payload = {
      detail: [
        { loc: ['body', 'title'], msg: 'String should have at least 2 characters' },
        { loc: ['body', 'cafe_name'], msg: 'String should have at least 2 characters' },
        { loc: ['body', 'capacity'], msg: 'Input should be less than or equal to 6' },
      ],
    };
    expect(parseErrorMessage(payload, 422)).toBe(
      'String should have at least 2 characters\nInput should be less than or equal to 6',
    );
  });

  it('본문이 없으면 상태 코드 기본 문구로 대체한다', () => {
    expect(parseErrorMessage(null, 403)).toBe('권한이 없습니다.');
    expect(parseErrorMessage({}, 418)).toBe('요청이 실패했습니다. (HTTP 418)');
  });

  it('JSON 이 아닌 응답은 잘라서 보여 준다', () => {
    expect(parseErrorMessage('<html>Bad Gateway</html>', 502)).toBe('<html>Bad Gateway</html>');
  });
});
