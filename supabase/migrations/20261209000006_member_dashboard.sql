-- 수정 목록 13: 개인 첫 화면 대시보드. 이번 달 숫자는 반려만 빼고 센다(확인 중 포함). 탄소 누적과 순위는 승인된 것만
create or replace function api.app_member_dashboard(mid uuid) returns jsonb
language sql stable as $$
  with d as (select date_trunc('month', (now() at time zone 'Asia/Seoul'))::date as m_from),
  mine as (
    select n.* from api.v_activity_numbers n, d
    where n.member_id = mid and n.status <> 'rejected' and n.activity_date >= d.m_from
  ),
  mission as (
    select mm.item_id, mm.title, mm.bonus_points from monthly_missions mm, d where mm.month = d.m_from
  ),
  rk as (
    select (r->>'rank')::int as rank, (select jsonb_array_length(api.ranking('plogging', 'member', null, 'month', null, null)->'rows')) as total
    from jsonb_array_elements(api.ranking('plogging', 'member', null, 'month', null, null)->'rows') r
    where r->>'id' = mid::text
  )
  select jsonb_build_object(
    'month', to_char((select m_from from d), 'YYYY-MM'),
    'plogging', (select jsonb_build_object('count', count(*), 'items', coalesce(sum(items), 0), 'weight_kg', round(coalesce(sum(weight_kg), 0), 2))
                 from mine where activity_type = 'plogging'),
    'zero_recipe', (select jsonb_build_object('count', count(*), 'points', coalesce(sum(points), 0))
                    from mine where activity_type = 'zero_recipe'),
    'carbon_total_kg', (select round(coalesce(sum(carbon_kg), 0), 2) from api.v_activity_numbers where member_id = mid and status = 'approved'),
    'mission', (select jsonb_build_object('title', mi.title, 'bonus_points', mi.bonus_points,
                  'done', exists (select 1 from mine where activity_type = 'zero_recipe' and zero_item_id = mi.item_id)) from mission mi),
    'rank', (select jsonb_build_object('rank', rank, 'total', total) from rk),
    'status', (select jsonb_build_object(
                 'pending', count(*) filter (where status in ('pending', 'instructor_approved')),
                 'rejected', count(*) filter (where status = 'rejected' and activity_date >= (select m_from from d) - 30))
               from activities where member_id = mid))
$$;
