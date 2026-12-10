// 요청 본문 모양 검사 (docs/04_API명세서.md §2.2·2.4·2.5의 표).
// DB를 봐야 하는 규칙(그룹 존재, 하루 횟수 등)은 DB 함수가 한다.
import { invalid } from './errors.ts';
import type { RoutePoint } from './geo.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NICK = /^[가-힣a-zA-Z0-9]{2,10}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export function obj(v: unknown): Obj {
  if (!isObj(v)) throw invalid('요청 형식이 잘못됐어요');
  return v;
}

export function uuid(v: unknown, field: string, optional = false): string | null {
  if (optional && (v === null || v === undefined || v === '')) return null;
  if (typeof v !== 'string' || !UUID.test(v)) throw invalid('잘못된 값이에요', field);
  return v.toLowerCase();
}

function time(v: unknown, field: string): Date {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(v)) throw invalid('시각 형식이 잘못됐어요', field);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw invalid('시각 형식이 잘못됐어요', field);
  return d;
}

// ───────── §2.2 프로필 ─────────

export function memberFields(b: Obj, partial: boolean) {
  const out: Obj = {};
  if (!partial || 'nickname' in b) {
    if (typeof b.nickname !== 'string' || !NICK.test(b.nickname)) throw invalid('닉네임은 한글·영문·숫자 2~10자예요', 'nickname');
    out.nickname = b.nickname;
  }
  if (!partial || 'gender' in b) {
    if (b.gender !== 'male' && b.gender !== 'female') throw invalid('성별을 골라 주세요', 'gender');
    out.gender = b.gender;
  }
  if (!partial || 'age' in b) {
    if (!isInt(b.age, 5, 100)) throw invalid('나이는 5~100 사이로 입력해 주세요', 'age');
    out.age = b.age;
  }
  if ('group_id' in b) out.group_id = uuid(b.group_id, 'group_id', true);
  if (partial && 'name' in b) {
    if (typeof b.name !== 'string' || !/^[가-힣a-zA-Z ]{2,20}$/.test(b.name.trim())) throw invalid('이름을 확인해 주세요 (한글·영문 2~20자)', 'name');
    out.name = b.name.trim();
  }
  if (partial && 'phone' in b) out.phone = phone(b.phone);
  if (partial && 'phone_owner' in b) {
    if (b.phone_owner !== 'self' && b.phone_owner !== 'guardian') throw invalid('잘못된 값이에요', 'phone_owner');
    out.phone_owner = b.phone_owner;
  }
  return out;
}

// ───────── §2.2a 회원가입·로그인 ─────────

const PHONE = /^01[0-9]{8,9}$/;
const NAME = /^[가-힣a-zA-Z ]{2,20}$/;

/** 연락처: 숫자만 남긴다 (010-1234-5678 → 01012345678) */
export function phone(v: unknown, field = 'phone'): string {
  const d = typeof v === 'string' ? v.replace(/[^0-9]/g, '') : '';
  if (!PHONE.test(d)) throw invalid('휴대폰 번호를 확인해 주세요 (예: 010-1234-5678)', field);
  return d;
}

export function password(v: unknown, field = 'password'): string {
  if (typeof v !== 'string' || v.length < 6) throw invalid('비밀번호는 6자 이상이에요', field);
  // bcrypt는 72바이트까지만 본다 (한글은 한 글자에 3바이트)
  if (v.length > 64 || new TextEncoder().encode(v).length > 72) throw invalid('비밀번호가 너무 길어요', field);
  if (!/[a-zA-Z]/.test(v) && !/[0-9]/.test(v)) throw invalid('비밀번호에 영문이나 숫자를 넣어 주세요', field);
  return v;
}

export function signupFields(b: Obj) {
  const nick = memberFields({ nickname: b.nickname, gender: b.gender, age: 10 }, false);
  if (typeof b.name !== 'string' || !NAME.test(b.name.trim())) throw invalid('이름을 확인해 주세요 (한글·영문 2~20자)', 'name');
  if (typeof b.birth_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.birth_date) || Number.isNaN(Date.parse(b.birth_date))) {
    throw invalid('생년월일을 확인해 주세요', 'birth_date');
  }
  if (b.phone_owner != null && b.phone_owner !== 'self' && b.phone_owner !== 'guardian') throw invalid('잘못된 값이에요', 'phone_owner');
  if (typeof b.consent_version !== 'string') throw invalid('동의가 필요해요', 'consent_version');
  return {
    name: b.name.trim(), gender: nick.gender, birth_date: b.birth_date, phone: phone(b.phone),
    phone_owner: b.phone_owner ?? 'self', nickname: nick.nickname, password: password(b.password),
    group_id: uuid(b.group_id, 'group_id', true), consent_version: b.consent_version,
  };
}

// ───────── §2.4 사진 업로드 주소 ─────────

export const MAX_PHOTO_BYTES = 1024 * 1024;

