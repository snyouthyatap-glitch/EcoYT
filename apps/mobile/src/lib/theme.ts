// 색·간격은 강사 화면 시안과 같게 맞춘다.
export const color = {
  green: '#1F6B45',
  greenDark: '#164E33',
  greenSoft: '#E5F0E8',
  greenMid: '#9CCFAE',
  bg: '#F4F6F1',
  card: '#FFFFFF',
  line: '#DDE3DB',
  lineSoft: '#EEF1EC',
  text: '#1B2620',
  sub: '#5B655F',
  warnBg: '#FDEBD9',
  warnFg: '#8A410C',
  infoBg: '#E8EEF8',
  infoFg: '#24427A',
  danger: '#B3261E',
} as const;

export const radius = { sm: 8, md: 12, lg: 16 } as const;
export const space = (n: number) => n * 4;
