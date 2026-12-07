import { formatMeetingTime, formatWon } from '../format';

describe('formatWon', () => {
  it('천 단위 구분자를 넣는다', () => {
    expect(formatWon(5000)).toBe('5,000원');
    expect(formatWon(4500)).toBe('4,500원');
    expect(formatWon(500)).toBe('500원');
    expect(formatWon(0)).toBe('0원');
    expect(formatWon(1234567)).toBe('1,234,567원');
  });
});

describe('formatMeetingTime', () => {
  it('null/잘못된 값은 null', () => {
    expect(formatMeetingTime(null)).toBeNull();
    expect(formatMeetingTime('not-a-date')).toBeNull();
  });

  it('UTC 문자열을 기기 시간대로 변환해 보여 준다', () => {
    const iso = '2026-12-08T10:00:00Z';
    const expected = new Date(iso);
    const text = formatMeetingTime(iso);
    expect(text).toBe(
      `${expected.getMonth() + 1}월 ${expected.getDate()}일 ${expected
        .getHours()
        .toString()
        .padStart(2, '0')}:${expected.getMinutes().toString().padStart(2, '0')}`,
    );
  });
});
