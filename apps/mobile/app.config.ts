import type { ExpoConfig } from 'expo/config';

// 네이버 지도 키는 코드에 쓰지 않고 빌드 설정값으로 받는다 (docs/07_스토어제출.md).
// 키가 없으면 기록 화면 지도를 오픈스트리트맵으로 그린다.
const naverClientId = process.env.NAVER_MAP_CLIENT_ID ?? '';

const config: ExpoConfig = {
  name: '지구롭게',
  slug: 'jigurobge',
  owner: 'reolarum',
  scheme: 'jigurobge',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  android: {
    package: 'kr.or.snyouth.jigurobge',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#1F6B45' },
    // '항상 허용' 위치는 쓰지 않는다: 기록 중에만 알림을 띄운 채(포그라운드 서비스) 모은다
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION', 'POST_NOTIFICATIONS', 'CAMERA'],
    // 부품이 몰래 넣는 권한을 막는다. 사진첩은 저장만 하고 읽지 않는다 (구글 플레이 사진 정책)
    blockedPermissions: [
      'android.permission.ACCESS_BACKGROUND_LOCATION', 'android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED', 'android.permission.ACCESS_MEDIA_LOCATION',
      'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.RECEIVE_BOOT_COMPLETED',
    ],
    allowBackup: false, // 개인정보가 구글 드라이브 백업으로 나가지 않게
  },
  ios: {
    bundleIdentifier: 'kr.or.snyouth.jigurobge',
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    infoPlist: { UIBackgroundModes: ['location'], CFBundleDevelopmentRegion: 'ko', LSApplicationQueriesSchemes: ['itms-apps'] },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: ['Name', 'PhoneNumber', 'PreciseLocation', 'PhotosorVideos', 'UserID', 'OtherUserContent', 'OtherDataTypes'].map((t) => ({
        NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${t}`,
        NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
      ],
    },
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-sharing',
    'expo-status-bar',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: '#1F6B45' }],
    ['expo-location', {
      locationWhenInUsePermission: '플로깅하는 동안 걸은 경로와 거리를 기록하려고 위치를 써요. 시작을 누르면 모으고, 끝내기를 누르면 멈춰요.',
      // '항상 허용'은 요청하지 않지만, 부품 코드에 들어 있어 설명이 없으면 애플이 업로드를 거절한다
      locationAlwaysAndWhenInUsePermission: '플로깅하는 동안 걸은 경로와 거리를 기록하려고 위치를 써요. 시작을 누르면 모으고, 끝내기를 누르면 멈춰요.',
      locationAlwaysPermission: false,
      locationFullAccuracyPermission: '걸은 경로를 지도에 그리려면 정확한 위치가 필요해요.',
      motionUsagePermission: false,
      isIosBackgroundLocationEnabled: true,
      isAndroidBackgroundLocationEnabled: false,
      isAndroidForegroundServiceEnabled: true,
    }],
    ['expo-camera', { cameraPermission: '주운 쓰레기와 제로 레시피 실천을 인증하는 사진을 찍으려고 카메라를 써요.', microphonePermission: false, recordAudioAndroid: false, barcodeScannerEnabled: false }],
    ['expo-media-library', { savePhotosPermission: '활동을 마치고 만든 인증 카드를 사진첩에 저장하려고 써요.', photosPermission: '활동을 마치고 만든 인증 카드를 사진첩에 저장하려고 써요.', isAccessMediaLocationEnabled: false, granularPermissions: [] }],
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
    apiUrl: process.env.APP_API_URL ?? '', // 비우면 운영 서버 (src/lib/api/client.ts)
    hasNaverMap: naverClientId !== '',
    eas: { projectId: '6a772688-7280-4aa8-893b-6d3e28af0378' },
  },
};

export default config;
