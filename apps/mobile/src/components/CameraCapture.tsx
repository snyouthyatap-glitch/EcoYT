// 카메라 촬영 (앨범 선택 없음). 찍은 뒤 긴 변 1280px로 줄이고 다시 저장해 위치정보(EXIF)를 지운다.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File } from 'expo-file-system';
import { keepPhoto } from '../lib/photos';
import { color } from '../lib/theme';
import { toast } from './Toast';
import { Button } from './ui';

export type Shot = { id: string; taken_at: string };
const MAX_BYTES = 1000 * 1000; // 서버는 1MB까지 받는다

export function CameraCapture({ hint, box, onShot, onCancel }: { hint: string; box?: string | null; onShot: (s: Shot) => void; onCancel?: () => void }) {
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();

  // 설명 화면 없이 바로 권한을 묻는다 (앱스토어 심사 기준)
  const ask = !!perm && !perm.granted && perm.canAskAgain && perm.status === 'undetermined';
  useEffect(() => { if (ask) void requestPerm(); }, [ask, requestPerm]);

  if (!perm || ask) return <View style={st.fill} />;
  if (!perm.granted) {
    return (
      <View style={[st.fill, st.center]}>
        <Text style={st.msg}>카메라를 쓸 수 없어요. 폰 설정에서 지구롭게의 카메라를 켜 주세요.</Text>
        <Button title="설정 열기" onPress={() => void Linking.openSettings()} />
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
      let uri = '';
      for (const q of [0.75, 0.6, 0.45, 0.3]) {
        uri = (await img.saveAsync({ compress: q, format: SaveFormat.JPEG })).uri;
        if (new File(uri).size <= MAX_BYTES) break;
      }
      onShot({ id: await keepPhoto(uri), taken_at: new Date().toISOString() });
    } catch {
      toast('사진을 저장하지 못했어요. 다시 찍어 주세요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={st.fill}>
      <CameraView ref={cam} style={st.fill} facing="back" />
      <View style={[st.hint, { top: insets.top + 16 }]}><Text style={st.hintText}>{hint}</Text></View>
      {box ? <View pointerEvents="none" style={st.box}><Text style={st.boxText}>{box}</Text></View> : null}
      <View style={[st.bar, { bottom: insets.bottom + 32 }]}>
        {onCancel ? <Pressable accessibilityRole="button" hitSlop={12} onPress={onCancel} style={st.side}><Text style={st.sideText}>취소</Text></Pressable> : <View style={st.side} />}
        <Pressable accessibilityRole="button" accessibilityLabel="사진 찍기" onPress={shoot} style={st.shutter}>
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
  box: { position: 'absolute', top: '38%', left: '20%', right: '20%', height: 90, borderWidth: 3, borderColor: '#fff', borderRadius: 12, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  boxText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  shutterIn: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: color.green },
});
