-- 지구롭게: 관리자 웹·강사 화면이 부르는 DB 함수 (docs/04_API명세서.md §3, 시연 범위 docs/05 §2)
-- 호출: POST /rest/v1/rpc/<함수> { "args": { … } }  (인자는 jsonb 하나로 받는다: 다른 서버로 옮길 때 그대로 REST 본문이 된다)
-- 모든 함수: SECURITY DEFINER, 첫 줄에서 권한 확인, 바꾸는 함수는 audit_logs에 기록.
-- 오류는 App API와 같은 방식: message = 코드, hint = 화면 문장.

-- ───────── 로그인한 관리자 ─────────

-- 인증 방식이 바뀌면 이 함수만 고친다 (docs/02 §9.1 규칙 3)
create or replace function api.current_admin_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from admin_users where id = auth.uid() and is_active
$$;

create or replace function api.admin_perms(aid uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array(
    select distinct p from unnest(t.permissions || a.extra_permissions) p
    where p <> all (a.removed_permissions) order by p), '{}')
  from admin_users a join permission_templates t on t.id = a.template_id where a.id = aid
$$;

-- 권한이 있으면 관리자 ID, 없으면 오류. perms 중 하나라도 있으면 통과
create or replace function api.require_any(perms text[]) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.current_admin_id();
begin
  if me is null then perform api.raise_app('FORBIDDEN', '다시 로그인해 주세요'); end if;
  if not (api.admin_perms(me) && perms) then perform api.raise_app('FORBIDDEN', '이 기능을 쓸 권한이 없어요'); end if;
  return me;
end $$;

create or replace function api.has_perm(me uuid, p text) returns boolean
language sql stable security definer set search_path = public as $$
  select p = any (api.admin_perms(me))
$$;

-- 담당 그룹 범위 안인지 (all이면 전부)
create or replace function api.in_scope(me uuid, gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select group_scope = 'all' or gid = any (group_ids) from admin_users where id = me), false)
$$;

create or replace function api.audit(me uuid, act text, ttype text, tid text, b jsonb, a jsonb) returns void
language sql security definer set search_path = public as $$
  insert into audit_logs (actor_id, action, target_type, target_id, before, after) values (me, act, ttype, tid, b, a)
$$;

create or replace function api.admin_me(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.current_admin_id();
begin
  if me is null then perform api.raise_app('FORBIDDEN', '관리자로 등록된 계정이 아니에요'); end if;
  return (select jsonb_build_object('id', a.id, 'name', a.name, 'email', a.email, 'template', t.name,
            'permissions', to_jsonb(api.admin_perms(a.id)), 'group_scope', a.group_scope,
            'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name)
                                from groups g where a.group_scope = 'all' or g.id = any (a.group_ids)), '[]'))
          from admin_users a join permission_templates t on t.id = a.template_id where a.id = me);
end $$;

-- ───────── 기록 목록 (ADM-01, INS-01) ─────────

-- 이 관리자가 볼 수 있는 기록인지: 센터(최종 승인 권한)는 범위 안 전부, 강사는 그룹 입구·직접 입력만
create or replace function api.can_see_activity(me uuid, a activities) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when api.has_perm(me, 'records.final_approve') then a.group_id is null or api.in_scope(me, a.group_id)
                                                        or (select group_scope = 'all' from admin_users where id = me)
    else a.entry_type in ('group', 'manual') and api.in_scope(me, a.group_id)
  end
$$;

create or replace function api.admin_list_activities(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.instructor_approve', 'records.final_approve']);
  page int := greatest(coalesce((args->>'page')::int, 1), 1);
  size int := case when (args->>'page_size')::int in (20, 40, 80) then (args->>'page_size')::int else 20 end;
  r jsonb;
begin
  with f as (
    select a.* from activities a
    where api.can_see_activity(me, a)
      and (args->>'activity_type' is null or a.activity_type = args->>'activity_type')
      and (args->'entry_types' is null or a.entry_type in (select jsonb_array_elements_text(args->'entry_types')))
      and (args->'status' is null or a.status in (select jsonb_array_elements_text(args->'status')))
      and (args->>'from' is null or a.activity_date >= (args->>'from')::date)
      and (args->>'to' is null or a.activity_date <= (args->>'to')::date)
      and (args->'group_ids' is null or jsonb_array_length(args->'group_ids') = 0
           or a.group_id in (select (jsonb_array_elements_text(args->'group_ids'))::uuid))
      and (args->'subgroup_ids' is null or jsonb_array_length(args->'subgroup_ids') = 0
           or a.subgroup_id in (select (jsonb_array_elements_text(args->'subgroup_ids'))::uuid))
      and (not coalesce((args->>'flagged_only')::boolean, false) or cardinality(a.flags) > 0)
  ),
  pg as (select * from f order by f.started_at desc, f.id limit size offset (page - 1) * size)
  select jsonb_build_object(
    'total', (select count(*) from f),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'type', p.activity_type, 'entry_type', p.entry_type, 'date', p.activity_date,
        'started_at', p.started_at, 'ended_at', p.ended_at,
        'group_id', p.group_id, 'group_name', g.name, 'subgroup_name', s.name, 'nickname', m.nickname,
        'male', p.male_count, 'female', p.female_count,
        'distance_m', coalesce(p.distance_m_server, p.distance_m_client),
        'items', n.items, 'weight_kg', n.weight_kg, 'weight_kg_original', p.weight_kg_original,
        'item_name', zi.name, 'points', n.points,
        'photo_count', (select count(*) from activity_photos ph where ph.activity_id = p.id),
        'first_photo_path', (select storage_path from activity_photos ph where ph.activity_id = p.id order by taken_at limit 1),
        'flags', to_jsonb(p.flags), 'status', p.status, 'edited', p.edited, 'reject_reason', p.reject_reason)
        order by p.started_at desc, p.id)
      from pg p
      join api.v_activity_numbers n on n.id = p.id
      left join groups g on g.id = p.group_id
      left join subgroups s on s.id = p.subgroup_id
      left join members m on m.id = p.member_id
      left join zero_recipe_items zi on zi.id = n.zero_item_id), '[]'))
  into r;
  return r;
