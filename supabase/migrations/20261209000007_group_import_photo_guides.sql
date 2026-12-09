-- 수정 목록 18·19: 그룹 엑셀 등록 / 21: 사진 안내 방식을 관리자가 추가·수정·삭제

-- ───────── 사진 안내 방식 ─────────
create table photo_guides (
  code text primary key check (code ~ '^[a-z0-9_]{1,40}$'),
  name text not null,
  description text not null default '',
  camera_text text not null,              -- 앱 촬영 화면 위쪽 안내 문구
  box_text text,                          -- 사진 가운데 네모 칸에 쓸 말. 비우면 칸 없음
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger photo_guides_updated_at before update on photo_guides
  for each row execute function api.touch_updated_at();
alter table photo_guides enable row level security;
revoke all on photo_guides from anon, authenticated;

insert into photo_guides (code, name, description, camera_text, box_text, sort_order) values
  ('bag', '봉투 사진', '모은 쓰레기 봉투를 찍고 무게는 직접 입력', '주운 쓰레기 봉투를 찍어 주세요', null, 1),
  ('scale', '저울 사진', '저울에 올린 봉투를 찍어 무게가 보이게', '봉투를 저울에 올리고, 저울 숫자가 보이게 찍어 주세요', '저울 숫자를 이 칸에', 2);

-- 기록의 사진 안내 방식은 bag/scale에 묶지 않는다 (지운 방식도 기록에는 남아야 하므로 외래키도 두지 않음)
alter table activities drop constraint if exists activities_photo_guide_mode_check;

create or replace function api.app_config() returns jsonb
language plpgsql stable as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  ver text;
  mv jsonb := api.setting('app.min_version');
begin
  select coalesce(max(x), 'none') into ver from (
    select max(updated_at)::text x from groups
    union all select max(created_at)::text from subgroups
    union all select max(created_at)::text from categories
    union all select max(created_at)::text from category_values
    union all select max(created_at)::text from zero_recipe_items
    union all select max(created_at)::text from zero_recipe_item_values
    union all select max(created_at)::text from monthly_missions
    union all select max(created_at)::text from settings
    union all select max(updated_at)::text from photo_guides
  ) t;
  ver := ver || '#' || today;

  return jsonb_build_object(
    'config_version', ver,
    'app', jsonb_build_object(
      'min_version', jsonb_build_object('android', mv->>'android', 'ios', mv->>'ios'),
      'force_update', coalesce((mv->>'force')::boolean, false),
      'store_url', jsonb_build_object('android', null, 'ios', null)),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'aliases', to_jsonb(g.aliases), 'type', g.group_type,
        'subgroups', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort_order, s.name)
                               from subgroups s where s.group_id = g.id and not s.is_hidden), '[]'::jsonb))
        order by g.name)
      from groups g where g.status = 'active'), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name, 'sort_order', sort_order, 'is_wide', is_wide)
        order by sort_order)
      from categories where is_active), '[]'::jsonb),
    'zero_recipe', jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'name', i.name,
          'points', (api.zero_item_value_at(i.id, today)).points, 'guide_text', i.guide_text,
          'example_photo_url', i.example_photo_path, 'daily_limit', i.daily_limit) order by i.sort_order)
        from zero_recipe_items i where i.is_active), '[]'::jsonb),
      'mission', (select jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'item_id', m.item_id,
                    'title', m.title, 'bonus_points', m.bonus_points)
                  from monthly_missions m where m.month = date_trunc('month', today)::date)),
    'rules', jsonb_build_object(
      'photo_required_on_end', api.setting('photo.required_on_end'),
      'photo_guide_mode', api.setting('photo.guide_mode'),
      'photo_guide', (select jsonb_build_object('code', p.code, 'name', p.name, 'camera_text', p.camera_text, 'box_text', p.box_text)
                      from photo_guides p where p.code = api.setting('photo.guide_mode') #>> '{}'),
      'photo_guides', coalesce((select jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'camera_text', p.camera_text, 'box_text', p.box_text)
                      order by p.sort_order) from photo_guides p where p.is_active), '[]'::jsonb),
      'max_per_gender', api.setting('activity.max_per_gender'),
      'max_hours', api.setting('activity.max_hours'),
      'weight_max_kg', api.setting('weight.max_kg')),
    'carbon', jsonb_build_object(
      'per_item', coalesce((select jsonb_object_agg(id, api.category_value_at(id, today)) from categories), '{}'::jsonb),
      'walk_per_km', api.setting('carbon.walk_per_km'),
      'zero_recipe', coalesce((select jsonb_object_agg(id, (api.zero_item_value_at(id, today)).carbon_kg) from zero_recipe_items), '{}'::jsonb)),
    'comparison', api.setting('comparison.items'),
    'card_template', null,
    'consent', jsonb_build_object(
      'version', api.setting('consent.version') #>> '{}',
      'group_version', api.setting('consent.group_version') #>> '{}',
      'text', coalesce(api.setting('consent.text') #>> '{}',
        '지구롭게는 활동 기록(그룹, 인원수, 걸은 경로, 사진, 쓰레기 개수·무게)을 모아 환경 활동 성과를 계산해요. 기록은 야탑유스센터가 보관하고, 사진에는 얼굴이 나오지 않게 찍어 주세요.')),
    'privacy_policy_url', api.setting('privacy_policy_url') #>> '{}'
  );
