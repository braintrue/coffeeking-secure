/** 화면 표시용 포매터. Intl(ICU) 의존 없이 동작하도록 직접 구현한다. */

/** 4500 → "4,500원" */
export function formatWon(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString();
  return `${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원`;
}

/**
 * 서버는 UTC(ISO-8601)로 저장·응답한다(README: "모든 시각 UTC").
 * Date 가 로컬 시간대로 변환하므로 기기 시간대(KST)로 그대로 표시하면 된다.
 */
export function formatMeetingTime(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${month}월 ${day}일 ${hours}:${minutes}`;
}
