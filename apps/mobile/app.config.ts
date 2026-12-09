import type { ExpoConfig } from 'expo/config';

// 네이버 지도 키는 코드에 쓰지 않고 빌드 설정값으로 받는다 (docs/05_시연계획.md).
// 시연: 임시 계정 키 / 출시 전: 재단 키로 바꾸고 다시 빌드.
const naverClientId = process.env.NAVER_MAP_CLIENT_ID ?? '';

const config: ExpoConfig = {
  name: '지구롭게',
  slug: 'jigurobge',
  owner: 'reolarum',
  scheme: 'jigurobge',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  android: {
    package: 'kr.or.snyouth.jigurobge',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#1F6B45' },
    permissions: [
      'ACCESS_FINE_LOCATION',
      'ACCESS_COARSE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'CAMERA',
    ],
  },
  ios: {
    bundleIdentifier: 'kr.or.snyouth.jigurobge',
    supportsTablet: false,
    infoPlist: {
      UIBackgroundModes: ['location'],
    },
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    'expo-sharing',
    'expo-status-bar',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: '#1F6B45' }],
    [
      'expo-location',
      {
        locationWhenInUsePermission: '플로깅 경로와 거리를 기록하려고 위치를 사용해요.',
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    ['expo-camera', { cameraPermission: '인증 사진을 찍으려고 카메라를 사용해요.', recordAudioAndroid: false }],
    ['expo-media-library', { savePhotosPermission: '인증 카드를 사진첩에 저장해요.', isAccessMediaLocationEnabled: false }],
    ['@mj-studio/react-native-naver-map', { client_id: naverClientId }],
    ['expo-build-properties', {
      android: {
        minSdkVersion: 28,
        // 네이버 지도 SDK는 네이버 자체 저장소에서 받는다
        extraMavenRepos: ['https://repository.map.naver.com/archive/maven'],
      },
    }],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    hasNaverMap: naverClientId !== '',
    eas: { projectId: '6a772688-7280-4aa8-893b-6d3e28af0378' },
  },
};

export default config;
