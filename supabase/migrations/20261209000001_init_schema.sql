-- 지구롭게: 기본 테이블 (docs/03_DB설계서.md v2)
-- 표준 PostgreSQL. Supabase 전용 기능은 auth.users 참조 하나뿐 (관리자 계정).

create extension if not exists pgcrypto;
create schema if not exists api;

-- ───────── 공용 함수 ─────────

-- 한글 초성 추출: '야탑초등학교' → 'ㅇㅌㅊㄷㅎㄱ'
create or replace function api.chosung(t text) returns text
language plpgsql immutable as $$
declare
  cho text[] := array['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  r text := '';
  c int;
  i int;
begin
  if t is null then return ''; end if;
  for i in 1..char_length(t) loop
    c := ascii(substr(t, i, 1));
    if c between 44032 and 55203 then
      r := r || cho[((c - 44032) / 588) + 1];
    else
      r := r || substr(t, i, 1);
    end if;
  end loop;
  return r;
end $$;

create or replace function api.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ───────── 그룹 ─────────

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  aliases text[] not null default '{}',
  search_text text not null default '',
  group_type text not null check (group_type in ('school','institution','family','club','etc')),
  status text not null default 'active' check (status in ('active','closed')),
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function api.groups_search_text() returns trigger
language plpgsql as $$
declare all_names text := new.name || ' ' || array_to_string(new.aliases, ' ');
begin
  new.search_text := lower(all_names) || ' ' || api.chosung(all_names);
  return new;
end $$;

create trigger groups_search_text before insert or update of name, aliases on groups
  for each row execute function api.groups_search_text();
create trigger groups_updated_at before update on groups
  for each row execute function api.touch_updated_at();

create table subgroups (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id),
  name text not null,
  sort_order smallint not null default 0,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (group_id, name)
);

-- ───────── 회원 ─────────

create table members (
  id uuid primary key default gen_random_uuid(),
  nickname text not null check (char_length(nickname) between 2 and 10),
  gender text not null check (gender in ('male','female')),
  birth_year smallint not null check (birth_year between 1900 and 2100),
  real_name text,
  token_hash text unique,
  auth_user_id uuid unique,
  auth_provider text check (auth_provider in ('kakao','apple')),
  status text not null default 'active' check (status in ('active','withdrawn','merged')),
  merged_into uuid references members(id),
  consent_version text not null,
  guardian_consent_at timestamptz,
  guardian_contact_hash text,
  guardian_token_hash text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  withdrawn_at timestamptz
);

create table member_groups (
  member_id uuid not null references members(id),
  group_id uuid not null references groups(id),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (member_id, group_id, joined_at)
);
-- 지금은 활성 소속 1개. 여러 그룹 가입 때 이 인덱스만 지운다.
create unique index member_groups_one_active on member_groups (member_id) where left_at is null;

-- ───────── 관리자 ─────────

create table permission_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  permissions text[] not null,
  is_builtin boolean not null default false,
  created_at timestamptz not null default now()
);

create table admin_users (
  id uuid primary key references auth.users(id),
  email text not null unique,
  name text not null,
  phone text,
  template_id uuid not null references permission_templates(id),
  extra_permissions text[] not null default '{}',
  removed_permissions text[] not null default '{}',
  group_scope text not null default 'all' check (group_scope in ('all','selected')),
  group_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────── 쓰레기 종류 ─────────

create table categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) between 1 and 6),
  sort_order smallint not null,
  is_wide boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function api.categories_max_active() returns trigger
language plpgsql as $$
begin
  if (select count(*) from categories where is_active) > 8 then
    raise exception '사용 중인 쓰레기 종류는 8개까지예요' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger categories_max_active after insert or update of is_active on categories
  deferrable initially deferred for each row execute function api.categories_max_active();

create table category_values (
  category_id uuid not null references categories(id),
  effective_from date not null,
  carbon_kg_per_item numeric(8,4) not null check (carbon_kg_per_item >= 0),
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  primary key (category_id, effective_from)
);

-- ───────── 제로 레시피 ─────────

create table zero_recipe_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  sort_order smallint not null,
  is_active boolean not null default true,
  guide_text text not null,
  example_photo_path text,
  daily_limit smallint check (daily_limit is null or daily_limit > 0),
  created_at timestamptz not null default now()
);

create table zero_recipe_item_values (
  item_id uuid not null references zero_recipe_items(id),
  effective_from date not null,
  points integer not null check (points >= 0),
  carbon_kg numeric(8,4) not null check (carbon_kg >= 0),
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  primary key (item_id, effective_from)
);

create table monthly_missions (
  month date primary key check (extract(day from month) = 1),
  item_id uuid not null references zero_recipe_items(id),
  title text not null,
  bonus_points integer not null check (bonus_points >= 0),
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);

-- ───────── 일정 ─────────

