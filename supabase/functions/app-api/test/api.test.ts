// App API 계약 테스트 (docs/04_API명세서.md §5). 실제 PostgreSQL에 마이그레이션·예시 데이터를 넣고 돈다.
// 준비: PGURL=postgres://postgres@localhost:54329/jigurobge_test supabase/tests/local_db.sh
// 실행: TEST_DB_URL=postgres://postgres@localhost:54329/jigurobge_test npm test
// 서버를 다른 플랫폼으로 옮겨도 이 테스트를 통과해야 한다 (createApp 대신 실제 주소로 바꿔 돌리면 된다).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import postgres from 'postgres';
import { postgresDb, type Db } from '../src/adapters/db.ts';
import { memoryStorage } from '../src/adapters/storage.ts';
import { createApp } from '../src/app.ts';
import { jpeg } from './jpeg.ts';
import { sha256 } from '../src/token.ts';

const DB_URL = process.env.TEST_DB_URL;
const skip = !DB_URL && 'TEST_DB_URL이 없어서 건너뜀';

// 오늘 밤 11시(서울)로 시계를 맞춘다: 오늘 일정(13:00)과 연결되는 기록을 "과거"로 만들 수 있게
const todayKst = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const kst = (hm: string) => `${todayKst}T${hm}:00+09:00`;
const NOW = new Date(kst('23:00'));

