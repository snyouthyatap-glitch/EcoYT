-- 지구롭게: App API가 부르는 DB 함수 (docs/04_API명세서.md §2)
-- 표준 PostgreSQL만 쓴다. 서버(App API)는 입력 모양 검사·사진 저장소·토큰만 맡고,
-- 데이터 규칙(그룹 확정, 이상 표시, 일정 연결, 집계)은 모두 여기서 한다.
-- 오류는 message = 오류 코드(§1.1), hint = 화면에 보여줄 문장, detail = 필드 이름으로 올린다.

alter table members add column guardian_token_expires_at timestamptz;

-- ───────── 설정 값 ─────────

create or replace function api.setting(k text) returns jsonb
language sql stable as $$
  select value from api.v_settings_current where key = k
$$;

create or replace function api.raise_app(code text, msg text, field text default null) returns void
language plpgsql as $$
begin
  raise exception using message = code, hint = msg, detail = coalesce(field, '');
end $$;

-- ───────── 계수 (활동 날짜 기준) ─────────

create or replace function api.category_value_at(cat uuid, d date) returns numeric
language sql stable as $$
  select carbon_kg_per_item from category_values
  where category_id = cat and effective_from <= d
  order by effective_from desc limit 1
$$;

create or replace function api.zero_item_value_at(item uuid, d date, out points integer, out carbon_kg numeric)
language sql stable as $$
  select points, carbon_kg from zero_recipe_item_values
  where item_id = item and effective_from <= d
  order by effective_from desc limit 1
$$;

-- 최종 승인된 기록 한 건의 숫자 (통계·순위·내 기록이 모두 이 뷰만 본다)
create or replace view api.v_activity_numbers as
select
  a.id, a.activity_type, a.entry_type, a.status, a.activity_date,
  a.group_id, a.subgroup_id, a.member_id,
  case when a.entry_type = 'personal' then 1 else a.male_count + a.female_count end as people,
  coalesce(a.distance_m_server, a.distance_m_client, 0) as distance_m,
  coalesce(c.items, 0) as items,
  coalesce(a.weight_kg_final, a.weight_kg_original, 0) as weight_kg,
  case when a.activity_type = 'plogging' then coalesce(c.carbon_kg, 0)
       else coalesce(z.carbon_kg, 0) end as carbon_kg,
  case when a.activity_type = 'zero_recipe'
       then coalesce(z.points, 0) + coalesce((select m.bonus_points from monthly_missions m
              where m.month = date_trunc('month', a.activity_date)::date
                and m.item_id = coalesce(a.zero_recipe_item_id_final, a.zero_recipe_item_id)), 0)
       else 0 end as points,
  coalesce(a.zero_recipe_item_id_final, a.zero_recipe_item_id) as zero_item_id
from activities a
left join lateral (
  select sum(coalesce(ac.final_count, ac.original_count)) as items,
         sum(coalesce(ac.final_count, ac.original_count) * coalesce(api.category_value_at(ac.category_id, a.activity_date), 0)) as carbon_kg
  from activity_counts ac where ac.activity_id = a.id
) c on a.activity_type = 'plogging'
left join lateral api.zero_item_value_at(coalesce(a.zero_recipe_item_id_final, a.zero_recipe_item_id), a.activity_date) z
  on a.activity_type = 'zero_recipe';

-- ───────── §2.1 설정 ─────────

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

-- ───────── §2.2·2.3 회원 ─────────

create or replace function api.member_json(mid uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'member_id', m.id, 'nickname', m.nickname, 'gender', m.gender, 'birth_year', m.birth_year,
    'group', (select jsonb_build_object('id', g.id, 'name', g.name) from member_groups mg
              join groups g on g.id = mg.group_id where mg.member_id = m.id and mg.left_at is null),
    'guardian_required', (extract(year from now() at time zone 'Asia/Seoul') - m.birth_year)
                           < (api.setting('member.guardian_consent_age'))::int and m.guardian_consent_at is null,
    'guardian_consent_at', m.guardian_consent_at)
  from members m where m.id = mid
$$;

-- 토큰 해시로 회원 찾기. 없거나 탈퇴면 null
create or replace function api.app_member_by_token(th text) returns uuid
language sql as $$
  update members set last_seen_at = now()
  where token_hash = th and status = 'active'
  returning id
