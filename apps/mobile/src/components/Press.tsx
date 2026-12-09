// 누름 반응: iOS는 0.96으로 살짝 작아지고(중간에 놓으면 그대로 되돌아옴), Android는 물결.
import { useRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  ripple?: string;
  /** 움직이면 방해되는 곳에서 끄기 */
  still?: boolean;
};

export function Press({ style, children, ripple = 'rgba(0,0,0,0.08)', still, onPressIn, onPressOut, disabled, ...rest }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.timing(scale, { toValue: v, duration: 100, useNativeDriver: true }).start();
  const ios = Platform.OS === 'ios' && !still;
  return (
    <Animated.View style={[{ transform: [{ scale }] }, styleOuter(style)]}>
      <Pressable
        {...rest}
        disabled={disabled}
        android_ripple={disabled ? undefined : { color: ripple, borderless: false, foreground: true }}
        onPressIn={(e) => { if (ios) to(0.96); onPressIn?.(e); }}
        onPressOut={(e) => { if (ios) to(1); onPressOut?.(e); }}
        style={[{ overflow: 'hidden' }, styleInner(style)]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

// 바깥(크기·여백·그림자)과 안쪽(배경·모양·정렬)을 나눠, 물결이 모서리 밖으로 새지 않게 한다
const OUTER = new Set(['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'width', 'minWidth', 'maxWidth', 'margin', 'marginTop', 'marginBottom',
  'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'shadowColor', 'shadowOffset', 'shadowOpacity', 'shadowRadius', 'elevation', 'borderRadius']);
function flat(style: StyleProp<ViewStyle>): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat));
  return typeof style === 'object' ? { ...(style as object) } : {};
}
function styleOuter(style: StyleProp<ViewStyle>) {
  const f = flat(style); const o: Record<string, unknown> = {};
  for (const k of Object.keys(f)) if (OUTER.has(k)) o[k] = f[k];
  return o as ViewStyle;
}
function styleInner(style: StyleProp<ViewStyle>) {
  const f = flat(style); const o: Record<string, unknown> = {};
  for (const k of Object.keys(f)) if (!OUTER.has(k) || k === 'borderRadius') o[k] = f[k];
  if (f.flex !== undefined || f.flexGrow !== undefined) o.flexGrow = 1;
  return o as ViewStyle;
}