describe('App API', { skip }, () => {
  let db: Db;
  let storage: ReturnType<typeof memoryStorage>;
  let app: ReturnType<typeof createApp>;
  let cfg: any;
  let raw: ReturnType<typeof postgres>;
  const row = async (caid: string) =>
    (await raw`select a.flags, a.distance_m_server, a.distance_m_client, a.consent_version, s.start_time::text as sched,
                      (select count(*)::int from activity_photos p where p.activity_id = a.id) as photos
               from activities a left join schedules s on s.id = a.schedule_id where a.client_activity_id = ${caid}`)[0];

  const call = async (method: string, path: string, opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-App-Version': '0.1.0', 'X-Platform': 'android', ...opts.headers };
    if (opts.token) headers.Authorization = `Member ${opts.token}`;
    const res = await app.request(path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  };

  // 앱이 하는 순서대로: 업로드 주소 받기 → PUT → 제출
  const upload = async (caid: string, token?: string, bytes = jpeg({ gps: false })) => {
    const r = await call('POST', '/v1/uploads', { token, body: { client_activity_id: caid, photos: [{ local_id: 'p1', bytes: bytes.byteLength, content_type: 'image/jpeg' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const slot = r.body.photos[0];
    assert.match(slot.path, new RegExp(`^incoming/${caid}/`));
    storage.files.set(slot.path, bytes);
    return [{ path: slot.path, taken_at: kst('13:40') }];
  };

  const group = () => cfg.groups.find((g: any) => g.name === '야탑초등학교');
  const sub = (name: string) => group().subgroups.find((s: any) => s.name === name);
  const cat = (code: string) => cfg.categories.find((c: any) => c.code === code).id;

  before(async () => {
    db = postgresDb(DB_URL!);
    raw = postgres(DB_URL!, { onnotice: () => {} });
    storage = memoryStorage();
    app = createApp({ db, storage, publicBaseUrl: 'https://api.test', now: () => NOW, disableRateLimit: true });
    cfg = (await call('GET', '/v1/config')).body;
  });
  after(async () => { await db.close(); await raw.end(); });

  test('설정: 그룹·종류·계수, ETag 304', async () => {
    const r = await call('GET', '/v1/config');
    assert.equal(r.status, 200);
    assert.equal(r.body.categories.length, 5);
    assert.equal(r.body.rules.photo_guide_mode, 'bag');
    assert.equal(r.body.rules.photo_guide.code, 'bag');
    assert.ok(r.body.rules.photo_guides.length >= 2);
    assert.equal(r.body.carbon.per_item[cat('can')], 0.13);
    assert.equal(r.body.consent.version, '2026-12');
    assert.ok(group().subgroups.length === 4);
    const again = await call('GET', '/v1/config', { headers: { 'If-None-Match': r.headers.get('etag')! } });
    assert.equal(again.status, 304);
  });

  test('그룹 플로깅: 제출, 일정 연결, 거리 재계산, 다시 보내도 한 건', async () => {
    const caid = crypto.randomUUID();
    const photos = await upload(caid);
    const t0 = Math.floor(new Date(kst('13:05')).getTime() / 1000);
    const route = Array.from({ length: 40 }, (_, i) => [37.4112 + i * 0.0002, 127.1281, t0 + i * 30, 6]);
    const body = {
      client_activity_id: caid, activity_type: 'plogging',
      entry: { type: 'group', group_id: group().id, subgroup_id: sub('4학년 3반').id, male_count: 3, female_count: 2 },
      started_at: kst('13:05'), ended_at: kst('13:45'), location_denied: false,
      distance_m: 999, gps_gap_count: 0, route,
      counts: [{ category_id: cat('can'), count: 10 }, { category_id: cat('plastic'), count: 20 }],
      weight_kg: 1.2, photo_guide_mode: 'bag', consent_version: '2026-12-group', photos,
    };
    const r = await call('POST', '/v1/activities', { body, headers: { 'X-Device-Id': 'dev-1' } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.status, 'pending');
    assert.equal(r.body.summary.carbon_kg, 1.66); // 캔 10×0.13 + 플라스틱 20×0.018

    const saved = await row(caid);
    assert.equal(saved.sched, '13:00:00'); // 오늘 13시 4학년 3반 일정에 연결
    assert.equal(saved.distance_m_client, 999);
    assert.ok(saved.distance_m_server > 800 && saved.distance_m_server < 900, String(saved.distance_m_server)); // 39구간 × 약 22m
    assert.deepEqual(saved.flags, []);
    assert.equal(saved.photos, 1);
    // 사진은 보관 위치로 옮겨지고 임시 파일은 지워진다
    assert.equal(storage.files.has(photos[0].path), false);
    assert.ok([...storage.files.keys()].some((k) => k.startsWith('photos/') && k.includes(caid)));

    const again = await call('POST', '/v1/activities', { body });
    assert.equal(again.status, 200);
    assert.equal(again.body.activity_id, r.body.activity_id);
  });

  test('그룹 플로깅: 이상 표시, 사진 없음, 하위 그룹 필수', async () => {
    const caid = crypto.randomUUID();
    const body: any = {
      client_activity_id: caid, activity_type: 'plogging',
      entry: { type: 'group', group_id: group().id, subgroup_id: sub('4학년 1반').id, male_count: 1, female_count: 0 },
      started_at: kst('16:00'), ended_at: kst('16:02'), distance_m: 0, gps_gap_count: 2, route: [],
      counts: [{ category_id: cat('cigarette'), count: 300 }], weight_kg: 0.05, photos: [],
    };
    const r = await call('POST', '/v1/activities', { body });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const saved = await row(caid);
    assert.deepEqual([...saved.flags].sort(), ['gps_gap', 'no_photo', 'too_many', 'too_short', 'weight_abnormal', 'zero_distance']);
    assert.equal(saved.sched, null);
    assert.equal(saved.consent_version, '2026-12-group');

    const missing = await call('POST', '/v1/activities', { body: { ...body, client_activity_id: crypto.randomUUID(), entry: { ...body.entry, subgroup_id: null } } });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.details.field, 'entry.subgroup_id');

    const caid2 = crypto.randomUUID();
    const noUpload = await call('POST', '/v1/activities', {
      body: { ...body, client_activity_id: caid2, photos: [{ path: `incoming/${caid2}/x.jpg`, taken_at: kst('16:01') }] },
    });
    assert.equal(noUpload.status, 409);
    assert.equal(noUpload.body.error.code, 'PHOTO_MISSING');

    const caid3 = crypto.randomUUID();
    const gpsPhoto = await upload(caid3, undefined, jpeg({ gps: true }));
    const gps = await call('POST', '/v1/activities', { body: { ...body, client_activity_id: caid3, photos: gpsPhoto } });
    assert.equal(gps.status, 400);
    assert.equal(gps.body.error.details.field, 'photos');

    const badGroup = await call('POST', '/v1/activities', {
      body: { ...body, client_activity_id: crypto.randomUUID(), entry: { ...body.entry, group_id: crypto.randomUUID() } },
    });
    assert.equal(badGroup.status, 404);
    assert.equal(badGroup.body.error.code, 'GROUP_NOT_FOUND');
  });

  test('개인 회원: 보호자 동의 → 제로 레시피 → 내 기록 → 탈퇴', async () => {
    const created = await call('POST', '/v1/members', {
      body: { nickname: '테스트새싹', gender: 'female', age: 12, group_id: group().id, consent_version: '2026-12' },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.guardian_required, true);
    const token = created.body.member_token;
    assert.match(token, /^mt_/);

    const me = await call('GET', '/v1/members/me', { token });
    assert.equal(me.body.group.name, '야탑초등학교');
    assert.equal(me.body.guardian_required, true);

    const item = cfg.zero_recipe.items.find((i: any) => i.code === 'transit');
    const caid = crypto.randomUUID();
    const zr = (photos: unknown) => ({
      client_activity_id: caid, activity_type: 'zero_recipe', entry: { type: 'personal' },
      zero_recipe_item_id: item.id, note: '버스 타고 등교!', started_at: kst('08:10'), ended_at: kst('08:10'), photos,
    });
    const photos = await upload(caid, token);
    const blocked = await call('POST', '/v1/activities', { token, body: zr(photos) });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'GUARDIAN_CONSENT_PENDING');

    // 보호자 링크 → 동의 페이지 → 동의
    const g = await call('POST', '/v1/members/me/guardian-request', { token, body: {} });
    assert.equal(g.status, 200);
    const path = new URL(g.body.consent_url).pathname;
    const page = await app.request(path);
    assert.match(await page.text(), /테스트새싹/);
    const noCheck = await app.request(path, { method: 'POST', body: new URLSearchParams({}) });
    assert.match(await noCheck.text(), /체크해 주세요/);
    const agreed = await app.request(path, { method: 'POST', body: new URLSearchParams({ agree: 'yes' }) });
    assert.match(await agreed.text(), /완료/);
    assert.equal((await call('GET', '/v1/members/me', { token })).body.guardian_required, false);

    // 관리자 웹에 둔 동의 페이지용 JSON
    const g2 = await call('POST', '/v1/members/me/guardian-request', { token, body: {} });
    const t2 = new URL(g2.body.consent_url).pathname.split('/').pop();
    assert.equal((await call('GET', `/v1/guardian/${t2}`)).body.consented, true);
    assert.equal((await call('POST', `/v1/guardian/${t2}`, { body: { agree: false } })).status, 400);
    assert.equal((await call('POST', `/v1/guardian/${t2}`, { body: { agree: true } })).body.consented, true);
    assert.equal((await call('GET', '/v1/guardian/nope')).status, 404);

    const ok = await call('POST', '/v1/activities', { token, body: zr(photos) });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.summary.carbon_kg, 0.5);

    const recs = await call('GET', '/v1/members/me/records?limit=5', { token });
    assert.equal(recs.status, 200);
    assert.equal(recs.body.items[0].item_name, '대중교통 이용');
    assert.equal(recs.body.items[0].status, 'pending');
    assert.equal(recs.body.totals.zero_recipe.count, 0); // 승인 전이라 합계에 없음

    const dash = await call('GET', '/v1/members/me/dashboard', { token });
    assert.equal(dash.status, 200, JSON.stringify(dash.body));
    assert.equal(dash.body.zero_recipe.count, 1); // 이번 달 숫자는 확인 중도 센다
    assert.equal(dash.body.status.pending, 1);

    const moved = await call('PATCH', '/v1/members/me', { token, body: { group_id: null, nickname: '바뀐닉네임' } });
    assert.equal(moved.body.group, null);
    assert.equal(moved.body.nickname, '바뀐닉네임');

    assert.equal((await call('DELETE', '/v1/members/me', { token })).status, 204);
    const gone = await call('GET', '/v1/members/me', { token });
    assert.equal(gone.status, 401);
    assert.equal(gone.body.error.code, 'MEMBER_REQUIRED');
  });

  test('개인 기록은 회원 토큰이 필요', async () => {
    const r = await call('POST', '/v1/activities', {
      body: { client_activity_id: crypto.randomUUID(), activity_type: 'zero_recipe', entry: { type: 'personal' },
        zero_recipe_item_id: cfg.zero_recipe.items[0].id, started_at: kst('09:00'), ended_at: kst('09:00'),
        photos: [{ path: 'incoming/x', taken_at: kst('09:00') }] },
    });
    assert.equal(r.status, 400); // 경로 검사가 먼저
    const bad = await call('GET', '/v1/members/me', { token: 'mt_nope' });
    assert.equal(bad.status, 401);
  });

  test('내 기록 넘기기 (cursor)', async () => {
    // 예시 데이터에서 기록이 많은 회원을 골라 토큰을 붙인다
    const created = await call('POST', '/v1/members', { body: { nickname: '페이지확인', gender: 'male', age: 20, consent_version: '2026-12' } });
    const token = created.body.member_token;
    const mid = created.body.member_id;
    const item = cfg.zero_recipe.items[0].id;
    for (let i = 0; i < 3; i++) {
      const caid = crypto.randomUUID();
      const photos = await upload(caid, token);
      const at = kst(`0${i + 1}:00`);
      const r = await call('POST', '/v1/activities', { token, body: { client_activity_id: caid, activity_type: 'zero_recipe', entry: { type: 'personal' }, zero_recipe_item_id: item, started_at: at, ended_at: at, photos } });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    const p1 = await call('GET', '/v1/members/me/records?limit=2', { token });
    assert.equal(p1.body.items.length, 2);
    assert.ok(p1.body.next_cursor);
    const p2 = await call('GET', `/v1/members/me/records?limit=2&cursor=${encodeURIComponent(p1.body.next_cursor)}`, { token });
    assert.equal(p2.status, 200, JSON.stringify(p2.body));
    assert.equal(p2.body.items.length, 1);
    assert.equal(p2.body.next_cursor, null);
    assert.ok(mid);
  });

  test('그룹 찾기·그룹 기록·순위', async () => {
    const s = await call('GET', '/v1/groups/search?q=' + encodeURIComponent('ㅇㅌㅊ'));
    assert.deepEqual(s.body.groups.map((g: any) => g.name), ['야탑초등학교']);

    const gr = await call('GET', `/v1/groups/${group().id}/records`);
    assert.equal(gr.status, 200);
    assert.equal(gr.body.subgroups.length, 4);
    assert.ok(gr.body.totals.weight_kg > 50);
    assert.equal((await call('GET', `/v1/groups/${crypto.randomUUID()}/records`)).status, 404);

    const rk = await call('GET', '/v1/ranking?kind=plogging&scope=group&period=all');
    assert.equal(rk.body.rows[0].label, '야탑초등학교');
    assert.equal(rk.body.rows[0].rank, 1);
    const zr = await call('GET', '/v1/ranking?kind=zero_recipe&scope=member&period=year');
    assert.ok(zr.body.rows.length > 0);
    assert.ok('points' in zr.body.rows[0]);
    const sg = await call('GET', `/v1/ranking?kind=plogging&scope=subgroup&period=all&group_id=${group().id}`);
    assert.equal(sg.body.rows.length, 4);
    assert.equal((await call('GET', '/v1/ranking?kind=plogging&scope=subgroup')).status, 400);
    assert.equal((await call('GET', '/v1/ranking?period=week')).status, 400);
  });

  test('요청 제한: 기기당 분당 10회 넘으면 429 + Retry-After', async () => {
    const limited = createApp({ db, storage, publicBaseUrl: 'https://api.test', now: () => NOW });
    const dev = crypto.randomUUID();
    let last: Response | null = null;
    for (let i = 0; i < 11; i++) {
      last = await limited.request('/v1/uploads', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device-Id': dev, 'X-Forwarded-For': `10.0.0.${i}` },
        body: JSON.stringify({ client_activity_id: crypto.randomUUID(), photos: [{ local_id: 'p', bytes: 10, content_type: 'image/jpeg' }] }),
      });
    }
    assert.equal(last!.status, 429);
    assert.ok(Number(last!.headers.get('retry-after')) > 0);
  });

  test('회원가입·로그인: 같은 번호 여러 명, 임시 비밀번호, 비밀번호 바꾸기, 로그아웃', async () => {
    const ph = `0105${String(Date.now()).slice(-7)}`;
    const base = { gender: 'female', phone: `${ph.slice(0, 3)}-${ph.slice(3, 7)}-${ph.slice(7)}`, phone_owner: 'guardian', consent_version: cfg.consent.version };
    const a = await call('POST', '/v1/auth/signup', { body: { ...base, name: '김하늘', birth_date: '2016-03-02', nickname: '하늘별', password: 'sky1234' } });
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.equal(a.body.member.phone, ph);
    assert.equal(a.body.member.guardian_required, true);
    assert.match(a.body.member_token, /^ms_/);
    // 같은 사람이 또 가입하면 막는다
    const dup = await call('POST', '/v1/auth/signup', { body: { ...base, name: '김하늘', birth_date: '2016-03-02', nickname: '하늘별2', password: 'x12345' } });
    assert.equal(dup.status, 409);
    // 형제는 같은 번호로 가입. 비밀번호가 같으면 로그인 때 고르게 한다
    const b = await call('POST', '/v1/auth/signup', { body: { ...base, gender: 'male', name: '김바다', birth_date: '2018-07-07', nickname: '바다별', password: 'sky1234' } });
    assert.equal(b.status, 201);
    // 같은 번호 안에서 닉네임이 겹치면 로그인 때 고를 수 없으니 막는다 (가입·정보 수정 모두)
    const sameNick = await call('POST', '/v1/auth/signup', { body: { ...base, gender: 'male', name: '김구름', birth_date: '2019-01-01', nickname: '바다별', password: 'c12345' } });
    assert.equal(sameNick.status, 400);
    assert.equal(sameNick.body.error.details.field, 'nickname');
    const rename = await call('PATCH', '/v1/members/me', { token: b.body.member_token, body: { nickname: '하늘별' } });
    assert.equal(rename.status, 400, JSON.stringify(rename.body));
    const bad = await call('POST', '/v1/auth/login', { body: { phone: ph, password: 'wrong1' } });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'LOGIN_FAILED');
    assert.equal(bad.body.choose, undefined);
    assert.equal((await call('POST', '/v1/auth/login', { body: { phone: '01000000001', password: 'sky1234' } })).status, 401);
    const choose = await call('POST', '/v1/auth/login', { body: { phone: `${ph.slice(0, 3)} ${ph.slice(3, 7)} ${ph.slice(7)}`, password: 'sky1234' } });
    assert.equal(choose.status, 200);
    assert.equal(choose.body.choose.length, 2);
    assert.equal(choose.body.member_token, undefined);
    const pick = await call('POST', '/v1/auth/login', { body: { phone: ph, password: 'sky1234', member_id: b.body.member.member_id } });
    assert.equal(pick.body.member.nickname, '바다별');
    // 로그인한 기기와 가입한 기기 둘 다 쓸 수 있다
    assert.equal((await call('GET', '/v1/members/me', { token: pick.body.member_token })).body.nickname, '바다별');
    assert.equal((await call('GET', '/v1/members/me', { token: b.body.member_token })).status, 200);
    // 비밀번호 바꾸기: 지금 비밀번호가 필요
    assert.equal((await call('POST', '/v1/members/me/password', { token: a.body.member_token, body: { current_password: 'nope12', new_password: 'new123' } })).status, 400);
    assert.equal((await call('POST', '/v1/members/me/password', { token: a.body.member_token, body: { current_password: 'sky1234', new_password: 'new123' } })).status, 200);
    const one = await call('POST', '/v1/auth/login', { body: { phone: ph, password: 'new123' } });
    assert.equal(one.body.member.nickname, '하늘별');
    // 비밀번호가 다른 형제를 member_id로 골라도 안 된다
    assert.equal((await call('POST', '/v1/auth/login', { body: { phone: ph, password: 'new123', member_id: b.body.member.member_id } })).status, 401);
    // 비밀번호를 바꾸면 지금 기기만 남고 다른 기기 로그인은 끊긴다
    const two = await call('POST', '/v1/auth/login', { body: { phone: ph, password: 'new123' } });
    assert.equal((await call('POST', '/v1/members/me/password', { token: one.body.member_token, body: { current_password: 'new123', new_password: 'new456' } })).status, 200);
    assert.equal((await call('GET', '/v1/members/me', { token: two.body.member_token })).status, 401);
    assert.equal((await call('GET', '/v1/members/me', { token: one.body.member_token })).status, 200);
    // 예전 앱 토큰도 초기화 때 끊겨야 한다
    await raw`update members set token_hash = ${await sha256('mt_legacy_test')} where id = ${a.body.member.member_id}`;
    assert.equal((await call('GET', '/v1/members/me', { token: 'mt_legacy_test' })).status, 200);
    // 관리자 초기화 → 다른 기기 로그아웃, 임시 비밀번호로 들어오면 새 비밀번호를 정해야 한다
    const adminId = crypto.randomUUID();
    await raw`insert into auth.users (id, email) values (${adminId}, ${adminId + '@t'})`;
    await raw`insert into admin_users (id, email, name, template_id) select ${adminId}, ${adminId + '@t'}, '테스트', id from permission_templates where name = '총관리자'`;
    const t = await raw.begin(async (sql) => {
      await sql`select set_config('request.jwt.claim.sub', ${adminId}, true)`;
      const r = await sql`select api.admin_reset_member_password(${sql.json({ member_id: a.body.member.member_id })}) as r`;
      return (r[0].r as { temp_password: string }).temp_password;
    });
    assert.match(t, /^[a-z2-9]{8}$/);
    {
      assert.equal((await call('GET', '/v1/members/me', { token: one.body.member_token })).status, 401);
      assert.equal((await call('GET', '/v1/members/me', { token: 'mt_legacy_test' })).status, 401);
      const tl = await call('POST', '/v1/auth/login', { body: { phone: ph, password: t } });
      assert.equal(tl.body.member.must_change_password, true);
      // 새 비밀번호를 정하기 전에는 다른 요청을 막는다
      const blocked = await call('GET', '/v1/members/me/dashboard', { token: tl.body.member_token });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.body.error.code, 'PASSWORD_CHANGE_REQUIRED');
      assert.equal((await call('GET', '/v1/members/me', { token: tl.body.member_token })).status, 200);
      // 3일이 지난 임시 비밀번호로는 로그인할 수 없다
      await raw`update members set temp_password_until = now() - interval '1 minute' where id = ${a.body.member.member_id}`;
      assert.equal((await call('POST', '/v1/auth/login', { body: { phone: ph, password: t } })).status, 401);
      await raw`update members set temp_password_until = now() + interval '1 day' where id = ${a.body.member.member_id}`;
      const ch = await call('POST', '/v1/members/me/password', { token: tl.body.member_token, body: { new_password: 'fresh12' } });
      assert.equal(ch.body.must_change_password, false);
    }
    // 로그아웃하면 그 토큰은 못 쓴다
    assert.equal((await call('POST', '/v1/auth/logout', { token: pick.body.member_token })).status, 204);
    assert.equal((await call('GET', '/v1/members/me', { token: pick.body.member_token })).status, 401);
    // 탈퇴하면 로그인도 안 된다
    await call('DELETE', '/v1/members/me', { token: b.body.member_token });
    assert.equal((await call('POST', '/v1/auth/login', { body: { phone: ph, password: 'sky1234', member_id: b.body.member.member_id } })).status, 401);
    // 웹앱이 부를 수 있게 CORS
    const pre = await app.request('/v1/auth/login', { method: 'OPTIONS', headers: { Origin: 'https://x.github.io', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  });

  test('잘못된 JSON·없는 주소', async () => {
    const r = await app.request('/v1/members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
    assert.equal(r.status, 400);
    assert.equal((await call('GET', '/v1/nope')).status, 404);
  });
});
