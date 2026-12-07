/**
 * 입력 검증 규칙.
 *
 * 백엔드 app/schemas.py 의 Pydantic 제약과 같은 값으로 맞춰 두었다.
 * 화면에서 먼저 걸러 불필요한 왕복과 422 응답을 줄이는 것이 목적이며,
 * **최종 판정은 항상 서버**가 한다(클라이언트 검증은 우회될 수 있다).
 */
import { MAX_TABLE_CAPACITY, MIN_TABLE_CAPACITY } from '../api/types';

/** schemas.py: _EMAIL_PATTERN */
export const EMAIL_PATTERN = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+$/;

/** schemas.py: LocationCode — ^[a-z0-9_\-]{2,24}$ */
export const LOCATION_PATTERN = /^[a-z0-9_-]{2,24}$/;

export type AuthMode = 'login' | 'signup';

export interface AuthFieldErrors {
  email?: string;
  password?: string;
  nickname?: string;
}

/** 로그인/회원가입 공통 검증. 회원가입일 때만 닉네임을 본다. */
export function validateAuth(
  mode: AuthMode,
  email: string,
  password: string,
  nickname = '',
): AuthFieldErrors {
  const errors: AuthFieldErrors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) {
    errors.email = '이메일을 입력해 주세요.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = '이메일 형식이 올바르지 않습니다.';
  }

  if (!password) {
    errors.password = '비밀번호를 입력해 주세요.';
  } else if (password.length < 8) {
    errors.password = '비밀번호는 8자 이상이어야 합니다.';
  } else if (password.length > 128) {
    errors.password = '비밀번호는 128자 이하여야 합니다.';
  }

  if (mode === 'signup') {
    const trimmedNickname = nickname.trim();
    if (!trimmedNickname) {
      errors.nickname = '닉네임을 입력해 주세요.';
    } else if (trimmedNickname.length < 2 || trimmedNickname.length > 20) {
      errors.nickname = '닉네임은 2~20자 사이여야 합니다.';
    }
  }

  return errors;
}

export interface TableFormInput {
  title: string;
  cafeName: string;
  locationCode: string;
  capacity: number;
}

export interface TableFormErrors {
  title?: string;
  location?: string;
  cafe?: string;
  capacity?: string;
}

/** 새 테이블 열기 검증. 서버 제약: title 2~60, cafe_name 2~80, capacity 2~6.
 *
 * 장소 코드는 대문자·앞뒤 공백을 소문자로 정규화한 뒤 검사한다(서버도 to_lower 로 정규화한다).
 */
export function validateTableForm(input: TableFormInput): TableFormErrors {
  const errors: TableFormErrors = {};
  const trimmedTitle = input.title.trim();
  const trimmedCafe = input.cafeName.trim();
  const trimmedLocation = input.locationCode.trim().toLowerCase();

  if (trimmedTitle.length < 2 || trimmedTitle.length > 60) {
    errors.title = '제목은 2~60자로 입력해 주세요.';
  }
  if (!LOCATION_PATTERN.test(trimmedLocation)) {
    errors.location = '장소 코드는 영소문자·숫자·-·_ 2~24자입니다. (예: gangnam)';
  }
  if (trimmedCafe.length < 2 || trimmedCafe.length > 80) {
    errors.cafe = '카페 이름은 2~80자로 입력해 주세요.';
  }
  if (
    !Number.isInteger(input.capacity) ||
    input.capacity < MIN_TABLE_CAPACITY ||
    input.capacity > MAX_TABLE_CAPACITY
  ) {
    errors.capacity = `정원은 ${MIN_TABLE_CAPACITY}~${MAX_TABLE_CAPACITY}명입니다.`;
  }

  return errors;
}