end $$;

create or replace function api.admin_get_activity(args jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.instructor_approve', 'records.final_approve']);
  a activities;
begin
  select * into a from activities where id = (args->>'activity_id')::uuid;
  if not found or not api.can_see_activity(me, a) then perform api.raise_app('NOT_FOUND', '기록을 찾을 수 없어요'); end if;
  return jsonb_build_object(
    'id', a.id, 'type', a.activity_type, 'entry_type', a.entry_type, 'status', a.status, 'date', a.activity_date,
    'started_at', a.started_at, 'ended_at', a.ended_at, 'flags', to_jsonb(a.flags), 'edited', a.edited,
    'group', (select jsonb_build_object('id', id, 'name', name) from groups where id = a.group_id),
    'subgroup', (select jsonb_build_object('id', id, 'name', name) from subgroups where id = a.subgroup_id),
    'nickname', (select nickname from members where id = a.member_id),
    'male', a.male_count, 'female', a.female_count,
    'distance_m', coalesce(a.distance_m_server, a.distance_m_client), 'route', a.route,
    'weight_kg_original', a.weight_kg_original, 'weight_kg_final', a.weight_kg_final,
    'counts', coalesce((select jsonb_agg(jsonb_build_object('category_id', c.id, 'name', c.name,
                 'original', ac.original_count, 'final', ac.final_count) order by c.sort_order)
               from categories c left join activity_counts ac on ac.category_id = c.id and ac.activity_id = a.id
               where c.is_active or ac.activity_id is not null), '[]'),
    'zero_recipe_item', (select jsonb_build_object('id', id, 'name', name) from zero_recipe_items where id = a.zero_recipe_item_id),
    'zero_recipe_item_final', (select jsonb_build_object('id', id, 'name', name) from zero_recipe_items where id = a.zero_recipe_item_id_final),
    'note', a.note,
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', storage_path, 'taken_at', taken_at) order by taken_at)
               from activity_photos where activity_id = a.id), '[]'),
    'instructor_reviewed', (select jsonb_build_object('name', name, 'at', a.instructor_reviewed_at) from admin_users where id = a.instructor_reviewed_by),
    'final_reviewed', (select jsonb_build_object('name', name, 'at', a.final_reviewed_at) from admin_users where id = a.final_reviewed_by),
    'instructor_reviewed_at', a.instructor_reviewed_at, 'final_reviewed_at', a.final_reviewed_at,
    'reject_reason', a.reject_reason);
end $$;

-- ───────── 승인·반려 ─────────

create or replace function api.ids(args jsonb) returns uuid[]
language sql immutable as $$
  select coalesce(array(select (jsonb_array_elements_text(args->'activity_ids'))::uuid), '{}')
$$;

