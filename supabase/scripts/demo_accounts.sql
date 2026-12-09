-- 시연용 관리자 계정 연결. 로그인 계정(auth.users)은 먼저 만든다:
--   Supabase 대시보드 → Authentication → Users → Add user → Create new user (Auto Confirm 체크)
-- 아이디@jigurobge.app 형식(관리자 웹은 아이디만 입력). 여러 번 실행해도 된다.
-- 총관리자 1, 강사 2: 강사1 = 야탑초·하늘중, 강사2 = 동아리·새싹·가족봉사단. 일정 담당 강사도 연결한다.
insert into admin_users (id, email, name, template_id, group_scope, group_ids)
select u.id, u.email, x.name, t.id, x.scope,
       coalesce((select array_agg(g.id) from groups g where g.name = any (x.groups)), '{}')
from (values
  ('center@jigurobge.app',   '센터 관리자', '총관리자', 'all',      '{}'::text[]),
  ('teacher1@jigurobge.app', '김지구 강사', '강사',     'selected', array['야탑초등학교', '하늘중학교']),
  ('teacher2@jigurobge.app', '이초록 강사', '강사',     'selected', array['야탑유스센터 동아리', '새싹지역아동센터', '탄천가족봉사단'])
) as x(email, name, tpl, scope, groups)
join auth.users u on lower(u.email) = lower(x.email)
join permission_templates t on t.name = x.tpl
on conflict (id) do update set name = excluded.name, template_id = excluded.template_id,
  group_scope = excluded.group_scope, group_ids = excluded.group_ids, is_active = true;

update schedules s set instructor_id = a.id
from admin_users a join permission_templates t on t.id = a.template_id
where t.name = '강사' and s.group_id = any (a.group_ids) and s.instructor_id is null;

select a.email, a.name, a.group_scope, cardinality(a.group_ids) as groups,
       (select count(*) from schedules s where s.instructor_id = a.id) as schedules
from admin_users a order by a.email;
