// 서버 없이 앱을 돌려볼 때 쓰는 설정 (EXPO_PUBLIC_API_URL이 비어 있을 때).
// 값은 supabase/migrations의 초기값, 그룹은 시연용 예시 데이터와 같다.
import type { AppConfig } from '../types';

const sub = (g: string, names: string[]) => names.map((name, i) => ({ id: `${g}-s${i + 1}`, name }));

export const mockConfig: AppConfig = {
  config_version: 'mock-1',
  groups: [
    { id: 'g-yatap', name: '야탑초등학교', aliases: ['야탑초'], type: 'school', subgroups: sub('g-yatap', ['4학년 1반', '4학년 2반', '4학년 3반', '4학년 4반']) },
    { id: 'g-haneul', name: '하늘중학교', aliases: ['하늘중'], type: 'school', subgroups: sub('g-haneul', ['1학년 1반', '1학년 2반', '1학년 3반']) },
    { id: 'g-club', name: '야탑유스센터 동아리', aliases: ['유스센터 동아리'], type: 'club', subgroups: sub('g-club', ['초록발자국', '지구지킴이']) },
    { id: 'g-family', name: '탄천가족봉사단', aliases: ['가족봉사단'], type: 'family', subgroups: sub('g-family', ['1팀', '2팀']) },
    { id: 'g-saessak', name: '새싹지역아동센터', aliases: ['새싹센터'], type: 'institution', subgroups: [] },
  ],
  categories: [
    { id: 'c-cigarette', code: 'cigarette', name: '꽁초', sort_order: 1, is_wide: false },
    { id: 'c-can', code: 'can', name: '캔', sort_order: 2, is_wide: false },
    { id: 'c-plastic', code: 'plastic', name: '플라스틱', sort_order: 3, is_wide: false },
    { id: 'c-vinyl', code: 'vinyl', name: '비닐', sort_order: 4, is_wide: false },
    { id: 'c-general', code: 'general', name: '일반쓰레기', sort_order: 5, is_wide: true },
  ],
  zero_recipe: {
    items: [
      { id: 'z-tumbler', code: 'tumbler', name: '텀블러 사용', points: 10, guide_text: '텀블러에 음료를 담은 모습을 찍어 주세요', example_photo_url: null, daily_limit: null },
      { id: 'z-transit', code: 'transit', name: '대중교통 이용', points: 15, guide_text: '버스나 지하철에 탄 발을 찍어 주세요', example_photo_url: null, daily_limit: null },
    ],
    mission: { month: '2026-12', item_id: 'z-transit', title: '12월은 대중교통 타기!', bonus_points: 5 },
  },
  rules: { photo_required_on_end: true, photo_guide_mode: 'bag',
    photo_guide: { code: 'bag', name: '봉투 사진', camera_text: '주운 쓰레기 봉투를 찍어 주세요', box_text: null },
    photo_guides: [
      { code: 'bag', name: '봉투 사진', camera_text: '주운 쓰레기 봉투를 찍어 주세요', box_text: null },
      { code: 'scale', name: '저울 사진', camera_text: '봉투를 저울에 올리고, 저울 숫자가 보이게 찍어 주세요', box_text: '저울 숫자를 이 칸에' },
    ],
    max_per_gender: 30, max_hours: 6, weight_max_kg: 99.99 },
  carbon: {
    per_item: { 'c-cigarette': 0, 'c-can': 0.13, 'c-plastic': 0.018, 'c-vinyl': 0.0055, 'c-general': 0 },
    walk_per_km: 0,
    zero_recipe: { 'z-tumbler': 0.011, 'z-transit': 0.5 },
  },
  comparison: [
    { unit_kg: 0.08, text: '페트병 {n}개 만들 때 나오는 탄소만큼' },
    { unit_kg: 6.6, text: '소나무 {n}그루가 1년 동안 흡수하는 만큼' },
  ],
  consent: {
    version: '2026-12',
    group_version: '2026-12-group',
    text: '지구롭게는 활동 기록(그룹, 인원수, 걸은 경로, 사진, 쓰레기 개수·무게)을 모아 환경 활동 성과를 계산해요. 기록은 야탑유스센터가 보관하고, 사진에는 얼굴이 나오지 않게 찍어 주세요.',
  },
};
