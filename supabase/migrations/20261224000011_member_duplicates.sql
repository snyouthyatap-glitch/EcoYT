-- 전체 오류 점검 남은 것: 같은 연락처 안에서 닉네임이 겹치면 로그인할 때 고를 수 없으므로 막는다.
-- 정보 수정(PATCH)에서도 같은 사람이 두 번 가입한 상태가 되지 않게 확인한다.

create or replace function api.app_signup(p jsonb, th text) returns jsonb
language plpgsql as $$
declare
  mid uuid;
  bd date := (p->>'birth_date')::date;
  gid uuid := nullif(p->>'group_id', '')::uuid;
begin
  if p->>'consent_version' is distinct from (api.setting('consent.version') #>> '{}') then
    perform api.raise_app('VALIDATION_FAILED', '동의 내용이 바뀌었어요. 다시 확인해 주세요', 'consent_version');
  end if;
  if bd > (now() at time zone 'Asia/Seoul')::date or bd < date '1900-01-01' then
    perform api.raise_app('VALIDATION_FAILED', '생년월일을 확인해 주세요', 'birth_date');
  end if;
  perform api.check_group_for_member(gid);
  if exists (select 1 from members where status = 'active' and phone = p->>'phone'
             and real_name = trim(p->>'name') and birth_date = bd) then
    perform api.raise_app('ALREADY_MEMBER', '이미 가입했어요. 로그인해 주세요', 'phone');
  end if;
  if exists (select 1 from members where status = 'active' and phone = p->>'phone' and nickname = trim(p->>'nickname')) then
    perform api.raise_app('VALIDATION_FAILED', '같은 연락처를 쓰는 사람 중에 같은 닉네임이 있어요. 다른 닉네임을 써 주세요', 'nickname');
  end if;
  insert into members (nickname, gender, birth_year, birth_date, real_name, phone, phone_owner, password_hash,
                       consent_version, last_seen_at)
  values (trim(p->>'nickname'), p->>'gender', extract(year from bd)::int, bd, trim(p->>'name'), p->>'phone',
          coalesce(p->>'phone_owner', 'self'), api.pw_hash(p->>'password'),
          p->>'consent_version', now())
  returning id into mid;
  if gid is not null then insert into member_groups (member_id, group_id) values (mid, gid); end if;
  insert into member_sessions (token_hash, member_id) values (th, mid);
  return api.member_json(mid);
end $$;

create or replace function api.app_update_member(mid uuid, patch jsonb) returns jsonb
language plpgsql as $$
declare
  cur uuid;
  newg uuid;
  m members;
begin
  select * into m from members where id = mid;
  -- 바꾼 뒤 연락처·닉네임이 다른 회원과 겹치면 로그인할 때 구별할 수 없다
  if exists (select 1 from members o where o.id <> mid and o.status = 'active'
             and o.phone = coalesce(patch->>'phone', m.phone)
             and o.nickname = coalesce(trim(patch->>'nickname'), m.nickname)) then
    perform api.raise_app('VALIDATION_FAILED', '같은 연락처를 쓰는 사람 중에 같은 닉네임이 있어요. 다른 닉네임을 써 주세요', 'nickname');
  end if;
  if patch ? 'phone' and exists (select 1 from members o where o.id <> mid and o.status = 'active'
             and o.phone = patch->>'phone' and o.real_name = coalesce(trim(patch->>'name'), m.real_name)
             and o.birth_date = m.birth_date) then
    perform api.raise_app('ALREADY_MEMBER', '이 연락처로 이미 가입한 같은 사람이 있어요. 센터에 알려 주세요', 'phone');
  end if;
  update members set
    nickname = coalesce(trim(patch->>'nickname'), nickname),
    gender = coalesce(patch->>'gender', gender),
    real_name = coalesce(trim(patch->>'name'), real_name),
    phone = coalesce(patch->>'phone', phone),
    phone_owner = coalesce(patch->>'phone_owner', phone_owner),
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
