-- 수정목록 20번: 그룹 삭제 (기록이 없으면 지우고, 있으면 기록을 지키려고 '종료'로 숨김)
-- 전체 오류 점검 남은 것: 그룹 범위가 '선택'인 관리자 계정이 범위 밖 그룹·일정·통계를 다루지 못하게

-- 범위 확인: 그룹이 있으면 그 그룹이 범위 안인지, 개인 기록처럼 그룹이 없으면 전체 범위 계정만
create or replace function api.scope_ok(me uuid, gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when gid is null
              then coalesce((select group_scope = 'all' from admin_users where id = me), false)
              else api.in_scope(me, gid) end
$$;

create or replace function api.require_scope(me uuid, gid uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if gid is not null and not api.in_scope(me, gid) then
    perform api.raise_app('FORBIDDEN', '맡은 그룹이 아니에요');
  end if;
end $$;

create or replace function api.admin_delete_group(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['groups.manage']);
  gid uuid := (args->>'group_id')::uuid;
  b jsonb;
  res text;
begin
  select to_jsonb(g) into b from groups g where id = gid;
  if b is null then perform api.raise_app('NOT_FOUND', '그룹을 찾지 못했어요'); end if;
  perform api.require_scope(me, gid);
  if exists (select 1 from activities where group_id = gid) then
    update groups set status = 'closed', updated_at = now() where id = gid;
    res := 'hidden';
  else
    delete from schedules where group_id = gid;
    delete from member_groups where group_id = gid;
    delete from subgroups where group_id = gid;
    update admin_users set group_ids = array_remove(group_ids, gid) where gid = any (group_ids);
    delete from groups where id = gid;
    res := 'deleted';
  end if;
  perform api.audit(me, 'groups.delete', 'group', gid::text, b, jsonb_build_object('result', res));
  return jsonb_build_object('result', res);
end $$;

-- 통계: 범위 안 그룹의 기록만 (개인 기록은 전체 범위 계정만)
create or replace function api.stats_base(args jsonb, kind text)
returns setof api.v_activity_numbers
language sql stable security definer set search_path = public as $$
  select n.* from api.v_activity_numbers n
  where n.status = 'approved' and n.activity_type = kind
    and api.scope_ok(api.current_admin_id(), n.group_id)
    and (args->>'from' is null or n.activity_date >= (args->>'from')::date)
    and (args->>'to' is null or n.activity_date <= (args->>'to')::date)
    and (args->'group_ids' is null or jsonb_array_length(args->'group_ids') = 0
         or n.group_id in (select (jsonb_array_elements_text(args->'group_ids'))::uuid))
    and (args->'subgroup_ids' is null or jsonb_array_length(args->'subgroup_ids') = 0
         or n.subgroup_id in (select (jsonb_array_elements_text(args->'subgroup_ids'))::uuid))
$$;

-- 그룹 수정·반 추가/빼기/되살리기: 범위 확인을 앞에 붙인다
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
    if not api.scope_ok(me, null) then perform api.raise_app('FORBIDDEN', '그룹을 새로 만들 권한이 없어요'); end if;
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
    perform api.require_scope(me, gid);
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
  perform api.require_scope(me, gid);
  for n in select trim(x) from jsonb_array_elements_text(args->'names') x where trim(x) <> '' loop
    base := base + 1;
    insert into subgroups (group_id, name, sort_order) values (gid, n, base)
    on conflict (group_id, name) do update set is_hidden = false;
  end loop;
  perform api.audit(me, 'groups.add_subgroups', 'group', gid::text, null, args);
  return jsonb_build_object('done', true);
end $$;

create or replace function api.admin_remove_subgroup(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['groups.manage']);
  sid uuid := (args->>'subgroup_id')::uuid;
  res text;
begin
  perform api.require_scope(me, (select group_id from subgroups where id = sid));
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
  perform api.require_scope(me, (select group_id from subgroups where id = (args->>'subgroup_id')::uuid));
  update subgroups set is_hidden = false where id = (args->>'subgroup_id')::uuid;
  perform api.audit(me, 'groups.restore_subgroup', 'subgroup', args->>'subgroup_id', null, null);
  return jsonb_build_object('done', true);
end $$;

-- 일정: 목록은 범위 안 그룹만, 만들기·고치기·지우기도 범위 안에서만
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
      and (s.instructor_id = me or api.in_scope(me, s.group_id))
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
  perform api.require_scope(me, (args->>'group_id')::uuid);
  if nullif(args->>'subgroup_id', '') is not null and not exists (
      select 1 from subgroups where id = (args->>'subgroup_id')::uuid and group_id = (args->>'group_id')::uuid) then
    perform api.raise_app('VALIDATION_FAILED', '반·팀이 그 그룹에 없어요', 'subgroup_id');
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
    if b is null then perform api.raise_app('NOT_FOUND', '일정을 찾지 못했어요'); end if;
    perform api.require_scope(me, (b->>'group_id')::uuid);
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
  if b is null then return jsonb_build_object('done', true); end if;
  perform api.require_scope(me, (b->>'group_id')::uuid);
  delete from schedules where id = (args->>'id')::uuid; -- 연결된 기록은 연결만 끊김 (on delete set null)
  perform api.audit(me, 'schedules.delete', 'schedule', args->>'id', b, null);
  return jsonb_build_object('done', true);
end $$;

revoke execute on function api.scope_ok(uuid, uuid), api.require_scope(uuid, uuid) from public, anon, authenticated;
revoke execute on function api.admin_delete_group(jsonb) from public, anon;
grant execute on function api.admin_delete_group(jsonb) to authenticated;