-- 강사 승인: pending → instructor_approved. 범위 밖·다른 상태는 건너뜀
create or replace function api.admin_instructor_approve(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.instructor_approve']);
  ids uuid[] := api.ids(args);
  done uuid[];
begin
  with u as (
    update activities a set status = 'instructor_approved', instructor_reviewed_by = me, instructor_reviewed_at = now()
    where a.id = any (ids) and a.status = 'pending' and a.entry_type in ('group', 'manual') and api.in_scope(me, a.group_id)
    returning a.id)
  select coalesce(array_agg(id), '{}') into done from u;
  perform api.audit(me, 'records.instructor_approve', 'activity', null, null, jsonb_build_object('ids', done));
  return jsonb_build_object('done', cardinality(done), 'skipped', cardinality(ids) - cardinality(done));
end $$;

-- 강사 승인 취소 (센터가 처리하기 전만)
create or replace function api.admin_instructor_cancel(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := api.require_any(array['records.instructor_approve']);
begin
  update activities a set status = 'pending', instructor_reviewed_by = null, instructor_reviewed_at = null
  where a.id = (args->>'activity_id')::uuid and a.status = 'instructor_approved' and api.in_scope(me, a.group_id);
  if not found then perform api.raise_app('CONFLICT', '이미 센터에서 처리한 기록이에요'); end if;
  perform api.audit(me, 'records.instructor_cancel', 'activity', args->>'activity_id', null, null);
  return jsonb_build_object('done', 1);
end $$;

create or replace function api.admin_final_approve(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.final_approve']);
  ids uuid[] := api.ids(args);
  done uuid[];
begin
  with u as (
    update activities a set status = 'approved', final_reviewed_by = me, final_reviewed_at = now()
    where a.id = any (ids) and a.status in ('pending', 'instructor_approved') and api.can_see_activity(me, a)
    returning a.id)
  select coalesce(array_agg(id), '{}') into done from u;
  perform api.audit(me, 'records.final_approve', 'activity', null, null, jsonb_build_object('ids', done));
  return jsonb_build_object('done', cardinality(done), 'skipped', cardinality(ids) - cardinality(done));
end $$;

-- 반려: 강사는 대기 중인 것만, 센터는 대기·센터 확인 중
create or replace function api.admin_reject(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.instructor_approve', 'records.final_approve']);
  ids uuid[] := api.ids(args);
  reason text := nullif(trim(args->>'reason'), '');
  center boolean := api.has_perm(me, 'records.final_approve');
  done uuid[];
begin
  if reason is null then perform api.raise_app('VALIDATION_FAILED', '반려 사유를 입력해 주세요', 'reason'); end if;
  with u as (
    update activities a set status = 'rejected', reject_reason = reason,
      final_reviewed_by = case when center then me else a.final_reviewed_by end,
      final_reviewed_at = case when center then now() else a.final_reviewed_at end,
      instructor_reviewed_by = case when center then a.instructor_reviewed_by else me end,
      instructor_reviewed_at = case when center then a.instructor_reviewed_at else now() end
    where a.id = any (ids) and api.can_see_activity(me, a)
      and (a.status = 'pending' or (center and a.status = 'instructor_approved'))
    returning a.id)
  select coalesce(array_agg(id), '{}') into done from u;
  perform api.audit(me, 'records.reject', 'activity', null, null, jsonb_build_object('ids', done, 'reason', reason));
  return jsonb_build_object('done', cardinality(done), 'skipped', cardinality(ids) - cardinality(done));
end $$;

-- 되돌리기: 승인·반려 → 대기 (센터만)
create or replace function api.admin_revert(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.final_approve']);
  a activities;
begin
  select * into a from activities where id = (args->>'activity_id')::uuid;
  if not found or not api.can_see_activity(me, a) or a.status not in ('approved', 'rejected') then
    perform api.raise_app('CONFLICT', '되돌릴 수 없는 기록이에요');
  end if;
  update activities set status = 'pending', reject_reason = null, final_reviewed_by = null, final_reviewed_at = null,
    instructor_reviewed_by = null, instructor_reviewed_at = null
  where id = a.id;
  perform api.audit(me, 'records.revert', 'activity', a.id::text, jsonb_build_object('status', a.status),
                    jsonb_build_object('reason', args->>'reason'));
  return jsonb_build_object('done', 1);
end $$;

-- 수정 (원래 값은 그대로 두고 최종 값만). and_approve면 그 사람 단계의 승인까지
create or replace function api.admin_edit_activity(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['records.instructor_approve', 'records.final_approve']);
  center boolean := api.has_perm(me, 'records.final_approve');
  a activities;
  c jsonb;
  w numeric := (args->>'weight_kg')::numeric;
begin
  select * into a from activities where id = (args->>'activity_id')::uuid for update;
  if not found or not api.can_see_activity(me, a) then perform api.raise_app('NOT_FOUND', '기록을 찾을 수 없어요'); end if;
  if not (a.status = 'pending' or (center and a.status = 'instructor_approved')) then
    perform api.raise_app('CONFLICT', '처리가 끝난 기록은 되돌린 뒤 고쳐 주세요');
  end if;

  for c in select * from jsonb_array_elements(coalesce(args->'counts', '[]')) loop
    if (c->>'final_count')::int not between 0 and 9999 then
      perform api.raise_app('VALIDATION_FAILED', '개수는 0~9999예요', 'counts');
    end if;
    insert into activity_counts (activity_id, category_id, original_count, final_count)
    values (a.id, (c->>'category_id')::uuid, 0, (c->>'final_count')::int)
    on conflict (activity_id, category_id) do update set
      final_count = case when excluded.final_count = activity_counts.original_count then null else excluded.final_count end;
  end loop;

  update activities set
    weight_kg_final = case when w is null then weight_kg_final when w = weight_kg_original then null else w end,
    zero_recipe_item_id_final = case when args ? 'zero_recipe_item_id' and (args->>'zero_recipe_item_id')::uuid <> zero_recipe_item_id
                                     then (args->>'zero_recipe_item_id')::uuid
                                     when args ? 'zero_recipe_item_id' then null else zero_recipe_item_id_final end,
    edited = true
  where id = a.id;

  perform api.audit(me, 'records.edit', 'activity', a.id::text, null, args - 'activity_id');

  if coalesce((args->>'and_approve')::boolean, false) then
    if center then
      return api.admin_final_approve(jsonb_build_object('activity_ids', jsonb_build_array(a.id)));
    else
      return api.admin_instructor_approve(jsonb_build_object('activity_ids', jsonb_build_array(a.id)));
    end if;
  end if;
  return jsonb_build_object('done', 1);
end $$;

-- ───────── 숫자 보기 (ADM-02) — 최종 승인만 ─────────

create or replace function api.stats_base(args jsonb, kind text)
returns setof api.v_activity_numbers
language sql stable security definer set search_path = public as $$
  select n.* from api.v_activity_numbers n
  where n.status = 'approved' and n.activity_type = kind
    and (args->>'from' is null or n.activity_date >= (args->>'from')::date)
    and (args->>'to' is null or n.activity_date <= (args->>'to')::date)
    and (args->'group_ids' is null or jsonb_array_length(args->'group_ids') = 0
         or n.group_id in (select (jsonb_array_elements_text(args->'group_ids'))::uuid))
    and (args->'subgroup_ids' is null or jsonb_array_length(args->'subgroup_ids') = 0
         or n.subgroup_id in (select (jsonb_array_elements_text(args->'subgroup_ids'))::uuid))
$$;

create or replace function api.admin_stats_plogging(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.require_any(array['stats.view']);
begin
  return (with n as (select * from api.stats_base(args, 'plogging')),
  a as (select n.*, ac.male_count, ac.female_count, m.gender from n
        join activities ac on ac.id = n.id left join members m on m.id = n.member_id)
  select jsonb_build_object(
    'summary', (select jsonb_build_object(
        'activity_count', count(*),
        'people_male', coalesce(sum(male_count), 0),
        'people_female', coalesce(sum(female_count), 0),
        'unique_members', count(distinct member_id),
        'member_visits', count(member_id),
        'items', coalesce(sum(items), 0), 'weight_kg', coalesce(sum(weight_kg), 0),
        'carbon_kg', round(coalesce(sum(carbon_kg), 0), 3), 'distance_m', coalesce(sum(distance_m), 0)) from a),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category_id', c.id, 'name', c.name, 'items', x.items) order by c.sort_order)
        from categories c join (select ac.category_id, sum(coalesce(ac.final_count, ac.original_count)) items
                                from activity_counts ac join n on n.id = ac.activity_id group by 1) x on x.category_id = c.id), '[]'),
    'by_group', coalesce((select jsonb_agg(jsonb_build_object('group_id', g.id, 'name', g.name,
        'activity_count', x.cnt, 'people', x.people, 'unique_members', x.um, 'items', x.items, 'weight_kg', x.w,
        'subgroups', coalesce((select jsonb_agg(to_jsonb(y) - 'sort_order' order by y.sort_order) from (
                   select s.id, s.name, s.sort_order, count(n2.id) as activity_count,
                          coalesce(sum(n2.people) filter (where n2.entry_type <> 'personal'), 0) + count(distinct n2.member_id) as people,
                          coalesce(sum(n2.items), 0) as items, coalesce(sum(n2.weight_kg), 0) as weight_kg
                   from subgroups s join n n2 on n2.subgroup_id = s.id where s.group_id = g.id
                   group by s.id, s.name, s.sort_order) y), '[]'))
        order by x.w desc)
      from groups g join (select group_id, count(*) cnt,
                                 coalesce(sum(people) filter (where entry_type <> 'personal'), 0) + count(distinct member_id) people,
                                 count(distinct member_id) um, sum(items) items, sum(weight_kg) w
                          from n where group_id is not null group by group_id) x on x.group_id = g.id), '[]')));
end $$;

create or replace function api.admin_stats_monthly(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['stats.view']);
  y int := coalesce((args->>'year')::int, extract(year from now() at time zone 'Asia/Seoul')::int);
  kind text := coalesce(args->>'kind', 'plogging');
begin
  return (with n as (select * from api.stats_base((args - 'from' - 'to') || jsonb_build_object('from', make_date(y - 1, 1, 1), 'to', make_date(y, 12, 31)), kind))
  select jsonb_agg(jsonb_build_object('month', m,
      'activity_count', (select count(*) from n where extract(year from activity_date) = y and extract(month from activity_date) = m),
      'weight_kg', (select coalesce(sum(weight_kg), 0) from n where extract(year from activity_date) = y and extract(month from activity_date) = m),
      'items', (select coalesce(sum(items), 0) from n where extract(year from activity_date) = y and extract(month from activity_date) = m),
      'points', (select coalesce(sum(points), 0) from n where extract(year from activity_date) = y and extract(month from activity_date) = m),
      'last_year_activity_count', (select count(*) from n where extract(year from activity_date) = y - 1 and extract(month from activity_date) = m),
      'last_year_weight_kg', (select coalesce(sum(weight_kg), 0) from n where extract(year from activity_date) = y - 1 and extract(month from activity_date) = m))
    order by m)
  from generate_series(1, 12) m);
end $$;

create or replace function api.admin_stats_zero(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.require_any(array['stats.view']);
begin
  return (with n as (select * from api.stats_base(args, 'zero_recipe'))
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('item_id', i.id, 'name', i.name, 'count', coalesce(x.cnt, 0),
                 'points', coalesce(x.pts, 0), 'carbon_kg', round(coalesce(x.c, 0), 3)) order by i.sort_order)
               from zero_recipe_items i left join (select zero_item_id, count(*) cnt, sum(points) pts, sum(carbon_kg) c
                                                   from n group by 1) x on x.zero_item_id = i.id), '[]'),
    'count', (select count(*) from n),
    'points', (select coalesce(sum(points), 0) from n),
    'carbon_kg', (select round(coalesce(sum(carbon_kg), 0), 3) from n),
    'unique_members', (select count(distinct member_id) from n),
    'mission_count', (select count(*) from n join monthly_missions mm
                      on mm.month = date_trunc('month', n.activity_date)::date and mm.item_id = n.zero_item_id)));
end $$;

-- ───────── 그룹 (ADM-03) ─────────

create or replace function api.admin_list_groups(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.require_any(array['groups.manage', 'schedules.manage', 'schedules.view', 'records.final_approve', 'records.instructor_approve', 'stats.view']);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'aliases', to_jsonb(g.aliases),
      'group_type', g.group_type, 'status', g.status, 'memo', g.memo,
      'activity_count', (select count(*) from activities a where a.group_id = g.id),
      'subgroups', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'sort_order', s.sort_order, 'is_hidden', s.is_hidden)
                    order by s.sort_order, s.name) from subgroups s where s.group_id = g.id), '[]'))
      order by g.status, g.name)
    from groups g
    where (args->>'status' is null or g.status = args->>'status')
      and (args->>'q' is null or g.search_text like '%' || lower(args->>'q') || '%')
      and api.in_scope(me, g.id)), '[]');
