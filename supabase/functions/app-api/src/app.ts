// 지구롭게 App API (docs/04_API명세서.md §2). 플랫폼에 묶이지 않는 Hono 앱.
// 실행 위치(Supabase Edge Function / Node 서버)는 index.ts, node.ts가 정한다.
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { Db } from './adapters/db.ts';
import type { Storage } from './adapters/storage.ts';
import { AppError, invalid } from './errors.ts';
import { jpegHasGps } from './exif.ts';
import { serverDistance } from './geo.ts';
import { newToken, sha256 } from './token.ts';
import * as v from './validate.ts';

export type Deps = {
  db: Db;
  storage: Storage;
  /** 보호자 동의 링크의 앞부분 (예: https://api.example.kr/app-api). 이 서버의 /g/<토큰> 페이지를 가리킨다 */
  publicBaseUrl: string;
  /** 보호자 동의 페이지를 다른 곳(관리자 웹)에 둘 때 그 주소. <주소>/g/<토큰>.
   *  Supabase 기본 주소는 함수가 돌려주는 HTML을 웹 페이지로 보여주지 않아서 시연에서는 이걸 쓴다 */
  guardianPageUrl?: string;
  now?: () => Date;
  /** 요청 제한 끄기 (테스트용) */
  disableRateLimit?: boolean;
};

type Env = { Variables: { memberId: string | null } };

const UPLOAD_URL_TTL = 15 * 60;
const GUARDIAN_LINK_TTL_MIN = 30;

type Config = { config_version: string; app: { min_version: Record<string, string>; force_update: boolean } };

