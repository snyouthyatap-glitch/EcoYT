// 서버 설정 (docs/04_API명세서.md §2.1 GET /v1/config)

export type Subgroup = { id: string; name: string };
export type Group = { id: string; name: string; aliases: string[]; type: string; subgroups: Subgroup[] };
export type Category = { id: string; code: string; name: string; sort_order: number; is_wide: boolean };
export type ZeroItem = {
  id: string; code: string; name: string; points: number;
  guide_text: string; example_photo_url: string | null; daily_limit: number | null;
};
export type Mission = { month: string; item_id: string; title: string; bonus_points: number };
export type PhotoGuideMode = 'bag' | 'scale';

export type AppConfig = {
  config_version: string;
  groups: Group[];
  categories: Category[];
  zero_recipe: { items: ZeroItem[]; mission: Mission | null };
  rules: {
    photo_required_on_end: boolean;
    photo_guide_mode: PhotoGuideMode;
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
  group: { id: string; name: string } | null;
  guardian_required: boolean;
};

// 위치 점: [위도, 경도, 시각(초), 정확도(m)]
export type RoutePoint = [number, number, number, number];