end $$;

create or replace function api.admin_upsert_group(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['groups.manage']);
  gid uuid := (args->>'id')::uuid;
  b jsonb;
  s jsonb;
  i int := 0;
begin
  if coalesce(trim(args->>'name'), '') = '' then perform api.raise_app('VALIDATION_FAILED', '그룹 이름을 입력해 주세요', 'name'); end if;
  if gid is null then
    insert into groups (name, aliases, group_type, status, memo)
    values (trim(args->>'name'), coalesce(array(select jsonb_array_elements_text(args->'aliases')), '{}'),
            coalesce(args->>'group_type', 'etc'), coalesce(args->>'status', 'active'), args->>'memo')
    returning id into gid;
    for s in select * from jsonb_array_elements(coalesce(args->'subgroups', '[]')) loop
      i := i + 1;
      insert into subgroups (group_id, name, sort_order) values (gid, trim(s->>'name'), coalesce((s->>'sort_order')::int, i));
    end loop;
    perform api.audit(me, 'groups.create', 'group', gid::text, null, args);
  else
    select to_jsonb(g) into b from groups g where id = gid;
    update groups set name = trim(args->>'name'),
      aliases = coalesce(array(select jsonb_array_elements_text(args->'aliases')), aliases),
      group_type = coalesce(args->>'group_type', group_type), status = coalesce(args->>'status', status),
      memo = args->>'memo'
    where id = gid;
    perform api.audit(me, 'groups.update', 'group', gid::text, b, args);
  end if;
  return jsonb_build_object('id', gid);
