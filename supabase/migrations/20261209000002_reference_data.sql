-- 지구롭게: 운영에도 필요한 초기값 (쓰레기 종류, 제로 레시피 항목, 권한 묶음, 설정)
-- 값의 근거는 docs/01_기능명세서.md §7.1. 모두 관리자 화면에서 바꿀 수 있다.

insert into categories (code, name, sort_order, is_wide) values
  ('cigarette', '꽁초',       1, false),
  ('can',       '캔',         2, false),
  ('plastic',   '플라스틱',   3, false),
  ('vinyl',     '비닐',       4, false),
  ('general',   '일반쓰레기', 5, true);

-- 1개당 탄소저감량 (임시). 1개 무게 × 재질별 원단위 저감량(매립기준)
-- 출처: 이남훈·박진규, 「포장재 폐기물 재활용을 통한 온실가스 감축 효과 분석」, 2016. 8., p.61, 64
insert into category_values (category_id, effective_from, carbon_kg_per_item)
select id, date '2026-01-01', v from categories
join (values ('cigarette', 0), ('can', 0.13), ('plastic', 0.018), ('vinyl', 0.0055), ('general', 0)) as x(code, v)
  using (code);

insert into zero_recipe_items (code, name, sort_order, guide_text) values
  ('tumbler', '텀블러 사용',   1, '텀블러에 음료를 담은 모습을 찍어 주세요'),
  ('transit', '대중교통 이용', 2, '버스나 지하철에 탄 발을 찍어 주세요');

insert into zero_recipe_item_values (item_id, effective_from, points, carbon_kg)
select id, date '2026-01-01', p, c from zero_recipe_items
join (values ('tumbler', 10, 0.011), ('transit', 15, 0.5)) as x(code, p, c) using (code);

insert into permission_templates (name, permissions, is_builtin) values
  ('총관리자', array[
    'records.instructor_approve','records.final_approve','records.manual_create',
    'schedules.view','schedules.manage','stats.view','exports.download','groups.manage',
    'members.manage','settings.manage','accounts.manage','audit.view'], true),
  ('강사', array['records.instructor_approve','schedules.view'], true);

insert into settings (key, value, effective_from) values
  ('photo.required_on_end',      'true',  date '2026-01-01'),
  ('photo.guide_mode',           '"bag"', date '2026-01-01'),
  ('activity.max_per_gender',    '30',    date '2026-01-01'),
  ('activity.max_hours',         '6',     date '2026-01-01'),
  ('weight.max_kg',              '99.99', date '2026-01-01'),
  ('flag.min_minutes',           '5',     date '2026-01-01'),
  ('flag.max_items_per_minute',  '20',    date '2026-01-01'),
  ('flag.weight_per_item_g',     '{"min": 1, "max": 500}', date '2026-01-01'),
  ('carbon.walk_per_km',         '0',     date '2026-01-01'),
  ('comparison.items', '[{"unit_kg": 0.08, "text": "페트병 {n}개 만들 때 나오는 탄소만큼"}, {"unit_kg": 6.6, "text": "소나무 {n}그루가 1년 동안 흡수하는 만큼"}]', date '2026-01-01'),
  ('ranking.mask_names',         'false', date '2026-01-01'),
  ('app.min_version',            '{"android": "0.1.0", "ios": "0.1.0", "force": false}', date '2026-01-01'),
  ('consent.version',            '"2026-12"', date '2026-01-01'),
  ('consent.group_version',      '"2026-12-group"', date '2026-01-01'),
  ('retention.inactive_months',  '36',    date '2026-01-01'),
  ('member.guardian_consent_age','14',    date '2026-01-01');