$$;

create or replace function api.check_group_for_member(gid uuid) returns void
language plpgsql as $$
begin
  if gid is not null and not exists (select 1 from groups where id = gid and status = 'active') then
    perform api.raise_app('GROUP_NOT_FOUND', '그룹을 찾을 수 없어요', 'group_id');
  end if;
end $$;

create or replace function api.app_create_member(
  p_nickname text, p_gender text, p_age int, p_group_id uuid, p_consent_version text, p_token_hash text
) returns jsonb
language plpgsql as $$
declare mid uuid;
begin
  if p_consent_version is distinct from (api.setting('consent.version') #>> '{}') then
    perform api.raise_app('VALIDATION_FAILED', '동의 내용이 바뀌었어요. 다시 확인해 주세요', 'consent_version');
  end if;
  perform api.check_group_for_member(p_group_id);
  insert into members (nickname, gender, birth_year, consent_version, token_hash, last_seen_at)
  values (p_nickname, p_gender, extract(year from now() at time zone 'Asia/Seoul')::int - p_age,
          p_consent_version, p_token_hash, now())
  returning id into mid;
  if p_group_id is not null then
    insert into member_groups (member_id, group_id) values (mid, p_group_id);
  end if;
  return api.member_json(mid);
end $$;

create or replace function api.app_update_member(mid uuid, patch jsonb) returns jsonb
language plpgsql as $$
declare
  cur uuid;
  newg uuid;
begin
  update members set
    nickname = coalesce(patch->>'nickname', nickname),
    gender = coalesce(patch->>'gender', gender),
    birth_year = coalesce(extract(year from now() at time zone 'Asia/Seoul')::int - (patch->>'age')::int, birth_year)
  where id = mid;
  if patch ? 'group_id' then
    newg := (patch->>'group_id')::uuid;
    perform api.check_group_for_member(newg);
    select group_id into cur from member_groups where member_id = mid and left_at is null;
    if cur is distinct from newg then
      update member_groups set left_at = now() where member_id = mid and left_at is null;
      if newg is not null then insert into member_groups (member_id, group_id) values (mid, newg); end if;
    end if;
  end if;
  return api.member_json(mid);
end $$;

-- 탈퇴: 개인 식별 정보를 지우고 토큰을 무효로. 기록·사진은 남긴다 (센터 결정, 피드백_반영.md)
create or replace function api.app_withdraw_member(mid uuid) returns void
language plpgsql as $$
begin
  update member_groups set left_at = now() where member_id = mid and left_at is null;
  update members set status = 'withdrawn', withdrawn_at = now(), nickname = '탈퇴회원',
    token_hash = null, real_name = null, auth_user_id = null,
    guardian_contact_hash = null, guardian_token_hash = null, guardian_token_expires_at = null
  where id = mid;
end $$;

-- ───────── §2.3.1 보호자 동의 ─────────

create or replace function api.app_guardian_request(mid uuid, th text, ttl_minutes int default 30) returns timestamptz
language plpgsql as $$
declare exp timestamptz := now() + make_interval(mins => ttl_minutes);
begin
  update members set guardian_token_hash = th, guardian_token_expires_at = exp where id = mid and status = 'active';
  return exp;
end $$;

-- 보호자 링크 열기/동의. 유효하지 않으면 null
create or replace function api.guardian_link_info(th text) returns jsonb
language sql stable as $$
  select jsonb_build_object('nickname', nickname, 'consented', guardian_consent_at is not null)
  from members where guardian_token_hash = th and guardian_token_expires_at > now() and status = 'active'
$$;

create or replace function api.guardian_consent(th text) returns boolean
language plpgsql as $$
begin
  update members set guardian_consent_at = coalesce(guardian_consent_at, now())
  where guardian_token_hash = th and guardian_token_expires_at > now() and status = 'active';
  return found;
end $$;

-- ───────── §2.5 기록 제출 ─────────
-- p: 앱이 보낸 본문 (사진 path는 서버가 옮긴 뒤의 최종 경로로 바꿔서 넘긴다)
-- meta: { distance_m_server, app_version, platform, device_hash }

create or replace function api.app_submit_activity(p jsonb, mid uuid, meta jsonb) returns jsonb
language plpgsql as $$
declare
  existing uuid;
  aid uuid;
  e jsonb := p->'entry';
  etype text := e->>'type';
  atype text := p->>'activity_type';
  gid uuid;
  sgid uuid;
  started timestamptz := (p->>'started_at')::timestamptz;
  ended timestamptz := (p->>'ended_at')::timestamptz;
  adate date := (started at time zone 'Asia/Seoul')::date;
  minutes numeric := extract(epoch from (ended - started)) / 60;
  item uuid := (p->>'zero_recipe_item_id')::uuid;
  total_items int := 0;
  weight numeric := (p->>'weight_kg')::numeric;
  flags text[] := '{}';
  sched uuid;
  lim int;
  r jsonb;
  wr jsonb := api.setting('flag.weight_per_item_g');
  dist int := coalesce((meta->>'distance_m_server')::int, (p->>'distance_m')::int);
begin
  -- 1. 같은 기록을 다시 보내면 그대로 돌려준다
  select id into existing from activities where client_activity_id = (p->>'client_activity_id')::uuid;
  if existing is not null then
    return jsonb_build_object('activity_id', existing, 'created', false, 'status',
      (select status from activities where id = existing));
  end if;

  -- 2. 그룹 확정
  if etype = 'group' then
    gid := (e->>'group_id')::uuid;
    -- 종료된 그룹도 받는다 (오프라인 중 종료된 경우)
    if not exists (select 1 from groups where id = gid) then
      perform api.raise_app('GROUP_NOT_FOUND', '그룹을 찾을 수 없어요', 'entry.group_id');
    end if;
    sgid := nullif(e->>'subgroup_id', '')::uuid;
    if sgid is null and exists (select 1 from subgroups where group_id = gid and not is_hidden) then
      perform api.raise_app('VALIDATION_FAILED', '반(모둠)을 골라 주세요', 'entry.subgroup_id');
    end if;
    if sgid is not null and not exists (select 1 from subgroups where id = sgid and group_id = gid) then
      perform api.raise_app('GROUP_NOT_FOUND', '반(모둠)을 찾을 수 없어요', 'entry.subgroup_id');
    end if;
    if (e->>'male_count')::int > (api.setting('activity.max_per_gender'))::int
       or (e->>'female_count')::int > (api.setting('activity.max_per_gender'))::int then
      perform api.raise_app('VALIDATION_FAILED', '인원이 너무 많아요', 'entry');
    end if;
  else
    -- 개인: 지금 소속 그룹으로 기록
    select group_id into gid from member_groups where member_id = mid and left_at is null;
    if (select (api.member_json(mid)->>'guardian_required')::boolean) then
      perform api.raise_app('GUARDIAN_CONSENT_PENDING', '보호자 동의가 필요해요');
    end if;
  end if;

  -- 3. 시각
  if atype = 'plogging' and minutes > ((api.setting('activity.max_hours'))::int + 1) * 60 then
    perform api.raise_app('VALIDATION_FAILED', '활동 시간이 너무 길어요', 'ended_at');
  end if;

  -- 4. 종류별 확인
  if atype = 'plogging' then
    if weight > (api.setting('weight.max_kg'))::numeric then
      perform api.raise_app('VALIDATION_FAILED', '무게가 너무 커요', 'weight_kg');
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(p->'counts', '[]')) c
               where not exists (select 1 from categories where id = (c->>'category_id')::uuid)) then
      perform api.raise_app('VALIDATION_FAILED', '알 수 없는 쓰레기 종류가 있어요', 'counts');
    end if;
    select coalesce(sum((c->>'count')::int), 0) into total_items from jsonb_array_elements(coalesce(p->'counts', '[]')) c;
  else
    select daily_limit into lim from zero_recipe_items where id = item;
    if not found then
      perform api.raise_app('VALIDATION_FAILED', '알 수 없는 실천 항목이에요', 'zero_recipe_item_id');
    end if;
    if lim is not null and (select count(*) from activities
        where member_id = mid and zero_recipe_item_id = item and activity_date = adate and status <> 'rejected') >= lim then
      perform api.raise_app('DAILY_LIMIT', '오늘은 이 실천을 더 올릴 수 없어요');
    end if;
  end if;

  -- 5. 이상 표시 (기준은 설정)
  if atype = 'plogging' then
    if jsonb_array_length(coalesce(p->'photos', '[]')) = 0 then flags := array_append(flags, 'no_photo'); end if;
    if minutes < (api.setting('flag.min_minutes'))::numeric then flags := array_append(flags, 'too_short'); end if;
    if not coalesce((p->>'location_denied')::boolean, false) and dist = 0 then flags := array_append(flags, 'zero_distance'); end if;
    if total_items > greatest(minutes, 1) * (api.setting('flag.max_items_per_minute'))::numeric then flags := array_append(flags, 'too_many'); end if;
    if total_items > 0 and (weight * 1000 / total_items < (wr->>'min')::numeric
                            or weight * 1000 / total_items > (wr->>'max')::numeric) then
      flags := array_append(flags, 'weight_abnormal');
    end if;
    if coalesce((p->>'gps_gap_count')::int, 0) > 0 then flags := array_append(flags, 'gps_gap'); end if;
  end if;

  -- 6. 일정 연결: 같은 날, 같은 그룹(하위 그룹), 시작 시각이 일정 앞뒤 30분 안
  if etype = 'group' then
    select s.id into sched from schedules s
    where s.date = adate and s.group_id = gid and (s.subgroup_id is null or s.subgroup_id = sgid)
      and (started at time zone 'Asia/Seoul')::time between s.start_time - interval '30 min' and s.end_time + interval '30 min'
    order by (s.subgroup_id is null), abs(extract(epoch from ((started at time zone 'Asia/Seoul')::time - s.start_time)))
    limit 1;
  end if;

  insert into activities (
    client_activity_id, activity_type, entry_type, group_id, subgroup_id, member_id, male_count, female_count,
    started_at, ended_at, distance_m_client, distance_m_server, route, gps_gap_count, location_denied,
    weight_kg_original, zero_recipe_item_id, note, flags, schedule_id, photo_guide_mode, consent_version,
    app_version, platform, device_hash)
  values (
    (p->>'client_activity_id')::uuid, atype, etype, gid, sgid, case when etype = 'personal' then mid end,
    case when etype = 'group' then (e->>'male_count')::int end, case when etype = 'group' then (e->>'female_count')::int end,
    started, ended, (p->>'distance_m')::int, case when atype = 'plogging' then dist end,
    case when atype = 'plogging' then p->'route' end, coalesce((p->>'gps_gap_count')::int, 0),
    coalesce((p->>'location_denied')::boolean, false),
    case when atype = 'plogging' then weight end, item, nullif(p->>'note', ''), flags, sched,
    p->>'photo_guide_mode',
    coalesce(p->>'consent_version', case when etype = 'group' then api.setting('consent.group_version') #>> '{}'
                                         else (select consent_version from members where id = mid) end),
    meta->>'app_version', meta->>'platform', meta->>'device_hash')
  returning id into aid;

  insert into activity_counts (activity_id, category_id, original_count)
  select aid, (c->>'category_id')::uuid, (c->>'count')::int
  from jsonb_array_elements(coalesce(p->'counts', '[]')) c where (c->>'count')::int > 0;

  insert into activity_photos (activity_id, storage_path, taken_at, bytes)
  select aid, ph->>'path', (ph->>'taken_at')::timestamptz, (ph->>'bytes')::int
  from jsonb_array_elements(coalesce(p->'photos', '[]')) ph;

  -- 결과 화면용 숫자 (승인 전이라 뷰 대신 직접 계산)
  if atype = 'plogging' then
    select jsonb_build_object('carbon_kg', round(coalesce(sum(ac.original_count * coalesce(api.category_value_at(ac.category_id, adate), 0)), 0), 3),
                              'points', 0)
      into r from activity_counts ac where ac.activity_id = aid;
  else
    select jsonb_build_object('carbon_kg', z.carbon_kg,
      'points', z.points + coalesce((select bonus_points from monthly_missions
                where month = date_trunc('month', adate)::date and item_id = item), 0))
      into r from api.zero_item_value_at(item, adate) z;
  end if;

  return jsonb_build_object('activity_id', aid, 'created', true, 'status', 'pending', 'summary', r);