exception when unique_violation then
  perform api.raise_app('VALIDATION_FAILED', '같은 이름이 이미 있어요', 'name');
end $$;

create or replace function api.admin_add_subgroups(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['groups.manage']);
  gid uuid := (args->>'group_id')::uuid;
  n text;
  base int := coalesce((select max(sort_order) from subgroups where group_id = gid), 0);
begin
  for n in select trim(x) from jsonb_array_elements_text(args->'names') x where trim(x) <> '' loop
    base := base + 1;
    insert into subgroups (group_id, name, sort_order) values (gid, n, base)
    on conflict (group_id, name) do update set is_hidden = false;
  end loop;
  perform api.audit(me, 'groups.add_subgroups', 'group', gid::text, null, args);
  return jsonb_build_object('done', true);
end $$;

-- 기록이 있으면 숨김, 없으면 삭제
create or replace function api.admin_remove_subgroup(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['groups.manage']);
  sid uuid := (args->>'subgroup_id')::uuid;
  res text;
begin
  if exists (select 1 from activities where subgroup_id = sid) or exists (select 1 from schedules where subgroup_id = sid) then
    update subgroups set is_hidden = true where id = sid; res := 'hidden';
  else
    delete from subgroups where id = sid; res := 'deleted';
  end if;
  perform api.audit(me, 'groups.remove_subgroup', 'subgroup', sid::text, null, jsonb_build_object('result', res));
  return jsonb_build_object('result', res);
