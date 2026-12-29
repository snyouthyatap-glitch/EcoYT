// 서버 설정 (docs/04_API명세서.md §2.1 GET /v1/config)

export type Subgroup = { id: string; name: string };
export type Group = { id: string; name: string; aliases: string[]; type: string; subgroups: Subgroup[] };
export type Category = { id: string; code: string; name: string; sort_order: number; is_wide: boolean };
export type ZeroItem = {
  id: string; code: string; name: string; points: number;
  guide_text: string; example_photo_url: string | null; daily_limit: number | null;
};
export type Mission = { month: string; item_id: string; title: string; bonus_points: number };
/** 사진 안내 방식 코드. 관리자가 추가할 수 있어서 정해진 값이 아니다 (기본: bag, scale) */
export type PhotoGuideMode = string;
export type PhotoGuide = { code: string; name: string; camera_text: string; box_text: string | null };

export type AppConfig = {
  config_version: string;
  app: { min_version: { android?: string | null; ios?: string | null }; force_update: boolean; store_url?: { android: string | null; ios: string | null } };
  groups: Group[];
  categories: Category[];
  zero_recipe: { items: ZeroItem[]; mission: Mission | null };
  rules: {
    photo_required_on_end: boolean;
    photo_guide_mode: PhotoGuideMode;
    /** 지금 쓰는 방식의 안내 문구. 예전 서버는 보내지 않는다 */
    photo_guide?: PhotoGuide | null;
    photo_guides?: PhotoGuide[];
    max_per_gender: number;
    max_hours: number;
    weight_max_kg: number;
  };
  carbon: { per_item: Record<string, number>; walk_per_km: number; zero_recipe: Record<string, number> };
  comparison: { unit_kg: number; text: string }[];
  consent: { version: string; group_version: string; text: string };
};

export type Member = {
  member_id: string;
  nickname: string;
  gender: 'male' | 'female';
  birth_year: number;
  name: string | null;
  phone: string | null;
  phone_owner: 'self' | 'guardian' | null;
  birth_date: string | null;
  must_change_password: boolean;
  group: { id: string; name: string } | null;
  guardian_required: boolean;
};

// 위치 점: [위도, 경도, 시각(초), 정확도(m)]
export type RoutePoint = [number, number, number, number];
