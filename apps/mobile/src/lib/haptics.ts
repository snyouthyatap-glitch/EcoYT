// 촉감 반응은 뜻 있는 순간에만: 주요 버튼(가볍게), 값 바꾸기(선택), 결과(성공·실패)
import * as Haptics from 'expo-haptics';

export const tap = () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const select = () => { void Haptics.selectionAsync().catch(() => {}); };
export const success = () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
export const failure = () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); };