end $$;

create or replace function api.admin_restore_subgroup(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := api.require_any(array['groups.manage']);
begin
  update subgroups set is_hidden = false where id = (args->>'subgroup_id')::uuid;
  perform api.audit(me, 'groups.restore_subgroup', 'subgroup', args->>'subgroup_id', null, null);
  return jsonb_build_object('done', true);
end $$;

-- ───────── 일정 (ADM-04, INS-02) ─────────

create or replace function api.admin_list_schedules(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['schedules.view', 'schedules.manage']);
  mine_only boolean := not api.has_perm(me, 'schedules.manage');
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'date', s.date, 'start_time', to_char(s.start_time, 'HH24:MI'), 'end_time', to_char(s.end_time, 'HH24:MI'),
      'group_id', s.group_id, 'group_name', g.name, 'subgroup_id', s.subgroup_id, 'subgroup_name', sg.name,
      'place', s.place, 'memo', s.memo, 'instructor_id', s.instructor_id, 'instructor_name', au.name,
      'record_count', (select count(*) from activities a where a.schedule_id = s.id),
      'pending_count', (select count(*) from activities a where a.schedule_id = s.id and a.status = 'pending'),
      'center_count', (select count(*) from activities a where a.schedule_id = s.id and a.status = 'instructor_approved'))
      order by s.date, s.start_time, g.name)
    from schedules s join groups g on g.id = s.group_id
    left join subgroups sg on sg.id = s.subgroup_id left join admin_users au on au.id = s.instructor_id
    where (args->>'from' is null or s.date >= (args->>'from')::date)
      and (args->>'to' is null or s.date <= (args->>'to')::date)
      and (not mine_only or s.instructor_id = me)
      and (args->>'instructor_id' is null or s.instructor_id = (args->>'instructor_id')::uuid)
      and (args->'group_ids' is null or jsonb_array_length(args->'group_ids') = 0
           or s.group_id in (select (jsonb_array_elements_text(args->'group_ids'))::uuid))), '[]');
end $$;

create or replace function api.admin_upsert_schedule(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['schedules.manage']);
  sid uuid := (args->>'id')::uuid;
  b jsonb;
begin
  if args->>'date' is null or args->>'start_time' is null or args->>'end_time' is null or args->>'group_id' is null then
    perform api.raise_app('VALIDATION_FAILED', '날짜, 시간, 그룹을 입력해 주세요');
  end if;
  if (args->>'end_time')::time <= (args->>'start_time')::time then
    perform api.raise_app('VALIDATION_FAILED', '끝나는 시간이 시작보다 빨라요', 'end_time');
  end if;
  if sid is null then
    insert into schedules (date, start_time, end_time, group_id, subgroup_id, place, instructor_id, memo, created_by)
    values ((args->>'date')::date, (args->>'start_time')::time, (args->>'end_time')::time, (args->>'group_id')::uuid,
            nullif(args->>'subgroup_id', '')::uuid, nullif(args->>'place', ''), nullif(args->>'instructor_id', '')::uuid,
            nullif(args->>'memo', ''), me)
    returning id into sid;
    perform api.audit(me, 'schedules.create', 'schedule', sid::text, null, args);
  else
    select to_jsonb(s) into b from schedules s where id = sid;
    update schedules set date = (args->>'date')::date, start_time = (args->>'start_time')::time, end_time = (args->>'end_time')::time,
      group_id = (args->>'group_id')::uuid, subgroup_id = nullif(args->>'subgroup_id', '')::uuid, place = nullif(args->>'place', ''),
      instructor_id = nullif(args->>'instructor_id', '')::uuid, memo = nullif(args->>'memo', '')
    where id = sid;
    perform api.audit(me, 'schedules.update', 'schedule', sid::text, b, args);
  end if;
  return jsonb_build_object('id', sid);
end $$;

create or replace function api.admin_delete_schedule(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['schedules.manage']);
  b jsonb;
begin
  select to_jsonb(s) into b from schedules s where id = (args->>'id')::uuid;
  delete from schedules where id = (args->>'id')::uuid; -- 연결된 기록은 연결만 끊김 (on delete set null)
  perform api.audit(me, 'schedules.delete', 'schedule', args->>'id', b, null);
  return jsonb_build_object('done', true);
