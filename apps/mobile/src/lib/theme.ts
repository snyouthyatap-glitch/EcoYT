// 색·간격·그림자 토큰. 화면에서는 숫자 대신 이 값만 쓴다.
import { Platform } from 'react-native';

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
  dangerBg: '#F6E1DF',
  disabledBg: '#E4E9E5',
  disabledFg: '#98A39C',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 20 } as const;
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const space = (n: number) => n * 4;

// 면의 깊이: iOS는 그림자, Android는 elevation (둘 다 넣어야 양쪽에서 보인다)
export const shadow = {
  card: Platform.select({
    ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6 },
    android: { elevation: 2 },
    default: {},
  }),
  raised: Platform.select({
    ios: { shadowColor: '#0E3B24', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.22, shadowRadius: 12 },
    android: { elevation: 5 },
    default: {},
  }),
};
