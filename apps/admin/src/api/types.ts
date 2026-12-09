export type Status = 'pending' | 'instructor_approved' | 'approved' | 'rejected';
export type EntryType = 'group' | 'personal' | 'manual';
export type ActivityType = 'plogging' | 'zero_recipe';

export type Me = {
  id: string; name: string; email: string; template: string; permissions: string[];
  group_scope: 'all' | 'selected'; groups: { id: string; name: string }[];
};

export type ActivityRow = {
  id: string; type: ActivityType; entry_type: EntryType; date: string; started_at: string; ended_at: string;
  group_id: string | null; group_name: string | null; subgroup_name: string | null; nickname: string | null;
  male: number | null; female: number | null; distance_m: number | null; items: number; weight_kg: number;
  weight_kg_original: number | null; item_name: string | null; points: number; photo_count: number;
  first_photo_path: string | null; flags: string[]; status: Status; edited: boolean; reject_reason: string | null;
};

export type ActivityDetail = {
  id: string; type: ActivityType; entry_type: EntryType; status: Status; date: string; started_at: string; ended_at: string;
  flags: string[]; edited: boolean; group: { id: string; name: string } | null; subgroup: { id: string; name: string } | null;
  nickname: string | null; male: number | null; female: number | null; distance_m: number | null;
  route: [number, number, number, number][] | null;
  weight_kg_original: number | null; weight_kg_final: number | null;
  counts: { category_id: string; name: string; original: number | null; final: number | null }[];
  zero_recipe_item: { id: string; name: string } | null; zero_recipe_item_final: { id: string; name: string } | null;
  note: string | null; photos: { path: string; taken_at: string }[];
  instructor_reviewed: { name: string; at: string } | null; final_reviewed: { name: string; at: string } | null;
  reject_reason: string | null;
};

export type Subgroup = { id: string; name: string; sort_order: number; is_hidden: boolean };
export type Group = {
  id: string; name: string; aliases: string[]; group_type: string; status: 'active' | 'closed'; memo: string | null;
  activity_count: number; member_count: number; subgroups: Subgroup[];
};

export type Schedule = {
  id: string; date: string; start_time: string; end_time: string; group_id: string; group_name: string;
  subgroup_id: string | null; subgroup_name: string | null; place: string | null; memo: string | null;
  instructor_id: string | null; instructor_name: string | null;
  record_count: number; pending_count: number; center_count: number;
};

export type Account = { id: string; name: string; email: string; template: string; is_active: boolean };

export type AdminConfig = {
  categories: { id: string; code: string; name: string; sort_order: number; is_wide: boolean; is_active: boolean; carbon_kg_per_item: number; used: boolean }[];
  zero_items: { id: string; code: string; name: string; sort_order: number; is_active: boolean; guide_text: string; daily_limit: number | null; points: number; carbon_kg: number; used: boolean }[];
  photo_guides: PhotoGuide[];
  missions: { month: string; item_id: string; item_name: string; title: string; bonus_points: number }[];
  settings: Record<string, unknown>;
};

export type PloggingStats = {
  summary: { activity_count: number; people_male: number; people_female: number; unique_members: number; member_visits: number;
             items: number; weight_kg: number; carbon_kg: number; distance_m: number };
  by_category: { category_id: string; name: string; items: number }[];
  by_group: { group_id: string; name: string; activity_count: number; people: number; unique_members: number; items: number; weight_kg: number;
              subgroups: { id: string; name: string; activity_count: number; people: number; items: number; weight_kg: number }[] }[];
};
export type ZeroStats = {
  items: { item_id: string; name: string; count: number; points: number; carbon_kg: number }[];
  count: number; points: number; carbon_kg: number; unique_members: number; mission_count: number;
};
export type MonthRow = { month: number; activity_count: number; weight_kg: number; items: number; points: number;
  last_year_activity_count: number; last_year_weight_kg: number };

export type Ranking = {
  totals: { items?: number; weight_kg?: number; carbon_kg: number; practice_count?: number };
  rows: { rank: number; id: string; label: string; weight_kg?: number; items?: number; activity_count?: number; points?: number; practice_count?: number }[];
};

export type PhotoGuide = {
  code: string; name: string; description: string; camera_text: string; box_text: string | null;
  is_active: boolean; sort_order: number; current: boolean; used: boolean;
};
