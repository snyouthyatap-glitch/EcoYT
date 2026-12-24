// 관리자 함수 (docs/04_API명세서.md §3). 화면은 이 함수들만 부른다.
import { rpc } from './client';
import type { Account as AccountT, ActivityDetail, ActivityRow, AdminConfig, Group, Me, MonthRow, PloggingStats, Schedule, ZeroStats } from './types';

type Done = { done: number; skipped?: number };

export const me = () => rpc<Me>('admin_me');

export type ActivityFilter = {
  activity_type?: string; entry_types?: string[]; status?: string[]; from?: string; to?: string;
  group_ids?: string[]; subgroup_ids?: string[]; flagged_only?: boolean; page?: number; page_size?: number;
};
export const listActivities = (f: ActivityFilter) => rpc<{ total: number; rows: ActivityRow[] }>('admin_list_activities', f);
export const getActivity = (id: string) => rpc<ActivityDetail>('admin_get_activity', { activity_id: id });
export const instructorApprove = (ids: string[]) => rpc<Done>('admin_instructor_approve', { activity_ids: ids });
export const instructorCancel = (id: string) => rpc<Done>('admin_instructor_cancel', { activity_id: id });
export const finalApprove = (ids: string[]) => rpc<Done>('admin_final_approve', { activity_ids: ids });
export const reject = (ids: string[], reason: string) => rpc<Done>('admin_reject', { activity_ids: ids, reason });
export const revert = (id: string, reason: string) => rpc<Done>('admin_revert', { activity_id: id, reason });
export const editActivity = (a: { activity_id: string; counts?: { category_id: string; final_count: number }[];
  weight_kg?: number; zero_recipe_item_id?: string; and_approve?: boolean }) => rpc<Done>('admin_edit_activity', a);

export type StatsFilter = { from?: string; to?: string; group_ids?: string[]; subgroup_ids?: string[] };
export const statsPlogging = (f: StatsFilter) => rpc<PloggingStats>('admin_stats_plogging', f);
export const statsZero = (f: StatsFilter) => rpc<ZeroStats>('admin_stats_zero', f);
export const statsMonthly = (f: StatsFilter & { kind: string; year: number }) => rpc<MonthRow[]>('admin_stats_monthly', f);

export type GroupSummary = { group_count: number; closed_count: number; subgroup_count: number; member_count: number; all_member_count: number };
export const groupSummary = () => rpc<GroupSummary>('admin_group_summary');
export const listGroups = (f: { status?: string; q?: string } = {}) => rpc<Group[]>('admin_list_groups', f);
export const upsertGroup = (g: { id?: string; name: string; aliases: string[]; group_type: string; status?: string; memo?: string | null;
  subgroups?: { name: string }[] }) => rpc<{ id: string }>('admin_upsert_group', g);
export const addSubgroups = (group_id: string, names: string[]) => rpc('admin_add_subgroups', { group_id, names });
export const removeSubgroup = (subgroup_id: string) => rpc<{ result: 'hidden' | 'deleted' }>('admin_remove_subgroup', { subgroup_id });
export const deleteGroup = (group_id: string) => rpc<{ result: 'hidden' | 'deleted' }>('admin_delete_group', { group_id });
export const restoreSubgroup = (subgroup_id: string) => rpc('admin_restore_subgroup', { subgroup_id });

export const listSchedules = (f: { from: string; to: string; instructor_id?: string; group_ids?: string[] }) => rpc<Schedule[]>('admin_list_schedules', f);
export const upsertSchedule = (s: { id?: string; date: string; start_time: string; end_time: string; group_id: string;
  subgroup_id?: string | null; place?: string; instructor_id?: string | null; memo?: string }) => rpc<{ id: string }>('admin_upsert_schedule', s);
export const deleteSchedule = (id: string) => rpc('admin_delete_schedule', { id });
export const listAccounts = () => rpc<AccountT[]>('admin_list_accounts');

export const getConfig = () => rpc<AdminConfig>('admin_get_config');
export const upsertCategory = (c: { id?: string; name: string; is_wide?: boolean; is_active?: boolean; carbon_kg_per_item?: number }) =>
  rpc<{ id: string }>('admin_upsert_category', c);
export const setCategoryValue = (category_id: string, carbon_kg_per_item: number, effective_from?: string) =>
  rpc('admin_set_category_value', { category_id, carbon_kg_per_item, effective_from });
export const reorderCategories = (ids: string[]) => rpc('admin_reorder_categories', { ids });
export const upsertZeroItem = (z: { id?: string; name: string; is_active?: boolean; guide_text?: string; daily_limit?: number | null;
  points?: number; carbon_kg?: number }) => rpc<{ id: string }>('admin_upsert_zero_item', z);
export const setZeroItemValue = (item_id: string, points: number, carbon_kg: number, effective_from?: string) =>
  rpc('admin_set_zero_item_value', { item_id, points, carbon_kg, effective_from });
export const deleteCategory = (id: string) => rpc('admin_delete_category', { id });
export const deleteZeroItem = (id: string) => rpc('admin_delete_zero_item', { id });
export const upsertPhotoGuide = (g: { code?: string; name: string; description: string; camera_text: string; box_text: string | null; is_active: boolean }) =>
  rpc<{ code: string }>('admin_upsert_photo_guide', g);
export const deletePhotoGuide = (code: string) => rpc('admin_delete_photo_guide', { code });

export type GroupImportRow = { row: number; name: string; group_type: string; subgroups: string[]; aliases: string[]; status: string; memo: string };
export type GroupImportResult = { rows: { row: number; name: string; result: 'new' | 'exists' | 'invalid'; reason: string | null }[]; added: number };
export const importGroups = (rows: GroupImportRow[], dry_run: boolean) => rpc<GroupImportResult>('admin_import_groups', { rows, dry_run });
export const setMission = (m: { month: string; item_id: string | null; title?: string; bonus_points?: number }) => rpc('admin_set_mission', m);
export const setSetting = (key: string, value: unknown) => rpc('admin_set_setting', { key, value });

// 회원 (센터 관리자만)
export type MemberRow = {
  id: string; nickname: string; name: string | null; phone: string | null; phone_owner: 'self' | 'guardian' | null;
  gender: 'male' | 'female'; birth_date: string | null; birth_year: number | null; group_name: string | null;
  activity_count: number; guardian_required: boolean; guardian_consent_at: string | null; must_change_password: boolean;
  has_login: boolean; created_at: string; last_seen_at: string | null;
};
export const listMembers = (f: { q?: string; page: number; page_size: number }) => rpc<{ total: number; rows: MemberRow[] }>('admin_list_members', f);
export const resetMemberPassword = (member_id: string) => rpc<{ temp_password: string; expires_at: string }>('admin_reset_member_password', { member_id });