end $$;

-- ───────── §2.6 내 기록 ─────────
-- cursor: 마지막으로 받은 기록의 "started_at|id"

create or replace function api.app_member_records(mid uuid, p_cursor text, p_limit int) returns jsonb
language sql stable as $$
  with page as (
    select a.id, a.started_at, a.activity_type, a.activity_date, a.status, n.items, n.weight_kg, n.points, i.name as item_name,
           row_number() over (order by a.started_at desc, a.id desc) as rn
    from activities a
    join api.v_activity_numbers n on n.id = a.id
    left join zero_recipe_items i on i.id = n.zero_item_id
    where a.member_id = mid
      and (p_cursor is null or (a.started_at, a.id) <
           (split_part(p_cursor, '|', 1)::timestamptz, split_part(p_cursor, '|', 2)::uuid))
    order by a.started_at desc, a.id desc
    limit p_limit + 1
  ),
  tot as (
    select
      jsonb_build_object('count', count(*) filter (where activity_type = 'plogging'),
        'distance_m', coalesce(sum(distance_m) filter (where activity_type = 'plogging'), 0),
        'items', coalesce(sum(items) filter (where activity_type = 'plogging'), 0),
        'weight_kg', coalesce(sum(weight_kg) filter (where activity_type = 'plogging'), 0),
        'carbon_kg', round(coalesce(sum(carbon_kg) filter (where activity_type = 'plogging'), 0), 3)) as plogging,
      jsonb_build_object('count', count(*) filter (where activity_type = 'zero_recipe'),
        'points', coalesce(sum(points) filter (where activity_type = 'zero_recipe'), 0),
        'carbon_kg', round(coalesce(sum(carbon_kg) filter (where activity_type = 'zero_recipe'), 0), 3)) as zero_recipe
    from api.v_activity_numbers where member_id = mid and status = 'approved'
  )
  select jsonb_build_object(
    'totals', (select jsonb_build_object('plogging', plogging, 'zero_recipe', zero_recipe) from tot),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'activity_id', id, 'type', activity_type, 'date', activity_date, 'status', status,
        'items', case when activity_type = 'plogging' then items end,
        'weight_kg', case when activity_type = 'plogging' then weight_kg end,
        'item_name', item_name,
        'points', case when activity_type = 'zero_recipe' then points end) order by rn)
      from page where rn <= p_limit), '[]'::jsonb),
    'next_cursor', (select to_char(started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || id::text from page
                    where rn = p_limit and exists (select 1 from page where rn = p_limit + 1)))
