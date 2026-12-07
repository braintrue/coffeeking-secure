/** 화면 전체에서 쓰는 색·간격·타이포 토큰. */

export const colors = {
  background: '#FAF7F2',
  surface: '#FFFFFF',
  surfaceMuted: '#F2EBE2',

  primary: '#6F4E37',
  primaryPressed: '#4E3527',
  primarySoft: '#EFE3D6',

  accent: '#C8A27A',

  text: '#2B2118',
  textMuted: '#8A7C6E',
  textOnPrimary: '#FFFDF9',

  border: '#E8DFD4',
  success: '#2E7D5B',
  successSoft: '#E3F2EA',
  danger: '#B3402F',
  dangerSoft: '#FBE9E6',
  warning: '#9A6B1F',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const typography = {
  title: 26,
  heading: 18,
  body: 15,
  caption: 12,
} as const;

/** location_code → 화면에 보여 줄 한글 이름. 서버 코드는 영소문자 패턴만 허용한다. */
export const LOCATION_LABELS: Record<string, string> = {
  gangnam: '강남',
  seongsu: '성수',
  hongdae: '홍대',
  jamsil: '잠실',
  pangyo: '판교',
};

/** 필터 칩과 새 테이블 모달에서 함께 쓰는 프리셋 코드. */
export const LOCATION_CODES: string[] = ['gangnam', 'seongsu', 'hongdae', 'jamsil', 'pangyo'];

export function locationLabel(code: string): string {
  return LOCATION_LABELS[code] ?? code;
}