end $$;

create or replace function api.admin_get_config(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  today date := (now() at time zone 'Asia/Seoul')::date;
  cur text := api.setting('photo.guide_mode') #>> '{}';
begin
  return jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name, 'sort_order', c.sort_order,
        'is_wide', c.is_wide, 'is_active', c.is_active, 'carbon_kg_per_item', api.category_value_at(c.id, today),
        'used', exists (select 1 from activity_counts ac where ac.category_id = c.id)) order by c.is_active desc, c.sort_order)
      from categories c), '[]'),
    'zero_items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'name', i.name, 'sort_order', i.sort_order,
        'is_active', i.is_active, 'guide_text', i.guide_text, 'daily_limit', i.daily_limit,
        'points', (api.zero_item_value_at(i.id, today)).points,
        'used', exists (select 1 from activities a where i.id in (a.zero_recipe_item_id, a.zero_recipe_item_id_final))
             or exists (select 1 from monthly_missions mm where mm.item_id = i.id), 'carbon_kg', (api.zero_item_value_at(i.id, today)).carbon_kg)
        order by i.is_active desc, i.sort_order)
      from zero_recipe_items i), '[]'),
    'photo_guides', coalesce((select jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'description', p.description,
        'camera_text', p.camera_text, 'box_text', p.box_text, 'is_active', p.is_active, 'sort_order', p.sort_order,
        'current', p.code = cur,
        'used', exists (select 1 from activities a where a.photo_guide_mode = p.code)) order by p.is_active desc, p.sort_order)
      from photo_guides p), '[]'),
    'missions', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'item_id', m.item_id,
        'item_name', i.name, 'title', m.title, 'bonus_points', m.bonus_points) order by m.month desc)
      from monthly_missions m join zero_recipe_items i on i.id = m.item_id), '[]'),
    'settings', coalesce((select jsonb_object_agg(key, value) from api.v_settings_current), '{}'));
end $$;

