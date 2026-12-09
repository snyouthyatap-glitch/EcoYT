-- 관리자 웹 수정 목록 2, 3: 설정 항목 삭제, 그룹 요약 통계, 그룹별 회원 수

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
        'points', (api.zero_item_value_at(i.id, today)).points,
        'used', exists (select 1 from activities a where i.id in (a.zero_recipe_item_id, a.zero_recipe_item_id_final))
             or exists (select 1 from monthly_missions mm where mm.item_id = i.id), 'carbon_kg', (api.zero_item_value_at(i.id, today)).carbon_kg)
        order by i.is_active desc, i.sort_order)
      from zero_recipe_items i), '[]'),
    'missions', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'item_id', m.item_id,
        'item_name', i.name, 'title', m.title, 'bonus_points', m.bonus_points) order by m.month desc)
      from monthly_missions m join zero_recipe_items i on i.id = m.item_id), '[]'),
    'settings', coalesce((select jsonb_object_agg(key, value) from api.v_settings_current), '{}'));
end $$;

create or replace function api.admin_list_groups(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.require_any(array['groups.manage', 'schedules.manage', 'schedules.view', 'records.final_approve', 'records.instructor_approve', 'stats.view']);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'aliases', to_jsonb(g.aliases),
      'group_type', g.group_type, 'status', g.status, 'memo', g.memo,
      'activity_count', (select count(*) from activities a where a.group_id = g.id),
      'member_count', (select count(*) from member_groups mg join members m on m.id = mg.member_id
                       where mg.group_id = g.id and mg.left_at is null and m.status = 'active'),
      'subgroups', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'sort_order', s.sort_order, 'is_hidden', s.is_hidden)
                    order by s.sort_order, s.name) from subgroups s where s.group_id = g.id), '[]'))
      order by g.status, g.name)
    from groups g
    where (args->>'status' is null or g.status = args->>'status')
      and (args->>'q' is null or g.search_text like '%' || lower(args->>'q') || '%')
      and api.in_scope(me, g.id)), '[]');
end $$;

-- 그룹 화면 위쪽 요약: 그룹 수, 하위 그룹 수, 회원 수 (내 범위 안)
create or replace function api.admin_group_summary(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := api.require_any(array['groups.manage']);
begin
  return (select jsonb_build_object(
    'group_count', count(*) filter (where g.status = 'active'),
    'closed_count', count(*) filter (where g.status = 'closed'),
    'subgroup_count', (select count(*) from subgroups s join groups g2 on g2.id = s.group_id
                       where not s.is_hidden and g2.status = 'active' and api.in_scope(me, g2.id)),
    'member_count', (select count(distinct mg.member_id) from member_groups mg join members m on m.id = mg.member_id
                     where mg.left_at is null and m.status = 'active' and api.in_scope(me, mg.group_id)),
    'all_member_count', (select count(*) from members m where m.status = 'active'))
    from groups g where api.in_scope(me, g.id));
end $$;

-- 쓰레기 종류 지우기: 기록에 쓰인 적 있으면 지울 수 없다(지난 숫자가 깨지므로). 대신 쉬는 중으로
create or replace function api.admin_delete_category(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  cid uuid := (args->>'id')::uuid;
  old jsonb;
begin
  select to_jsonb(c) into old from categories c where c.id = cid;
  if old is null then perform api.raise_app('NOT_FOUND', '없는 쓰레기 종류예요'); end if;
  if exists (select 1 from activity_counts where category_id = cid) then
    perform api.raise_app('IN_USE', '기록에 쓰인 종류라 지울 수 없어요. 대신 쉬는 중으로 바꿔 주세요');
  end if;
  delete from category_values where category_id = cid;
  delete from categories where id = cid;
  perform api.audit(me, 'settings.category_delete', 'category', cid::text, old, null);
  return jsonb_build_object('done', true);
end $$;

-- 제로 레시피 항목 지우기: 기록이나 미션에 쓰였으면 지울 수 없다
create or replace function api.admin_delete_zero_item(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['settings.manage']);
  iid uuid := (args->>'id')::uuid;
  old jsonb;
begin
  select to_jsonb(i) into old from zero_recipe_items i where i.id = iid;
  if old is null then perform api.raise_app('NOT_FOUND', '없는 항목이에요'); end if;
  if exists (select 1 from activities where iid in (zero_recipe_item_id, zero_recipe_item_id_final)) then
    perform api.raise_app('IN_USE', '기록에 쓰인 항목이라 지울 수 없어요. 대신 쉬는 중으로 바꿔 주세요');
  end if;
  if exists (select 1 from monthly_missions where item_id = iid) then
    perform api.raise_app('IN_USE', '이달의 미션에 쓰인 항목이에요. 미션을 먼저 지워 주세요');
  end if;
  delete from zero_recipe_item_values where item_id = iid;
  delete from zero_recipe_items where id = iid;
  perform api.audit(me, 'settings.zero_item_delete', 'zero_recipe_item', iid::text, old, null);
  return jsonb_build_object('done', true);
end $$;

revoke execute on function api.admin_group_summary(jsonb), api.admin_delete_category(jsonb), api.admin_delete_zero_item(jsonb) from public, anon;
grant execute on function api.admin_group_summary(jsonb), api.admin_delete_category(jsonb), api.admin_delete_zero_item(jsonb),
  api.admin_get_config(jsonb), api.admin_list_groups(jsonb) to authenticated;