$$;

-- ───────── §2.7 그룹 ─────────

create or replace function api.app_group_search(q text) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]'::jsonb)
  from (select id, name from groups
        where status = 'active' and search_text like '%' || lower(trim(q)) || '%'
        order by name limit 20) g
$$;

-- people = 그룹 기록 인원 합 + 개인 회원 실인원
create or replace function api.app_group_records(gid uuid) returns jsonb
language sql stable as $$
  with n as (select * from api.v_activity_numbers where group_id = gid and status = 'approved' and activity_type = 'plogging')
  select case when g.id is null then null else jsonb_build_object(
    'group', jsonb_build_object('id', g.id, 'name', g.name),
    'totals', (select jsonb_build_object('activity_count', count(*),
        'people', coalesce(sum(people) filter (where entry_type <> 'personal'), 0) + count(distinct member_id),
        'items', coalesce(sum(items), 0), 'weight_kg', coalesce(sum(weight_kg), 0),
        'carbon_kg', round(coalesce(sum(carbon_kg), 0), 3)) from n),
    'subgroups', coalesce((select jsonb_agg(to_jsonb(x) - 'sort_order' order by x.sort_order, x.name) from (
        select s.id, s.name, s.sort_order, count(n.id) as activity_count, coalesce(sum(n.people), 0) as people,
               coalesce(sum(n.items), 0) as items, coalesce(sum(n.weight_kg), 0) as weight_kg
        from subgroups s left join n on n.subgroup_id = s.id
        where s.group_id = g.id and not s.is_hidden group by s.id, s.name, s.sort_order) x), '[]'::jsonb)
  ) end
  from (select gid as want) w left join groups g on g.id = w.want
