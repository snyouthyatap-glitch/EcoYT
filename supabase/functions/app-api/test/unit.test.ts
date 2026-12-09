import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersion } from '../src/app.ts';
import { AppError } from '../src/errors.ts';
import { jpegHasGps } from '../src/exif.ts';
import { serverDistance, type RoutePoint } from '../src/geo.ts';
import * as v from '../src/validate.ts';
import { jpeg } from './jpeg.ts';

test('앱 버전 비교', () => {
  assert.ok(compareVersion('0.1.0', '0.2.0') < 0);
  assert.ok(compareVersion('1.10.0', '1.9.9') > 0);
  assert.equal(compareVersion('1.0', '1.0.0'), 0);
});

test('EXIF GPS 확인', () => {
  assert.equal(jpegHasGps(jpeg({ gps: false })), false);
  assert.equal(jpegHasGps(jpeg({ gps: true })), true);
  assert.equal(jpegHasGps(jpeg({ gps: true, bigEndian: true })), true);
  assert.equal(jpegHasGps(new Uint8Array([1, 2, 3])), false);
});

test('서버 거리 재계산: 정확도 나쁜 점·순간이동은 빼고 60초 공백은 잇지 않는다', () => {
  const t0 = 1_800_000_000;
  const route: RoutePoint[] = [
    [37.4112, 127.1281, t0, 5],
    [37.4113, 127.1281, t0 + 10, 5], // 약 11m
    [37.5, 127.2, t0 + 20, 5], // 순간이동 → 버림
    [37.4114, 127.1281, t0 + 20, 80], // 정확도 나쁨 → 버림
    [37.4114, 127.1281, t0 + 30, 5], // 약 11m
    [37.4200, 127.1281, t0 + 200, 5], // 공백 뒤 → 거리 안 셈
  ];
  const d = serverDistance(route);
  assert.ok(d >= 20 && d <= 24, `got ${d}`);
});

const now = new Date('2026-12-09T06:00:00Z');
const caid = '8f1c0000-0000-4000-8000-000000000001';
const base = {
  client_activity_id: caid, activity_type: 'plogging',
  entry: { type: 'group', group_id: '8f1c0000-0000-4000-8000-000000000002', subgroup_id: null, male_count: 3, female_count: 2 },
  started_at: '2026-12-09T10:03:00+09:00', ended_at: '2026-12-09T10:45:12+09:00',
  distance_m: 1612, gps_gap_count: 0, route: [], counts: [], weight_kg: 2.35,
  photos: [{ path: `incoming/${caid}/a.jpg`, taken_at: '2026-12-09T10:44:50+09:00' }],
};
const code = (fn: () => unknown) => {
  try { fn(); } catch (e) { return (e as AppError).field ?? (e as AppError).code; }
  return 'ok';
};

test('기록 제출 검사', () => {
  assert.equal(code(() => v.activity(base, now)), 'ok');
  assert.equal(code(() => v.activity({ ...base, weight_kg: undefined }, now)), 'weight_kg');
  assert.equal(code(() => v.activity({ ...base, weight_kg: 2.355 }, now)), 'weight_kg');
  assert.equal(code(() => v.activity({ ...base, ended_at: base.started_at }, now)), 'ended_at');
  assert.equal(code(() => v.activity({ ...base, ended_at: '2026-12-09T23:00:00+09:00' }, now)), 'ended_at');
  assert.equal(code(() => v.activity({ ...base, started_at: '2026-10-01T10:00:00+09:00' }, now)), 'started_at');
  assert.equal(code(() => v.activity({ ...base, entry: { ...base.entry, male_count: 0, female_count: 0 } }, now)), 'entry');
  assert.equal(code(() => v.activity({ ...base, photos: [{ path: 'incoming/other/a.jpg', taken_at: base.ended_at }] }, now)), 'photos[0].path');
  assert.equal(code(() => v.activity({ ...base, photos: [{ path: `incoming/${caid}/../x.jpg`, taken_at: base.ended_at }] }, now)), 'photos[0].path');
  assert.equal(code(() => v.activity({ ...base, route: [[1, 2, 3]] }, now)), 'route');
  // 제로 레시피는 개인만, 사진 1장 필수
  const z = { ...base, activity_type: 'zero_recipe', entry: { type: 'personal' }, zero_recipe_item_id: caid };
  assert.equal(code(() => v.activity(z, now)), 'ok');
  assert.equal(code(() => v.activity({ ...z, photos: [] }, now)), 'photos');
  assert.equal(code(() => v.activity({ ...z, entry: base.entry }, now)), 'entry.type');
  assert.equal(code(() => v.activity({ ...z, note: '가'.repeat(51) }, now)), 'note');
});

test('프로필·업로드 검사', () => {
  assert.equal(code(() => v.memberFields({ nickname: '초록발자국', gender: 'female', age: 12 }, false)), 'ok');
  assert.equal(code(() => v.memberFields({ nickname: '초', gender: 'female', age: 12 }, false)), 'nickname');
  assert.equal(code(() => v.memberFields({ nickname: '초록<b>', gender: 'female', age: 12 }, false)), 'nickname');
  assert.equal(code(() => v.memberFields({ nickname: '초록', gender: 'x', age: 12 }, false)), 'gender');
  assert.equal(code(() => v.memberFields({ nickname: '초록', gender: 'male', age: 4 }, false)), 'age');
  assert.equal(code(() => v.memberFields({ age: 15 }, true)), 'ok');
  const up = { client_activity_id: caid, photos: [{ local_id: 'p1', bytes: 1000, content_type: 'image/jpeg' }] };
  assert.equal(code(() => v.uploadRequest(up)), 'ok');
  assert.equal(code(() => v.uploadRequest({ ...up, photos: [] })), 'photos');
  assert.equal(code(() => v.uploadRequest({ ...up, photos: [{ ...up.photos[0], bytes: 2_000_000 }] })), 'photos[0].bytes');
  assert.equal(code(() => v.uploadRequest({ ...up, photos: [{ ...up.photos[0], content_type: 'image/png' }] })), 'photos[0].content_type');
});