end $$;

-- 일정에 고를 강사 목록
create or replace function api.admin_list_accounts(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.require_any(array['schedules.manage', 'accounts.manage']);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'email', a.email, 'template', t.name,
      'is_active', a.is_active, 'group_scope', a.group_scope, 'group_ids', to_jsonb(a.group_ids)) order by t.name, a.name)
    from admin_users a join permission_templates t on t.id = a.template_id), '[]');
end $$;

-- ───────── 설정 (ADM-07) ─────────

create or replace function api.admin_get_config(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  return jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name, 'sort_order', c.sort_order,
        'is_wide', c.is_wide, 'is_active', c.is_active, 'carbon_kg_per_item', api.category_value_at(c.id, today),
        'used', exists (select 1 from activity_counts ac where ac.category_id = c.id)) order by c.is_active desc, c.sort_order)
      from categories c), '[]'),
    'zero_items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'name', i.name, 'sort_order', i.sort_order,
        'is_active', i.is_active, 'guide_text', i.guide_text, 'daily_limit', i.daily_limit,
        'points', (api.zero_item_value_at(i.id, today)).points, 'carbon_kg', (api.zero_item_value_at(i.id, today)).carbon_kg)
        order by i.is_active desc, i.sort_order)
      from zero_recipe_items i), '[]'),
    'missions', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'item_id', m.item_id,
        'item_name', i.name, 'title', m.title, 'bonus_points', m.bonus_points) order by m.month desc)
      from monthly_missions m join zero_recipe_items i on i.id = m.item_id), '[]'),
    'settings', coalesce((select jsonb_object_agg(key, value) from api.v_settings_current), '{}'));
end $$;