create table schedules (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  group_id uuid not null references groups(id),
  subgroup_id uuid references subgroups(id),
  place text,
  instructor_id uuid references admin_users(id),
  memo text,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index schedules_date on schedules (date);
create index schedules_instructor on schedules (instructor_id, date);
create trigger schedules_updated_at before update on schedules
  for each row execute function api.touch_updated_at();

-- ───────── 기록 ─────────

create table activities (
  id uuid primary key default gen_random_uuid(),
  client_activity_id uuid not null unique,
  activity_type text not null check (activity_type in ('plogging','zero_recipe')),
  entry_type text not null check (entry_type in ('group','personal','manual')),
  group_id uuid references groups(id),
  subgroup_id uuid references subgroups(id),
  member_id uuid references members(id),
  male_count smallint check (male_count between 0 and 99),
  female_count smallint check (female_count between 0 and 99),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  activity_date date generated always as ((started_at at time zone 'Asia/Seoul')::date) stored,
  distance_m_client integer check (distance_m_client >= 0),
  distance_m_server integer check (distance_m_server >= 0),
  route jsonb,
  gps_gap_count smallint not null default 0,
  location_denied boolean not null default false,
  weight_kg_original numeric(5,2) check (weight_kg_original between 0.01 and 99.99),
  weight_kg_final numeric(5,2) check (weight_kg_final between 0.01 and 99.99),
  zero_recipe_item_id uuid references zero_recipe_items(id),
  zero_recipe_item_id_final uuid references zero_recipe_items(id),
  note text check (char_length(note) <= 50),
  status text not null default 'pending'
    check (status in ('pending','instructor_approved','approved','rejected')),
  instructor_reviewed_by uuid references admin_users(id),
  instructor_reviewed_at timestamptz,
  final_reviewed_by uuid references admin_users(id),
  final_reviewed_at timestamptz,
  reject_reason text,
  edited boolean not null default false,
  flags text[] not null default '{}',
  schedule_id uuid references schedules(id) on delete set null,
  created_by_admin uuid references admin_users(id),
  photo_guide_mode text check (photo_guide_mode in ('bag','scale')),
  consent_version text not null,
  app_version text,
  platform text check (platform in ('android','ios')),
  device_hash text,
  submitted_at timestamptz not null default now(),

  check (ended_at >= started_at),
  check (status <> 'rejected' or reject_reason is not null),
  -- 입구별 규칙
  check (entry_type <> 'personal' or (member_id is not null and male_count is null and female_count is null and subgroup_id is null)),
  check (entry_type = 'personal' or (group_id is not null and member_id is null
         and male_count is not null and female_count is not null and male_count + female_count >= 1)),
  -- 종류별 규칙
  check (activity_type <> 'zero_recipe' or (entry_type = 'personal' and zero_recipe_item_id is not null)),
  check (activity_type <> 'plogging' or (weight_kg_original is not null and zero_recipe_item_id is null))
);
create index activities_status_date on activities (status, activity_date);
create index activities_group_date on activities (group_id, activity_date);
create index activities_member_date on activities (member_id, activity_date);
create index activities_type_date on activities (activity_type, activity_date);
create index activities_schedule on activities (schedule_id);

create table activity_counts (
  activity_id uuid not null references activities(id) on delete cascade,
  category_id uuid not null references categories(id),
  original_count integer not null check (original_count between 0 and 9999),
  final_count integer check (final_count between 0 and 9999),
  primary key (activity_id, category_id)
);

create table activity_photos (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references activities(id) on delete cascade,
  storage_path text not null unique,
  taken_at timestamptz not null,
  width smallint,
  height smallint,
  bytes integer
);
create index activity_photos_activity on activity_photos (activity_id);

-- ───────── 설정·기록·기타 ─────────

create table settings (
  id bigserial primary key,
  key text not null,
  value jsonb not null,
  effective_from date not null default (now() at time zone 'Asia/Seoul')::date,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index settings_key on settings (key, effective_from desc, created_at desc);

create view api.v_settings_current as
select distinct on (key) key, value, effective_from
from settings
where effective_from <= (now() at time zone 'Asia/Seoul')::date
order by key, effective_from desc, created_at desc;

create table card_templates (
  id uuid primary key default gen_random_uuid(),
  activity_type text not null check (activity_type in ('plogging','zero_recipe')),
  name text not null,
  background_path text not null,
  layout jsonb not null default '[]',
  is_active boolean not null default false
);
create unique index card_templates_one_active on card_templates (activity_type) where is_active;

create table audit_logs (
  id bigserial primary key,
  actor_id uuid references admin_users(id),
  action text not null,
  target_type text,
  target_id text,
  before jsonb,
  after jsonb,
  ip inet,
  created_at timestamptz not null default now()
);
create index audit_logs_created on audit_logs (created_at desc);

create or replace function api.audit_logs_append_only() returns trigger
language plpgsql as $$
begin raise exception '작업 기록은 고치거나 지울 수 없어요'; end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function api.audit_logs_append_only();

create table api_rate_limits (
  bucket text primary key,
  count integer not null default 0,
  expires_at timestamptz not null
);

-- ───────── 권한: 앱·순위 사이트(anon)는 테이블에 직접 접근하지 못한다 ─────────

do $$
declare t text;
begin
  foreach t in array array['groups','subgroups','members','member_groups','permission_templates','admin_users',
    'categories','category_values','zero_recipe_items','zero_recipe_item_values','monthly_missions','schedules',
    'activities','activity_counts','activity_photos','settings','card_templates','audit_logs','api_rate_limits']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;
revoke all on schema api from anon, authenticated;
