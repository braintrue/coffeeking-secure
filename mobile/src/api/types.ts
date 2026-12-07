/**
 * 백엔드(app/schemas.py)의 Pydantic 스키마와 1:1로 맞춘 타입 정의.
 *
 * 필드명을 임의로 바꾸지 말 것. 서버는 snake_case 를 그대로 주고받는다.
 * (예: location_code, cafe_name, participant_count, final_price_per_person)
 */

/** 서버의 TableStatus = Literal["open", "matched", "closed"] */
export type TableStatus = 'open' | 'matched' | 'closed';

/** 정원 범위: 서버 config.MIN_TABLE_CAPACITY ~ MAX_TABLE_CAPACITY */
export const MIN_TABLE_CAPACITY = 2;
export const MAX_TABLE_CAPACITY = 6;

/** /auth/signup, /auth/login, /auth/me 응답의 user */
export interface User {
  id: number;
  email: string;
  nickname: string;
  /** ISO-8601 UTC 문자열 */
  created_at: string;
}

/** POST /auth/login 응답 */
export interface AuthToken {
  access_token: string;
  token_type: 'bearer';
  /** 토큰 수명(초). 기본 3600 */
  expires_in: number;
  user: User;
}

/** POST /auth/signup 요청 본문 */
export interface SignupPayload {
  email: string;
  password: string;
  nickname: string;
}

/** POST /auth/login 요청 본문 */
export interface LoginPayload {
  email: string;
  password: string;
}

/** GET /tables/{id} 의 participants 항목 */
export interface Participant {
  user_id: number;
  nickname: string;
  joined_at: string;
}

/** GET /tables, POST /tables, POST /tables/{id}/join 응답의 테이블 */
export interface CoffeeTable {
  id: number;
  title: string;
  cafe_name: string;
  location_code: string;
  capacity: number;
  participant_count: number;
  status: TableStatus;
  /** 정가(1인). 기본 5000원 */
  price_per_person: number;
  /** 3인 이상일 때 1인당 할인액. 기본 500원 */
  discount_per_person: number;
  /** 서버 computed_field: price_per_person - discount_per_person */
  final_price_per_person: number;
  meeting_at: string | null;
  /** 테이블을 연 사람. 삭제 권한 판단에 쓴다. */
  host_id: number;
  created_at: string;
}

/** GET /tables/{id} — TableOut + participants */
export interface TableDetail extends CoffeeTable {
  participants: Participant[];
}

/** POST /tables 요청 본문 */
export interface CreateTablePayload {
  title: string;
  cafe_name: string;
  /** 서버 패턴: ^[a-z0-9_\-]{2,24}$ */
  location_code: string;
  /** 2 ~ 6 */
  capacity: number;
  /** 선택. ISO-8601(UTC) */
  meeting_at?: string | null;
}