-- 사진 안내 방식 추가·수정. code가 없으면 새로 만든다
create or replace function api.admin_upsert_photo_guide(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  c text := nullif(args->>'code', '');
  old jsonb;
begin
  if coalesce(trim(args->>'name'), '') = '' then perform api.raise_app('VALIDATION_FAILED', '이름을 입력해 주세요', 'name'); end if;
  if coalesce(trim(args->>'camera_text'), '') = '' then perform api.raise_app('VALIDATION_FAILED', '촬영 화면 안내 문구를 입력해 주세요', 'camera_text'); end if;
  if c is null then
    c := 'g' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into photo_guides (code, name, description, camera_text, box_text, is_active, sort_order)
    values (c, trim(args->>'name'), coalesce(trim(args->>'description'), ''), trim(args->>'camera_text'),
            nullif(trim(coalesce(args->>'box_text', '')), ''), coalesce((args->>'is_active')::boolean, true),
            coalesce((select max(sort_order) from photo_guides), 0) + 1);
    perform api.audit(me, 'settings.photo_guide_create', 'photo_guide', c, null, args);
  else
    select to_jsonb(p) into old from photo_guides p where p.code = c;
    if old is null then perform api.raise_app('NOT_FOUND', '없는 사진 안내 방식이에요'); end if;
    if coalesce((args->>'is_active')::boolean, true) = false and c = api.setting('photo.guide_mode') #>> '{}' then
      perform api.raise_app('IN_USE', '지금 쓰는 방식이라 쉬게 할 수 없어요. 다른 방식을 먼저 골라 주세요');
    end if;
    update photo_guides set name = trim(args->>'name'), description = coalesce(trim(args->>'description'), ''),
      camera_text = trim(args->>'camera_text'), box_text = nullif(trim(coalesce(args->>'box_text', '')), ''),
      is_active = coalesce((args->>'is_active')::boolean, is_active)
    where code = c;
    perform api.audit(me, 'settings.photo_guide_update', 'photo_guide', c, old, args);
  end if;
  return jsonb_build_object('code', c);
end $$;

-- 사진 안내 방식 지우기: 지금 쓰는 방식이나 기록에 쓰인 방식은 지울 수 없다
create or replace function api.admin_delete_photo_guide(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  c text := args->>'code';
  old jsonb;
begin
  select to_jsonb(p) into old from photo_guides p where p.code = c;
  if old is null then perform api.raise_app('NOT_FOUND', '없는 사진 안내 방식이에요'); end if;
  if c = api.setting('photo.guide_mode') #>> '{}' then
    perform api.raise_app('IN_USE', '지금 쓰는 방식이라 지울 수 없어요. 다른 방식을 먼저 골라 주세요');
  end if;
  if exists (select 1 from activities where photo_guide_mode = c) then
    perform api.raise_app('IN_USE', '기록에 쓰인 방식이라 지울 수 없어요. 대신 쉬는 중으로 바꿔 주세요');
  end if;
  delete from photo_guides where code = c;
  perform api.audit(me, 'settings.photo_guide_delete', 'photo_guide', c, old, null);
  return jsonb_build_object('done', true);
end $$;

create or replace function api.admin_set_setting(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  k text := args->>'key';
  v jsonb := args->'value';
begin
  if k not in ('photo.guide_mode', 'photo.required_on_end', 'activity.max_per_gender', 'activity.max_hours',
               'flag.min_minutes', 'flag.max_items_per_minute', 'flag.weight_per_item_g', 'ranking.mask_names',
               'comparison.items', 'carbon.walk_per_km') then
    perform api.raise_app('VALIDATION_FAILED', '바꿀 수 없는 설정이에요', 'key');
  end if;
  if k = 'photo.guide_mode' and not exists (select 1 from photo_guides where code = v #>> '{}' and is_active) then
    perform api.raise_app('VALIDATION_FAILED', '쓸 수 없는 사진 안내 방식이에요', 'value');
  end if;
  insert into settings (key, value, effective_from, created_by)
  values (k, v, coalesce((args->>'effective_from')::date, (now() at time zone 'Asia/Seoul')::date), me);
  perform api.audit(me, 'settings.set', 'setting', k, null, v);
  return jsonb_build_object('done', true);
end $$;

-- ───────── 그룹 엑셀 등록 ─────────
-- rows: [{row, name, group_type, subgroups[], aliases[], status, memo}]
-- dry_run=true면 미리보기만. 결과: 줄마다 new(새로 추가) / exists(이미 있음, 건너뜀) / invalid(확인 필요)
-- 등록할 때는 new 줄만 넣는다. 이미 있는 그룹은 바꾸지 않는다
create or replace function api.admin_import_groups(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['groups.manage']);
  dry boolean := coalesce((args->>'dry_run')::boolean, true);
  r jsonb;
  nm text;
  gt text;
  st text;
  res jsonb := '[]';
  seen text[] := '{}';
  verdict text;
  why text;
  gid uuid;
  s text;
  i int;
  added int := 0;
begin
  if jsonb_typeof(args->'rows') <> 'array' then perform api.raise_app('VALIDATION_FAILED', '올린 내용이 없어요', 'rows'); end if;
  if jsonb_array_length(args->'rows') > 500 then perform api.raise_app('VALIDATION_FAILED', '한 번에 500줄까지 올릴 수 있어요', 'rows'); end if;
  for r in select * from jsonb_array_elements(args->'rows') loop
    nm := trim(coalesce(r->>'name', ''));
    gt := trim(coalesce(r->>'group_type', ''));
    st := coalesce(nullif(r->>'status', ''), 'active');
    verdict := 'new'; why := null;
    if nm = '' then verdict := 'invalid'; why := '그룹 이름이 비어 있어요';
    elsif length(nm) > 50 then verdict := 'invalid'; why := '그룹 이름이 너무 길어요 (50자까지)';
    elsif gt = '' then verdict := 'invalid'; why := '유형을 골라 주세요';
    elsif gt not in ('school', 'institution', 'family', 'club', 'etc') then verdict := 'invalid'; why := '유형을 목록에서 골라 주세요';
    elsif st not in ('active', 'closed') then verdict := 'invalid'; why := '상태는 운영 중 또는 종료로 적어 주세요';
    elsif lower(nm) = any(seen) then verdict := 'invalid'; why := '파일 안에 같은 이름이 또 있어요';
    elsif exists (select 1 from groups g where lower(g.name) = lower(nm)) then verdict := 'exists'; why := '이미 등록된 그룹이라 건너뛰어요';
    end if;
    if nm <> '' then seen := seen || lower(nm); end if;

    if verdict = 'new' and not dry then
      insert into groups (name, aliases, group_type, status, memo)
      values (nm, coalesce(array(select distinct trim(x) from jsonb_array_elements_text(coalesce(r->'aliases', '[]')) x where trim(x) <> ''), '{}'),
              gt, st, nullif(trim(coalesce(r->>'memo', '')), ''))
      returning id into gid;
      i := 0;
      for s in select n from (select trim(x) n, min(o) o from jsonb_array_elements_text(coalesce(r->'subgroups', '[]')) with ordinality t(x, o)
                              where trim(x) <> '' group by trim(x)) u order by o loop
        i := i + 1;
        insert into subgroups (group_id, name, sort_order) values (gid, s, i);
      end loop;
      added := added + 1;
    end if;
    res := res || jsonb_build_object('row', r->'row', 'name', nm, 'result', verdict, 'reason', why);
  end loop;
  if not dry then perform api.audit(me, 'groups.import', 'group', null, null, jsonb_build_object('added', added)); end if;
  return jsonb_build_object('rows', res, 'added', added);
end $$;

revoke execute on function api.admin_upsert_photo_guide(jsonb), api.admin_delete_photo_guide(jsonb), api.admin_import_groups(jsonb) from public, anon;
grant execute on function api.admin_upsert_photo_guide(jsonb), api.admin_delete_photo_guide(jsonb), api.admin_import_groups(jsonb),
  api.admin_get_config(jsonb), api.admin_set_setting(jsonb) to authenticated;