$$;

-- ───────── §2.8 순위 (순위 사이트·관리자도 같이 씀) ─────────

create or replace function api.ranking(
  p_kind text, p_scope text, p_group_id uuid, p_period text, p_month text, p_year int
) returns jsonb
language sql stable as $$
  with today as (select (now() at time zone 'Asia/Seoul')::date as d),
  rng as (
    select case p_period
             when 'month' then coalesce(to_date(p_month, 'YYYY-MM'), date_trunc('month', d)::date)
             when 'year' then make_date(coalesce(p_year, extract(year from d)::int), 1, 1)
             else date '2000-01-01' end as d_from
    from today
  ),
  rng2 as (
    select d_from, case p_period when 'month' then (d_from + interval '1 month')::date
                                 when 'year' then (d_from + interval '1 year')::date
                                 else date '2100-01-01' end as d_to
    from rng
  ),
  n as (
    select v.* from api.v_activity_numbers v, rng2
    where v.status = 'approved' and v.activity_type = p_kind
      and v.activity_date >= rng2.d_from and v.activity_date < rng2.d_to
  ),
  keyed as (
    select case p_scope when 'group' then n.group_id when 'subgroup' then n.subgroup_id else n.member_id end as k, n.*
    from n
    where (p_scope <> 'subgroup' or n.group_id = p_group_id)
      and (p_scope <> 'member' or n.member_id is not null)
  ),
  agg as (
    select k, count(*) as activity_count, sum(items) as items, sum(weight_kg) as weight_kg, sum(points) as points
    from keyed where k is not null group by k
  ),
  labeled as (
    select a.*,
      case p_scope
        when 'group' then (select name from groups where id = a.k)
        when 'subgroup' then (select name from subgroups where id = a.k)
        else (select case when coalesce((api.setting('ranking.mask_names'))::boolean, false)
                          then left(m.nickname, 1) || repeat('*', char_length(m.nickname) - 1) else m.nickname end
                     || coalesce(' (' || (select g.name from member_groups mg join groups g on g.id = mg.group_id
                                          where mg.member_id = m.id and mg.left_at is null) || ')', '')
              from members m where m.id = a.k and m.status = 'active')
      end as label
    from agg a
  ),
  ranked as (
    select l.*, rank() over (order by case when p_kind = 'plogging' then l.weight_kg else l.points end desc) as rnk
    from labeled l where l.label is not null
  )
  select jsonb_build_object(
    'totals', (select case when p_kind = 'plogging'
        then jsonb_build_object('items', coalesce(sum(items), 0), 'weight_kg', coalesce(sum(weight_kg), 0),
                                'carbon_kg', round(coalesce(sum(carbon_kg), 0), 3))
        else jsonb_build_object('practice_count', count(*), 'carbon_kg', round(coalesce(sum(carbon_kg), 0), 3)) end
      from n where p_scope <> 'subgroup' or n.group_id = p_group_id),
    'rows', coalesce((select jsonb_agg(case when p_kind = 'plogging'
        then jsonb_build_object('rank', rnk, 'id', k, 'label', label, 'weight_kg', weight_kg, 'items', items, 'activity_count', activity_count)
        else jsonb_build_object('rank', rnk, 'id', k, 'label', label, 'points', points, 'practice_count', activity_count) end
      order by rnk, label) from (select * from ranked order by rnk, label limit 100) r), '[]'::jsonb))