create or replace function api.admin_upsert_category(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  cid uuid := (args->>'id')::uuid;
  nm text := trim(args->>'name');
begin
  if nm is null or char_length(nm) not between 1 and 6 then perform api.raise_app('VALIDATION_FAILED', '이름은 1~6자예요', 'name'); end if;
  if cid is null then
    insert into categories (code, name, sort_order, is_wide, is_active)
    values (coalesce(nullif(args->>'code', ''), 'c' || substr(md5(random()::text), 1, 8)), nm,
            coalesce((args->>'sort_order')::int, (select coalesce(max(sort_order), 0) + 1 from categories)),
            coalesce((args->>'is_wide')::boolean, false), coalesce((args->>'is_active')::boolean, true))
    returning id into cid;
    insert into category_values (category_id, effective_from, carbon_kg_per_item, created_by)
    values (cid, date '2000-01-01', coalesce((args->>'carbon_kg_per_item')::numeric, 0), me);
    perform api.audit(me, 'settings.category_create', 'category', cid::text, null, args);
  else
    update categories set name = nm, is_wide = coalesce((args->>'is_wide')::boolean, is_wide),
      is_active = coalesce((args->>'is_active')::boolean, is_active), sort_order = coalesce((args->>'sort_order')::int, sort_order)
    where id = cid;
    perform api.audit(me, 'settings.category_update', 'category', cid::text, null, args);
  end if;
  return jsonb_build_object('id', cid);
exception when check_violation then
  perform api.raise_app('VALIDATION_FAILED', '사용 중인 쓰레기 종류는 8개까지예요', 'is_active');
end $$;

-- 계수 변경: 적용일부터 (지난 기록은 그 날짜의 값으로 계산됨)
create or replace function api.admin_set_category_value(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  d date := coalesce((args->>'effective_from')::date, (now() at time zone 'Asia/Seoul')::date);
begin
  insert into category_values (category_id, effective_from, carbon_kg_per_item, created_by)
  values ((args->>'category_id')::uuid, d, (args->>'carbon_kg_per_item')::numeric, me)
  on conflict (category_id, effective_from) do update set carbon_kg_per_item = excluded.carbon_kg_per_item, created_by = me;
  perform api.audit(me, 'settings.category_value', 'category', args->>'category_id', null, args);
  return jsonb_build_object('done', true);
end $$;

create or replace function api.admin_reorder_categories(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := api.require_any(array['settings.manage']);
begin
  update categories c set sort_order = x.ord
  from (select (v)::uuid id, ordinality::int ord from jsonb_array_elements_text(args->'ids') with ordinality v) x where c.id = x.id;
  perform api.audit(me, 'settings.category_reorder', 'category', null, null, args);
  return jsonb_build_object('done', true);
end $$;

create or replace function api.admin_upsert_zero_item(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  iid uuid := (args->>'id')::uuid;
begin
  if coalesce(trim(args->>'name'), '') = '' then perform api.raise_app('VALIDATION_FAILED', '항목 이름을 입력해 주세요', 'name'); end if;
  if iid is null then
    insert into zero_recipe_items (code, name, sort_order, is_active, guide_text, daily_limit)
    values (coalesce(nullif(args->>'code', ''), 'z' || substr(md5(random()::text), 1, 8)), trim(args->>'name'),
            coalesce((args->>'sort_order')::int, (select coalesce(max(sort_order), 0) + 1 from zero_recipe_items)),
            coalesce((args->>'is_active')::boolean, true), coalesce(args->>'guide_text', ''), nullif(args->>'daily_limit', '')::int)
    returning id into iid;
    insert into zero_recipe_item_values (item_id, effective_from, points, carbon_kg, created_by)
    values (iid, date '2000-01-01', coalesce((args->>'points')::int, 0), coalesce((args->>'carbon_kg')::numeric, 0), me);
    perform api.audit(me, 'settings.zero_item_create', 'zero_item', iid::text, null, args);
  else
    update zero_recipe_items set name = trim(args->>'name'), is_active = coalesce((args->>'is_active')::boolean, is_active),
      guide_text = coalesce(args->>'guide_text', guide_text),
      daily_limit = case when args ? 'daily_limit' then nullif(args->>'daily_limit', '')::int else daily_limit end
    where id = iid;
    perform api.audit(me, 'settings.zero_item_update', 'zero_item', iid::text, null, args);
  end if;
  return jsonb_build_object('id', iid);
end $$;

create or replace function api.admin_set_zero_item_value(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  d date := coalesce((args->>'effective_from')::date, (now() at time zone 'Asia/Seoul')::date);
begin
  insert into zero_recipe_item_values (item_id, effective_from, points, carbon_kg, created_by)
  values ((args->>'item_id')::uuid, d, (args->>'points')::int, (args->>'carbon_kg')::numeric, me)
  on conflict (item_id, effective_from) do update set points = excluded.points, carbon_kg = excluded.carbon_kg, created_by = me;
  perform api.audit(me, 'settings.zero_item_value', 'zero_item', args->>'item_id', null, args);
  return jsonb_build_object('done', true);
end $$;

create or replace function api.admin_set_mission(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  m date := to_date(args->>'month', 'YYYY-MM');
begin
  if args->>'item_id' is null then
    delete from monthly_missions where month = m;
  else
    insert into monthly_missions (month, item_id, title, bonus_points, created_by)
    values (m, (args->>'item_id')::uuid, coalesce(nullif(trim(args->>'title'), ''), to_char(m, 'FMMM') || '월 미션'),
            coalesce((args->>'bonus_points')::int, 0), me)
    on conflict (month) do update set item_id = excluded.item_id, title = excluded.title, bonus_points = excluded.bonus_points;
  end if;
  perform api.audit(me, 'settings.mission', 'mission', args->>'month', null, args);
  return jsonb_build_object('done', true);
end $$;

-- 허용한 설정 키만 바꿀 수 있다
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
  if k = 'photo.guide_mode' and v #>> '{}' not in ('bag', 'scale') then
    perform api.raise_app('VALIDATION_FAILED', '잘못된 값이에요', 'value');
  end if;
  insert into settings (key, value, effective_from, created_by)
  values (k, v, coalesce((args->>'effective_from')::date, (now() at time zone 'Asia/Seoul')::date), me);
  perform api.audit(me, 'settings.set', 'setting', k, null, v);
  return jsonb_build_object('done', true);
end $$;

-- ───────── 순위 사이트 (Public API §4) ─────────

create or replace function api.public_ranking(args jsonb default '{}') returns jsonb
language sql stable security definer set search_path = public as $$
  select api.ranking(coalesce(args->>'kind', 'plogging'), coalesce(args->>'scope', 'group'), (args->>'group_id')::uuid,
                     coalesce(args->>'period', 'month'), args->>'month', (args->>'year')::int)
$$;

create or replace function api.public_groups(args jsonb default '{}') returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
           'subgroups', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort_order)
                                  from subgroups s where s.group_id = g.id and not s.is_hidden), '[]')) order by g.name), '[]')
  from groups g where g.status = 'active'
$$;

-- ───────── 권한: 관리자 웹은 로그인(authenticated)으로 admin_* 만, 순위 사이트(anon)는 public_* 만 ─────────

grant usage on schema api to anon, authenticated;
revoke execute on all functions in schema api from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' and (p.proname like 'admin\_%' or p.proname like 'public\_%') loop
    execute format('grant execute on function %s to authenticated', f.sig);
    if f.proname like 'public\_%' then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;

-- 관리자는 사진을 볼 수 있다 (비공개 버킷, 만료 링크로만). Supabase 전용: 다른 저장소로 옮기면 서명 URL 함수로 대신
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    execute 'drop policy if exists admins_read_photos on storage.objects';
    execute $p$create policy admins_read_photos on storage.objects for select to authenticated
             using (bucket_id = 'photos' and api.current_admin_id() is not null)$p$;
  end if;
end $$;
grant execute on function api.current_admin_id() to authenticated;
