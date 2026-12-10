-- 참여자 웹앱(수정목록 #25)에서 온 기록을 구분한다: platform에 'web' 허용
alter table activities drop constraint if exists activities_platform_check;
alter table activities add constraint activities_platform_check check (platform in ('android', 'ios', 'web'));

-- ───────── 로그인 보안 다듬기 (점검 결과) ─────────

-- 임시 비밀번호는 3일만 쓸 수 있다
alter table members add column if not exists temp_password_until timestamptz;

-- 토큰으로 회원 찾기 + 임시 비밀번호 상태. 180일 동안 안 쓴 로그인은 끊는다
create or replace function api.app_member_auth(th text) returns jsonb
language plpgsql as $$
declare mid uuid;
begin
  delete from member_sessions where token_hash = th and last_seen_at < now() - interval '180 days';
  update member_sessions s set last_seen_at = now()
  from members m where s.token_hash = th and m.id = s.member_id and m.status = 'active'
  returning s.member_id into mid;
  if mid is null then
    select id into mid from members where token_hash = th and status = 'active';
  end if;
  if mid is null then return null; end if;
  update members set last_seen_at = now() where id = mid;
  return jsonb_build_object('member_id', mid,
    'must_change_password', (select must_change_password from members where id = mid));
end $$;

create or replace function api.app_member_by_token(th text) returns uuid
language sql as $$ select (api.app_member_auth(th)->>'member_id')::uuid $$;

-- 로그인. 번호가 없어도 비밀번호 확인 한 번만큼 시간을 써서, 응답 시간으로 가입 여부를 알 수 없게 한다
create or replace function api.app_login(p_phone text, p_password text, p_member uuid, th text) returns jsonb
language plpgsql as $$
declare
  ids uuid[];
  mid uuid;
begin
  if not exists (select 1 from members where phone = p_phone and status = 'active' and password_hash is not null) then
    perform api.pw_check(p_password, '$2a$10$CwTycUXWue0Thq9StjUM0uJ8DPLKXt1FYlwYpQW9cU1YJ2dV0bq0K');
    perform api.raise_app('LOGIN_FAILED', '연락처나 비밀번호가 맞지 않아요');
  end if;
  select array_agg(id order by created_at) into ids from members
  where phone = p_phone and status = 'active' and api.pw_check(p_password, password_hash)
    and not (must_change_password and temp_password_until < now());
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

-- 비밀번호 바꾸기: 지금 쓰는 기기(keep_th)만 남기고 다른 로그인은 모두 끊는다
drop function if exists api.app_change_password(uuid, text, text);
create or replace function api.app_change_password(mid uuid, p_current text, p_new text, keep_th text) returns jsonb
language plpgsql as $$
declare m members;
begin
  select * into m from members where id = mid and status = 'active';
  if m.id is null then perform api.raise_app('MEMBER_REQUIRED', '다시 로그인해 주세요'); end if;
  if not m.must_change_password and (p_current is null or not api.pw_check(p_current, m.password_hash)) then
    perform api.raise_app('VALIDATION_FAILED', '지금 비밀번호가 맞지 않아요', 'current_password');
  end if;
  update members set password_hash = api.pw_hash(p_new), must_change_password = false, temp_password_until = null,
                     token_hash = null
  where id = mid;
  delete from member_sessions where member_id = mid and token_hash is distinct from keep_th;
  return api.member_json(mid);
end $$;

-- 관리자 비밀번호 초기화: 예전 앱 토큰까지 모두 끊고, 임시 비밀번호는 3일 동안만
create or replace function api.admin_reset_member_password(args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := api.require_any(array['members.manage']);
  mid uuid := (args->>'member_id')::uuid;
  alphabet text := 'abcdefghjkmnpqrstuvwxyz23456789';
  temp text := '';
  i int;
begin
  if not exists (select 1 from members where id = mid and status = 'active' and password_hash is not null) then
    perform api.raise_app('NOT_FOUND', '로그인 정보가 있는 회원이 아니에요');
  end if;
  for i in 1..8 loop
    temp := temp || substr(alphabet, 1 + (api.random_byte() % length(alphabet)), 1);
  end loop;
  update members set password_hash = api.pw_hash(temp), must_change_password = true,
                     temp_password_until = now() + interval '3 days', token_hash = null
  where id = mid;
  delete from member_sessions where member_id = mid;
  perform api.audit(me, 'members.reset_password', 'member', mid::text, null, null);
  return jsonb_build_object('temp_password', temp, 'expires_at', now() + interval '3 days');
end $$;

revoke execute on function api.admin_reset_member_password(jsonb) from public, anon;
grant execute on function api.admin_reset_member_password(jsonb) to authenticated;
revoke execute on function api.app_member_auth(text), api.app_member_by_token(text), api.app_login(text, text, uuid, text),
  api.app_change_password(uuid, text, text, text) from public, anon, authenticated;