export function createApp(deps: Deps) {
  const { db, storage } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new Hono<Env>();

  // ───────── 공통 ─────────

  // 참여자 웹앱·보호자 동의 페이지가 브라우저에서 부른다. 인증은 쿠키가 아니라 Authorization 헤더라 origin은 열어 둔다
  app.use('/v1/*', cors({
    origin: '*', allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-App-Version', 'X-Platform', 'X-Device-Id', 'If-None-Match'],
    exposeHeaders: ['ETag', 'Retry-After'], maxAge: 600,
  }));

  app.onError((err, c) => {
    if (err instanceof AppError) {
      if (err.retryAfter) c.header('Retry-After', String(err.retryAfter));
      return c.json(err.body(), err.status as 400);
    }
    console.error(err);
    return c.json({ error: { code: 'SERVER_ERROR', message: '잠시 후 다시 해 주세요' } }, 500);
  });
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: '없는 주소예요' } }, 404));

  let cached: { at: number; config: Config } | null = null;
  async function config(): Promise<Config> {
    if (cached && Date.now() - cached.at < 60_000) return cached.config;
    const cfg = await db.call<Config>('app_config', []);
    cached = { at: Date.now(), config: cfg };
    return cfg;
  }

  const ip = (c: Context) =>
    (c.req.header('x-forwarded-for')?.split(',')[0] ?? c.req.header('x-real-ip') ?? 'unknown').trim();
  const device = (c: Context) => (c.req.header('x-device-id') ?? '').slice(0, 64);

  async function limit(c: Context, name: string, rules: [key: string, max: number, windowS: number][]) {
    if (deps.disableRateLimit) return;
    for (const [key, max, windowS] of rules) {
      if (!key) continue;
      const wait = await db.call<number>('rate_limit_hit', [`${name}:${key}`, max, windowS]);
      if (wait > 0) throw new AppError('RATE_LIMITED', '요청이 너무 많아요. 잠시 후 다시 해 주세요', undefined, wait);
    }
  }
  const readLimit = (c: Context) => limit(c, 'read', [[`ip:${ip(c)}`, 120, 60]]);

  // 앱 버전 확인 (설정 받기는 버전과 상관없이 허용: 업데이트 안내를 보여줘야 하므로)
  app.use('/v1/*', async (c, next) => {
    if (c.req.path === '/v1/config') return next();
    if (c.req.header('x-platform') === 'web') return next(); // 웹앱은 열 때마다 최신이라 버전 확인이 필요 없다
    const ver = c.req.header('x-app-version');
    const platform = c.req.header('x-platform') === 'ios' ? 'ios' : 'android';
    if (ver) {
      const cfg = await config();
      const min = cfg.app.min_version[platform];
      if (cfg.app.force_update && min && compareVersion(ver, min) < 0) {
        throw new AppError('UPGRADE_REQUIRED', '앱을 업데이트해 주세요');
      }
    }
    return next();
  });

  // 임시 비밀번호로 들어온 회원은 새 비밀번호를 정하기 전까지 이 요청만 쓸 수 있다
  const TEMP_OK = new Set(['/v1/members/me/password', '/v1/auth/logout', '/v1/config']);
  async function memberFromHeader(c: Context): Promise<string | null> {
    const h = c.req.header('authorization');
    if (!h) return null;
    const m = /^Member (\S+)$/.exec(h);
    if (!m) throw new AppError('MEMBER_REQUIRED', '다시 로그인해 주세요');
    const r = await db.call<{ member_id: string; must_change_password: boolean } | null>('app_member_auth', [await sha256(m[1])]);
    if (!r) throw new AppError('MEMBER_REQUIRED', '다시 로그인해 주세요');
    const readMe = c.req.method === 'GET' && c.req.path === '/v1/members/me';
    if (r.must_change_password && !TEMP_OK.has(c.req.path) && !readMe) {
      throw new AppError('PASSWORD_CHANGE_REQUIRED', '새 비밀번호를 먼저 정해 주세요');
    }
    return r.member_id;
  }
  async function requireMember(c: Context): Promise<string> {
    const id = await memberFromHeader(c);
    if (!id) throw new AppError('MEMBER_REQUIRED', '로그인해 주세요');
    return id;
  }
  async function body(c: Context) {
    try {
      return v.obj(await c.req.json());
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw invalid('요청 형식이 잘못됐어요');
    }
  }

  // ───────── §2.1 설정 ─────────

  app.get('/v1/config', async (c) => {
    await readLimit(c);
    const cfg = await db.call<Config>('app_config', []);
    cached = { at: Date.now(), config: cfg };
    const etag = `"${cfg.config_version}"`;
    c.header('ETag', etag);
    c.header('Cache-Control', 'no-cache');
    if (c.req.header('if-none-match') === etag) return c.body(null, 304);
    return c.json(cfg);
  });

  // ───────── §2.2·2.3 회원 ─────────

  app.post('/v1/members', async (c) => {
    await limit(c, 'members', [[`ip:${ip(c)}`, 30, 3600]]);
    const b = await body(c);
    const f = v.memberFields(b, false);
    if (typeof b.consent_version !== 'string') throw invalid('동의가 필요해요', 'consent_version');
    const token = newToken('mt_');
    const m = await db.call<{ member_id: string; nickname: string; guardian_required: boolean }>('app_create_member', [
      f.nickname, f.gender, f.age, f.group_id ?? null, b.consent_version, await sha256(token),
    ]);
    return c.json({ member_id: m.member_id, member_token: token, nickname: m.nickname, guardian_required: m.guardian_required }, 201);
  });

  // §2.2a 회원가입·로그인 (연락처 + 비밀번호). 같은 연락처로 여러 명 가입할 수 있다
  app.post('/v1/auth/signup', async (c) => {
    await limit(c, 'signup', [[`ip:${ip(c)}`, 20, 3600]]);
    const f = v.signupFields(await body(c));
    const token = newToken('ms_');
    const member = await db.call('app_signup', [f, await sha256(token)]);
    return c.json({ member_token: token, member }, 201);
  });

  app.post('/v1/auth/login', async (c) => {
    const b = await body(c);
    const phone = v.phone(b.phone);
    // 번호만으로 막으면 남이 그 번호를 일부러 잠글 수 있어 번호+IP로 막고, 번호 전체는 넉넉하게
    await limit(c, 'login', [[`ip:${ip(c)}`, 30, 600], [`phone:${phone}:${ip(c)}`, 10, 600], [`phone:${phone}`, 60, 3600]]);
    if (typeof b.password !== 'string' || !b.password) throw invalid('비밀번호를 입력해 주세요', 'password');
    const token = newToken('ms_');
    const r = await db.call<{ member?: unknown; choose?: unknown }>('app_login',
      [phone, b.password, v.uuid(b.member_id, 'member_id', true), await sha256(token)]);
    if (r.choose) return c.json({ choose: r.choose });
    return c.json({ member_token: token, member: r.member });
  });

  app.post('/v1/auth/logout', async (c) => {
    const m = /^Member (\S+)$/.exec(c.req.header('authorization') ?? '');
    if (m) await db.call('app_logout', [await sha256(m[1])]);
    return c.body(null, 204);
  });

  app.post('/v1/members/me/password', async (c) => {
    const id = await requireMember(c);
    await limit(c, 'password', [[`member:${id}`, 10, 600]]);
    const b = await body(c);
    const cur = typeof b.current_password === 'string' ? b.current_password : null;
    const token = /^Member (\S+)$/.exec(c.req.header('authorization') ?? '')![1];
    return c.json(await db.call('app_change_password', [id, cur, v.password(b.new_password, 'new_password'), await sha256(token)]));
  });

  app.get('/v1/members/me', async (c) => {
    await readLimit(c);
    const id = await requireMember(c);
    return c.json(await db.call('member_json', [id]));
  });

  app.patch('/v1/members/me', async (c) => {
    const id = await requireMember(c);
    const f = v.memberFields(await body(c), true);
    return c.json(await db.call('app_update_member', [id, f]));
  });

  app.delete('/v1/members/me', async (c) => {
    const id = await requireMember(c);
    await db.call('app_withdraw_member', [id]);
    return c.body(null, 204);
  });

  // §2.3.1 보호자 동의 (시연용: 링크를 앱이 QR로 보여준다. 실제 버전: 문자 발송)
  app.post('/v1/members/me/guardian-request', async (c) => {
    const id = await requireMember(c);
    await limit(c, 'guardian', [[`member:${id}`, 10, 3600]]);
    const token = newToken('');
    const expires = await db.call<string>('app_guardian_request', [id, await sha256(token), GUARDIAN_LINK_TTL_MIN]);
    const page = deps.guardianPageUrl ?? deps.publicBaseUrl;
    return c.json({ consent_url: `${page}/g/${token}`, expires_at: new Date(expires).toISOString() });
  });

  // 보호자 동의 페이지가 부르는 JSON (페이지를 관리자 웹에 둘 때)
  app.get('/v1/guardian/:token', async (c) => {
    await limit(c, 'guardian-page', [[`ip:${ip(c)}`, 60, 60]]);
    const info = await db.call('guardian_link_info', [await sha256(c.req.param('token'))]);
    if (!info) throw new AppError('NOT_FOUND', '링크가 만료됐어요');
    return c.json(info);
  });

  app.post('/v1/guardian/:token', async (c) => {
    await limit(c, 'guardian-page', [[`ip:${ip(c)}`, 60, 60]]);
    const b = await body(c);
    if (b.agree !== true) throw invalid('동의에 체크해 주세요', 'agree');
    const ok = await db.call<boolean>('guardian_consent', [await sha256(c.req.param('token'))]);
    if (!ok) throw new AppError('NOT_FOUND', '링크가 만료됐어요');
    return c.json({ consented: true });
  });

  app.get('/g/:token', async (c) => {
    await limit(c, 'guardian-page', [[`ip:${ip(c)}`, 60, 60]]);
    const info = await db.call<{ nickname: string; consented: boolean } | null>('guardian_link_info', [await sha256(c.req.param('token'))]);
    return c.html(guardianPage(info, false));
  });

  app.post('/g/:token', async (c) => {
    await limit(c, 'guardian-page', [[`ip:${ip(c)}`, 60, 60]]);
    const th = await sha256(c.req.param('token'));
    const form = await c.req.parseBody();
    if (form.agree !== 'yes') return c.html(guardianPage(await db.call('guardian_link_info', [th]), false, true));
    const ok = await db.call<boolean>('guardian_consent', [th]);
    return c.html(guardianPage(ok ? { nickname: '', consented: true } : null, ok));
  });

  // ───────── §2.4 사진 업로드 주소 ─────────

  app.post('/v1/uploads', async (c) => {
    await limit(c, 'uploads', [[`dev:${device(c)}`, 10, 60], [`ip:${ip(c)}`, 300, 3600]]);
    await memberFromHeader(c); // 개인 기록이면 토큰 확인, 그룹 입구는 없음
    const r = v.uploadRequest(await body(c));
    const expires = new Date(now().getTime() + UPLOAD_URL_TTL * 1000).toISOString();
    const photos = await Promise.all(r.photos.map(async (p) => {
      const path = `incoming/${r.client_activity_id}/${crypto.randomUUID()}.jpg`;
      return {
        local_id: p.local_id, path,
        upload_url: await storage.signedPutUrl(path, 'image/jpeg', UPLOAD_URL_TTL),
        method: 'PUT', headers: { 'Content-Type': 'image/jpeg' },
      };
    }));
    return c.json({ expires_at: expires, photos });
  });

  // ───────── §2.5 기록 제출 ─────────

  app.post('/v1/activities', async (c) => {
    await limit(c, 'activities', [[`dev:${device(c)}`, 10, 60], [`ip:${ip(c)}`, 120, 3600]]);
    const raw = await body(c);
    const a = v.activity(raw, now());
    const memberId = await memberFromHeader(c);
    if (a.entry.type === 'personal' && !memberId) throw new AppError('MEMBER_REQUIRED', '프로필을 먼저 만들어 주세요');

    // 1. 이미 받은 기록이면 그대로 (사진은 이미 옮겨졌다)
    const found = await db.call<{ activity_id: string; status: string } | null>('app_find_activity', [a.client_activity_id]);
    if (found) return c.json({ activity_id: found.activity_id, status: found.status }, 200);

    // 2. 사진 확인 후 보관 위치로 복사
    const day = new Date(String(raw.started_at));
    const folder = `photos/${day.toISOString().slice(0, 7)}/${a.client_activity_id}`;
    const photos = [];
    for (const p of a.photos) {
      const finalPath = `${folder}/${p.path.split('/').pop()}`;
      const head = (await storage.head(p.path)) ?? (await storage.head(finalPath));
      if (!head) throw new AppError('PHOTO_MISSING', '사진 올리기가 끝나지 않았어요');
      if (head.bytes > v.MAX_PHOTO_BYTES) throw invalid('사진이 너무 커요 (1MB 이하)', 'photos');
      if (await storage.head(p.path)) {
        if (jpegHasGps(await storage.readStart(p.path, 64 * 1024))) throw invalid('사진에 위치정보가 들어 있어요', 'photos');
        await storage.copy(p.path, finalPath);
      }
      photos.push({ path: finalPath, taken_at: p.taken_at, bytes: head.bytes });
    }

    // 3. DB에 저장 (그룹 확정·이상 표시·일정 연결은 DB 함수)
    const meta = {
      distance_m_server: a.type === 'plogging' && a.route.length > 1 ? serverDistance(a.route) : null,
      app_version: c.req.header('x-app-version') ?? null,
      platform: ['ios', 'android', 'web'].includes(c.req.header('x-platform') ?? '') ? c.req.header('x-platform') : null,
      device_hash: device(c) ? (await sha256(device(c))).slice(0, 32) : null,
    };
    const r = await db.call<{ activity_id: string; created: boolean; status: string; summary?: unknown }>(
      'app_submit_activity', [{ ...raw, photos }, memberId, meta]);

    // 4. 임시 사진 지우기 (실패해도 기록은 이미 저장됨)
    await Promise.allSettled(a.photos.map((p) => storage.remove(p.path)));

    return c.json({ activity_id: r.activity_id, status: r.status, ...(r.summary ? { summary: r.summary } : {}) }, r.created ? 201 : 200);
  });

  // ───────── §2.6 ~ 2.8 조회 ─────────

  app.get('/v1/members/me/records', async (c) => {
    await readLimit(c);
    const id = await requireMember(c);
    const lim = Math.min(Math.max(Number(c.req.query('limit') ?? 20) || 20, 1), 100);
    const cursor = c.req.query('cursor') || null;
    if (cursor && !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\|[0-9a-f-]{36}$/.test(cursor)) throw invalid('잘못된 값이에요', 'cursor');
    return c.json(await db.call('app_member_records', [id, cursor, lim]));
  });

  app.get('/v1/members/me/dashboard', async (c) => {
    await readLimit(c);
    const id = await requireMember(c);
    return c.json(await db.call('app_member_dashboard', [id]));
  });

  app.get('/v1/groups/search', async (c) => {
    await readLimit(c);
    const q = (c.req.query('q') ?? '').trim().slice(0, 30);
    if (!q) return c.json({ groups: [] });
    return c.json({ groups: await db.call('app_group_search', [q]) });
  });

  app.get('/v1/groups/:id/records', async (c) => {
    await readLimit(c);
    const id = v.uuid(c.req.param('id'), 'id')!;
    const r = await db.call('app_group_records', [id]);
    if (!r) throw new AppError('GROUP_NOT_FOUND', '그룹을 찾을 수 없어요');
    return c.json(r);
  });

  app.get('/v1/ranking', async (c) => {
    await readLimit(c);
    const q = c.req.query();
    const kind = q.kind ?? 'plogging';
    const scope = q.scope ?? 'group';
    const period = q.period ?? 'month';
    if (!['plogging', 'zero_recipe'].includes(kind)) throw invalid('잘못된 값이에요', 'kind');
    if (!['group', 'subgroup', 'member'].includes(scope)) throw invalid('잘못된 값이에요', 'scope');
    if (!['month', 'year', 'all'].includes(period)) throw invalid('잘못된 값이에요', 'period');
    const groupId = scope === 'subgroup' ? v.uuid(q.group_id, 'group_id') : null;
    if (q.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)) throw invalid('잘못된 값이에요', 'month');
    if (q.year && !/^\d{4}$/.test(q.year)) throw invalid('잘못된 값이에요', 'year');
    return c.json(await db.call('ranking', [kind, scope, groupId, period, q.month ?? null, q.year ? Number(q.year) : null]));
  });

  return app;
}

