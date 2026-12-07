import {
  EMAIL_PATTERN,
  LOCATION_PATTERN,
  validateAuth,
  validateTableForm,
} from '../validation';

describe('validateAuth', () => {
  it('빈 입력은 필드별로 안내한다', () => {
    const errors = validateAuth('signup', '', '', '');
    expect(errors).toEqual({
      email: '이메일을 입력해 주세요.',
      password: '비밀번호를 입력해 주세요.',
      nickname: '닉네임을 입력해 주세요.',
    });
  });

  it('로그인 모드에서는 닉네임을 검사하지 않는다', () => {
    const errors = validateAuth('login', 'a@b.co', 'password123', '');
    expect(errors).toEqual({});
  });

  it('이메일 형식과 비밀번호 길이를 서버 규칙과 같게 본다', () => {
    expect(validateAuth('login', 'not-an-email', 'short').email).toBe(
      '이메일 형식이 올바르지 않습니다.',
    );
    expect(validateAuth('login', 'a@b.co', '1234567').password).toBe(
      '비밀번호는 8자 이상이어야 합니다.',
    );
    expect(validateAuth('login', 'a@b.co', 'x'.repeat(129)).password).toBe(
      '비밀번호는 128자 이하여야 합니다.',
    );
  });

  it('닉네임은 2~20자', () => {
    expect(validateAuth('signup', 'a@b.co', 'password123', '가').nickname).toBe(
      '닉네임은 2~20자 사이여야 합니다.',
    );
    expect(validateAuth('signup', 'a@b.co', 'password123', '가'.repeat(21)).nickname).toBe(
      '닉네임은 2~20자 사이여야 합니다.',
    );
    expect(validateAuth('signup', 'a@b.co', 'password123', '창섭')).toEqual({});
  });

  it('앞뒤 공백은 무시한다', () => {
    expect(validateAuth('login', '  a@b.co  ', 'password123', '')).toEqual({});
  });
});

describe('정규식', () => {
  it('이메일 패턴은 서버(_EMAIL_PATTERN)와 같은 형태를 허용한다', () => {
    expect(EMAIL_PATTERN.test('mob.test+1@example.co.kr')).toBe(true);
    expect(EMAIL_PATTERN.test('a@b')).toBe(false);
  });

  it('장소 코드는 영소문자·숫자·-·_ 2~24자', () => {
    expect(LOCATION_PATTERN.test('gangnam')).toBe(true);
    expect(LOCATION_PATTERN.test('songpa_2')).toBe(true);
    expect(LOCATION_PATTERN.test('Gangnam')).toBe(false);
    expect(LOCATION_PATTERN.test('강남')).toBe(false);
    expect(LOCATION_PATTERN.test('a')).toBe(false);
  });
});

describe('validateTableForm', () => {
  const valid = {
    title: '성수 로스터리 커피',
    cafeName: '어니언 성수',
    locationCode: 'seongsu',
    capacity: 4,
  };

  it('정상 입력은 통과한다', () => {
    expect(validateTableForm(valid)).toEqual({});
  });

  it('제목 2~60자, 카페명 2~80자를 서버와 같게 본다', () => {
    expect(validateTableForm({ ...valid, title: 'x' }).title).toBe('제목은 2~60자로 입력해 주세요.');
    expect(validateTableForm({ ...valid, title: 'x'.repeat(61) }).title).toBe(
      '제목은 2~60자로 입력해 주세요.',
    );
    expect(validateTableForm({ ...valid, cafeName: 'y' }).cafe).toBe(
      '카페 이름은 2~80자로 입력해 주세요.',
    );
  });

  it('정원은 2~6명만 허용한다', () => {
    for (const capacity of [1, 7, 0, -1, 3.5]) {
      expect(validateTableForm({ ...valid, capacity }).capacity).toBe('정원은 2~6명입니다.');
    }
    for (const capacity of [2, 3, 6]) {
      expect(validateTableForm({ ...valid, capacity }).capacity).toBeUndefined();
    }
  });

  it('장소 코드는 소문자로 정규화되지만, 공백 같은 패턴 위반은 거절한다', () => {
    // 서버도 LocationCode 를 to_lower 로 정규화하므로 대문자 입력은 통과시키고 소문자로 보낸다.
    expect(validateTableForm({ ...valid, locationCode: 'Seongsu' }).location).toBeUndefined();
    expect(validateTableForm({ ...valid, locationCode: 'seong su' }).location).toContain(
      '장소 코드는',
    );
  });
});
