// 카메라 촬영 (앨범 선택 없음). 찍은 뒤 긴 변 1280px로 줄이고 다시 저장해 위치정보(EXIF)를 지운다.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '../lib/theme';
import { Button } from './ui';

export type Shot = { uri: string; taken_at: string; width: number; height: number };

export function CameraCapture({ hint, onShot, onCancel }: { hint: string; onShot: (s: Shot) => void; onCancel?: () => void }) {
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();

  if (!perm) return <View style={st.fill} />;
  if (!perm.granted) {
    return (
      <View style={[st.fill, st.center]}>
        <Text style={st.msg}>사진을 찍으려면 카메라 권한이 필요해요</Text>
        <Button title="카메라 허용하기" onPress={requestPerm} />
        {onCancel ? <Button title="돌아가기" kind="secondary" onPress={onCancel} /> : null}
      </View>
    );
  }

  const shoot = async () => {
    if (!cam.current || busy) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.8, exif: false });
      const longSide = Math.max(pic.width, pic.height);
      const ctx = ImageManipulator.manipulate(pic.uri);
      if (longSide > 1280) {
        ctx.resize(pic.width >= pic.height ? { width: 1280, height: null } : { width: null, height: 1280 });
      }
      const img = await ctx.renderAsync();
      const saved = await img.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
      onShot({ uri: saved.uri, taken_at: new Date().toISOString(), width: saved.width, height: saved.height });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={st.fill}>
      <CameraView ref={cam} style={st.fill} facing="back" />
      <View style={st.hint}><Text style={st.hintText}>{hint}</Text></View>
      <View style={[st.bar, { bottom: insets.bottom + 32 }]}>
        {onCancel ? <Pressable onPress={onCancel} style={st.side}><Text style={st.sideText}>취소</Text></Pressable> : <View style={st.side} />}
        <Pressable accessibilityLabel="사진 찍기" onPress={shoot} style={st.shutter}>
          {busy ? <ActivityIndicator color={color.green} /> : <View style={st.shutterIn} />}
        </Pressable>
        <View style={st.side} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: color.bg },
  msg: { fontSize: 16, color: color.text, textAlign: 'center' },
  hint: { position: 'absolute', top: 16, left: 16, right: 16, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, padding: 12 },
  hintText: { color: '#fff', fontSize: 16, textAlign: 'center', lineHeight: 22 },
  bar: { position: 'absolute', bottom: 32, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  side: { width: 72, alignItems: 'center' },
  sideText: { color: '#fff', fontSize: 17 },
  shutter: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: color.green },
});