$$;

-- ───────── §2.9 요청 제한 ─────────
-- 허용이면 0, 넘었으면 다시 해도 되는 초

create or replace function api.rate_limit_hit(p_bucket text, p_max int, p_window_s int) returns int
language plpgsql as $$
declare
  c int;
  exp timestamptz;
begin
  insert into api_rate_limits as r (bucket, count, expires_at)
  values (p_bucket, 1, now() + make_interval(secs => p_window_s))
  on conflict (bucket) do update set
    count = case when r.expires_at <= now() then 1 else r.count + 1 end,
    expires_at = case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
  returning count, expires_at into c, exp;
  if c > p_max then return greatest(1, ceil(extract(epoch from exp - now()))::int); end if;
  return 0;
end $$;

-- 오래된 요청 제한 줄 정리 (하루 한 번 정도 부르면 된다)
create or replace function api.rate_limit_cleanup() returns void
language sql as $$ delete from api_rate_limits where expires_at < now() - interval '1 hour' $$;

-- 이미 받은 기록인지 (사진 확인 전에 먼저 본다: 다시 보낸 요청은 사진이 이미 옮겨졌다)
create or replace function api.app_find_activity(caid uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object('activity_id', id, 'status', status, 'member_id', member_id)
  from activities where client_activity_id = caid
$$;
