-- 수정 목록 9: 개인 회원가입·로그인 (연락처 + 비밀번호)
-- 받는 정보: 이름, 성별, 생년월일, 연락처, 닉네임, 비밀번호. 같은 연락처로 여러 명 가입 가능(형제·보호자 번호).
-- 비밀번호는 bcrypt 해시로만 저장. 로그인 세션은 기기마다 따로(member_sessions).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- 비밀번호 해시 도우미. pgcrypto가 어느 스키마에 있든(Supabase: extensions) 같은 이름으로 쓴다
do $$
declare sch text := (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto');
begin
  execute format($f$create or replace function api.pw_hash(pw text) returns text language sql volatile
    as 'select %1$I.crypt(pw, %1$I.gen_salt(''bf'', 10))'$f$, sch);
  execute format($f$create or replace function api.pw_check(pw text, h text) returns boolean language sql stable
    as 'select h is not null and h = %1$I.crypt(pw, h)'$f$, sch);
  execute format($f$create or replace function api.random_byte() returns int language sql volatile
    as 'select get_byte(%1$I.gen_random_bytes(1), 0)'$f$, sch);
end $$;

alter table members
  add column phone text check (phone ~ '^01[0-9]{8,9}$'),
  add column phone_owner text check (phone_owner in ('self', 'guardian')),
  add column birth_date date,
  add column password_hash text,
  add column must_change_password boolean not null default false;
create index members_phone_idx on members (phone) where status = 'active';

create table member_sessions (
  token_hash text primary key,
  member_id uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index member_sessions_member_idx on member_sessions (member_id);
alter table member_sessions enable row level security;
revoke all on member_sessions from anon, authenticated;

-- 만 나이 (생년월일이 있으면 정확히, 없으면 출생연도로)
create or replace function api.member_age(m members) returns int
language sql stable as $$
  select case when m.birth_date is not null
    then extract(year from age((now() at time zone 'Asia/Seoul')::date, m.birth_date))::int
    else extract(year from now() at time zone 'Asia/Seoul')::int - m.birth_year end
$$;

create or replace function api.member_json(mid uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'member_id', m.id, 'nickname', m.nickname, 'gender', m.gender, 'birth_year', m.birth_year,
    'name', m.real_name, 'phone', m.phone, 'phone_owner', m.phone_owner, 'birth_date', m.birth_date,
    'must_change_password', m.must_change_password,
    'group', (select jsonb_build_object('id', g.id, 'name', g.name) from member_groups mg
              join groups g on g.id = mg.group_id where mg.member_id = m.id and mg.left_at is null),
    'guardian_required', api.member_age(m) < (api.setting('member.guardian_consent_age'))::int and m.guardian_consent_at is null,
    'guardian_consent_at', m.guardian_consent_at)
  from members m where m.id = mid
$$;

-- 토큰으로 회원 찾기: 로그인 세션 또는 (예전 앱) 회원 토큰
create or replace function api.app_member_by_token(th text) returns uuid
language plpgsql as $$
declare mid uuid;
begin
  update member_sessions s set last_seen_at = now()
  from members m where s.token_hash = th and m.id = s.member_id and m.status = 'active'
  returning s.member_id into mid;
  if mid is null then
    select id into mid from members where token_hash = th and status = 'active';
  end if;
  if mid is not null then update members set last_seen_at = now() where id = mid; end if;
  return mid;
end $$;

-- 회원가입. p: {name, gender, birth_date, phone, phone_owner, nickname, password, group_id?, consent_version}
-- 모양 검사는 App API(validate.ts)가 먼저 한다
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
  insert into members (nickname, gender, birth_year, birth_date, real_name, phone, phone_owner, password_hash,
                       consent_version, last_seen_at)
  values (p->>'nickname', p->>'gender', extract(year from bd)::int, bd, trim(p->>'name'), p->>'phone',
          coalesce(p->>'phone_owner', 'self'), api.pw_hash(p->>'password'),
          p->>'consent_version', now())
  returning id into mid;
  if gid is not null then insert into member_groups (member_id, group_id) values (mid, gid); end if;
  insert into member_sessions (token_hash, member_id) values (th, mid);
  return api.member_json(mid);
end $$;

-- 로그인: 연락처+비밀번호가 맞는 회원을 찾는다.
-- 같은 번호에 같은 비밀번호인 사람이 둘 이상이면 고르게 한다(choose). 번호만으로는 목록을 보여주지 않는다
create or replace function api.app_login(p_phone text, p_password text, p_member uuid, th text) returns jsonb
language plpgsql as $$
declare
  ids uuid[];
  mid uuid;
begin
  select array_agg(id order by created_at) into ids from members
  where phone = p_phone and status = 'active' and api.pw_check(p_password, password_hash);
  if ids is null then
    perform api.raise_app('LOGIN_FAILED', '연락처나 비밀번호가 맞지 않아요');
  end if;
  if p_member is not null then
    if not p_member = any(ids) then perform api.raise_app('LOGIN_FAILED', '연락처나 비밀번호가 맞지 않아요'); end if;
    mid := p_member;
  elsif array_length(ids, 1) > 1 then
    return jsonb_build_object('choose', (select jsonb_agg(jsonb_build_object('member_id', id, 'nickname', nickname) order by created_at)
                                         from members where id = any(ids)));
  else
    mid := ids[1];
  end if;
  insert into member_sessions (token_hash, member_id) values (th, mid);
  update members set last_seen_at = now() where id = mid;
  return jsonb_build_object('member', api.member_json(mid));
end $$;

create or replace function api.app_logout(th text) returns void
language sql as $$ delete from member_sessions where token_hash = th $$;

-- 비밀번호 바꾸기. 임시 비밀번호로 들어온 경우(must_change_password)는 지금 비밀번호를 묻지 않는다
create or replace function api.app_change_password(mid uuid, p_current text, p_new text) returns jsonb
language plpgsql as $$
declare m members;
begin
  select * into m from members where id = mid and status = 'active';
  if m.id is null then perform api.raise_app('MEMBER_REQUIRED', '다시 로그인해 주세요'); end if;
  if not m.must_change_password and (p_current is null or not api.pw_check(p_current, m.password_hash)) then
    perform api.raise_app('VALIDATION_FAILED', '지금 비밀번호가 맞지 않아요', 'current_password');
  end if;
  update members set password_hash = api.pw_hash(p_new), must_change_password = false
  where id = mid;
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

-- 탈퇴: 개인 식별 정보를 지우고 모든 기기에서 로그아웃. 기록·사진은 남긴다
create or replace function api.app_withdraw_member(mid uuid) returns void
language plpgsql as $$
begin
  update member_groups set left_at = now() where member_id = mid and left_at is null;
  delete from member_sessions where member_id = mid;
  update members set status = 'withdrawn', withdrawn_at = now(), nickname = '탈퇴회원',
    token_hash = null, real_name = null, auth_user_id = null, phone = null, phone_owner = null,
    birth_date = null, password_hash = null, must_change_password = false,
    guardian_contact_hash = null, guardian_token_hash = null, guardian_token_expires_at = null
  where id = mid;
end $$;

-- ───────── 관리자: 회원 (센터 관리자만, members.manage) ─────────

create or replace function api.admin_list_members(args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['members.manage']);
  q text := nullif(trim(coalesce(args->>'q', '')), '');
  digits text := regexp_replace(coalesce(args->>'q', ''), '[^0-9]', '', 'g');
  ps int := least(greatest(coalesce((args->>'page_size')::int, 20), 1), 100);
  pg int := greatest(coalesce((args->>'page')::int, 1), 1);
  total int;
  rows jsonb;
begin
  with f as (
    select m.* from members m
    where m.status = 'active'
      and (q is null or m.nickname ilike '%' || q || '%' or m.real_name ilike '%' || q || '%'
           or (length(digits) >= 3 and m.phone like '%' || digits || '%'))
  )
  select (select count(*) from f),
         coalesce((select jsonb_agg(x) from (
           select jsonb_build_object('id', m.id, 'nickname', m.nickname, 'name', m.real_name, 'phone', m.phone,
             'phone_owner', m.phone_owner, 'gender', m.gender, 'birth_date', m.birth_date, 'birth_year', m.birth_year,
             'group_name', (select g.name from member_groups mg join groups g on g.id = mg.group_id
                            where mg.member_id = m.id and mg.left_at is null),
             'activity_count', (select count(*) from activities a where a.member_id = m.id),
             'guardian_required', api.member_age(m) < (api.setting('member.guardian_consent_age'))::int,
             'guardian_consent_at', m.guardian_consent_at, 'must_change_password', m.must_change_password,
             'has_login', m.password_hash is not null, 'created_at', m.created_at, 'last_seen_at', m.last_seen_at) x
           from f m order by m.created_at desc limit ps offset (pg - 1) * ps) t), '[]')
  into total, rows;
  return jsonb_build_object('total', total, 'rows', rows);
end $$;

-- 비밀번호 초기화: 임시 비밀번호를 만들어 한 번만 돌려준다(관리자가 직접 문자로 보냄).
-- 회원은 임시 비밀번호로 로그인하면 새 비밀번호를 정해야 한다. 다른 기기의 로그인은 모두 끊는다
create or replace function api.admin_reset_member_password(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['members.manage']);
  mid uuid := (args->>'member_id')::uuid;
  alphabet text := 'abcdefghjkmnpqrstuvwxyz23456789';
  temp text := '';
  i int;
begin
  if not exists (select 1 from members where id = mid and status = 'active') then
    perform api.raise_app('NOT_FOUND', '없는 회원이에요');
  end if;
  for i in 1..8 loop
    temp := temp || substr(alphabet, 1 + (api.random_byte() % length(alphabet)), 1);
  end loop;
  update members set password_hash = api.pw_hash(temp), must_change_password = true
  where id = mid;
  delete from member_sessions where member_id = mid;
  perform api.audit(me, 'members.reset_password', 'member', mid::text, null, null);
  return jsonb_build_object('temp_password', temp);
end $$;

revoke execute on function api.admin_list_members(jsonb), api.admin_reset_member_password(jsonb) from public, anon;
grant execute on function api.admin_list_members(jsonb), api.admin_reset_member_password(jsonb) to authenticated;
revoke execute on function api.app_signup(jsonb, text), api.app_login(text, text, uuid, text), api.app_logout(text),
  api.app_change_password(uuid, text, text), api.member_age(members), api.pw_hash(text), api.pw_check(text, text), api.random_byte()
  from public, anon, authenticated;