export function uploadRequest(b: Obj) {
  const caid = uuid(b.client_activity_id, 'client_activity_id')!;
  const photos = b.photos;
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 3) throw invalid('사진은 1~3장이에요', 'photos');
  const list = photos.map((p, i) => {
    const o = obj(p);
    if (typeof o.local_id !== 'string' || o.local_id.length < 1 || o.local_id.length > 40) throw invalid('잘못된 값이에요', `photos[${i}].local_id`);
    if (!isInt(o.bytes, 1, MAX_PHOTO_BYTES)) throw invalid('사진이 너무 커요 (1MB 이하)', `photos[${i}].bytes`);
    if (o.content_type !== 'image/jpeg') throw invalid('JPEG 사진만 올릴 수 있어요', `photos[${i}].content_type`);
    return { local_id: o.local_id, bytes: o.bytes as number };
  });
  return { client_activity_id: caid, photos: list };
}

// ───────── §2.5 기록 제출 ─────────

export type Rules = { max_per_gender: number; max_hours: number; weight_max_kg: number };

export function activity(b: Obj, now: Date) {
  const client_activity_id = uuid(b.client_activity_id, 'client_activity_id')!;
  const type = b.activity_type;
  if (type !== 'plogging' && type !== 'zero_recipe') throw invalid('잘못된 기록 종류예요', 'activity_type');
  const entry = obj(b.entry);
  if (entry.type !== 'group' && entry.type !== 'personal') throw invalid('잘못된 입구예요', 'entry.type');
  if (type === 'zero_recipe' && entry.type !== 'personal') throw invalid('제로 레시피는 개인 기록만 돼요', 'entry.type');

  if (entry.type === 'group') {
    uuid(entry.group_id, 'entry.group_id');
    uuid(entry.subgroup_id, 'entry.subgroup_id', true);
    if (!isInt(entry.male_count, 0, 99) || !isInt(entry.female_count, 0, 99)) throw invalid('인원을 확인해 주세요', 'entry');
    if ((entry.male_count as number) + (entry.female_count as number) < 1) throw invalid('인원은 1명 이상이에요', 'entry');
  }

  const started = time(b.started_at, 'started_at');
  const ended = time(b.ended_at, 'ended_at');
  if (type === 'plogging' && ended <= started) throw invalid('끝난 시각이 시작보다 빨라요', 'ended_at');
  if (ended.getTime() > now.getTime() + 5 * 60_000) throw invalid('미래 시각은 안 돼요', 'ended_at');
  if (started.getTime() < now.getTime() - 30 * 86_400_000) throw invalid('30일 지난 기록은 올릴 수 없어요', 'started_at');

  const photos = Array.isArray(b.photos) ? b.photos : [];
  if (photos.length > 3) throw invalid('사진은 3장까지예요', 'photos');
  const prefix = `incoming/${client_activity_id}/`;
  const photoList = photos.map((p, i) => {
    const o = obj(p);
    if (typeof o.path !== 'string' || !o.path.startsWith(prefix) || o.path.includes('..') || !/^[\w\-/.]+$/.test(o.path)) {
      throw invalid('사진 경로가 잘못됐어요', `photos[${i}].path`);
    }
    return { path: o.path, taken_at: time(o.taken_at, `photos[${i}].taken_at`).toISOString() };
  });

  if (type === 'zero_recipe') {
    uuid(b.zero_recipe_item_id, 'zero_recipe_item_id');
    if (photoList.length < 1) throw invalid('사진을 1장 찍어 주세요', 'photos');
    if (b.note != null && (typeof b.note !== 'string' || [...b.note].length > 50)) throw invalid('메모는 50자까지예요', 'note');
    return { client_activity_id, type, entry, photos: photoList, route: [] as RoutePoint[] };
  }

  // 플로깅
  if (typeof b.weight_kg !== 'number' || !(b.weight_kg >= 0.01) || Math.round(b.weight_kg * 100) !== +(b.weight_kg * 100).toFixed(6)) {
    throw invalid('무게를 확인해 주세요 (0.01kg 단위)', 'weight_kg');
  }
  const counts = Array.isArray(b.counts) ? b.counts : null;
  if (!counts) throw invalid('쓰레기 개수를 확인해 주세요', 'counts');
  const seen = new Set<string>();
  counts.forEach((c, i) => {
    const o = obj(c);
    const id = uuid(o.category_id, `counts[${i}].category_id`)!;
    if (seen.has(id)) throw invalid('같은 종류가 두 번 있어요', `counts[${i}]`);
    seen.add(id);
    if (!isInt(o.count, 0, 9999)) throw invalid('개수는 0~9999예요', `counts[${i}].count`);
  });
  const route = Array.isArray(b.route) ? b.route : [];
  if (route.length > 5000) throw invalid('경로 점이 너무 많아요', 'route');
  for (const p of route) {
    if (!Array.isArray(p) || p.length !== 4 || !p.every((x) => typeof x === 'number' && Number.isFinite(x))) {
      throw invalid('경로 형식이 잘못됐어요', 'route');
    }
  }
  if (!isInt(b.distance_m ?? 0, 0, 1_000_000)) throw invalid('거리를 확인해 주세요', 'distance_m');
  if (!isInt(b.gps_gap_count ?? 0, 0, 10_000)) throw invalid('잘못된 값이에요', 'gps_gap_count');
  if (b.photo_guide_mode != null && (typeof b.photo_guide_mode !== 'string' || !/^[a-z0-9_]{1,40}$/.test(b.photo_guide_mode))) {
    throw invalid('잘못된 값이에요', 'photo_guide_mode');
  }
  return { client_activity_id, type, entry, photos: photoList, route: route as RoutePoint[] };
}