export function compareVersion(a: string, b: string) {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

function guardianPage(info: { nickname: string; consented: boolean } | null, justDone: boolean, needCheck = false) {
  const wrap = (inner: string) => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>지구롭게 보호자 동의</title>
<style>body{font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1b2b22;line-height:1.6}
h1{font-size:22px;color:#1F6B45}.box{background:#f3f7f4;border-radius:12px;padding:16px;margin:16px 0}
button{width:100%;padding:16px;font-size:18px;border:0;border-radius:12px;background:#1F6B45;color:#fff}
label{display:flex;gap:8px;align-items:flex-start;margin:16px 0}.warn{color:#b3261e}</style></head><body>${inner}</body></html>`;
  if (!info) return wrap('<h1>링크가 만료됐어요</h1><p>아이 휴대폰에서 동의 요청을 다시 만들어 주세요.</p>');
  if (info.consented || justDone) return wrap('<h1>동의가 완료됐어요</h1><p>이제 아이가 지구롭게를 쓸 수 있어요. 이 창을 닫아도 돼요.</p>');
  const nick = info.nickname.replace(/[<>&"']/g, '');
  return wrap(`<h1>보호자 동의</h1>
<p><b>${nick}</b> 님이 지구롭게(야탑유스센터 환경 활동 앱)에 가입하려고 해요. 만 14세 미만은 보호자 동의가 필요해요.</p>
<div class="box"><b>모으는 정보</b><br>닉네임, 성별, 나이, 소속 그룹, 활동 기록(경로·사진·쓰레기 개수와 무게)<br>
<b>쓰는 곳</b><br>환경 활동 성과 계산과 순위 표시<br><b>보관 기간</b><br>마지막 활동 후 3년. 탈퇴하면 개인 정보는 지우고 활동 기록과 사진은 남아요.</div>
<form method="post">${needCheck ? '<p class="warn">동의에 체크해 주세요.</p>' : ''}
<label><input type="checkbox" name="agree" value="yes"> 위 내용을 읽었고, 아이의 가입에 동의해요.</label>
<button type="submit">동의하기</button></form>`);
}
