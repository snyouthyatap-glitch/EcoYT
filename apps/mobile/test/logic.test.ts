// 실행: node --experimental-strip-types --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOf, birthOk, compareVersion, formatBirth, formatPhone, phoneOk } from '../src/lib/date.ts';
import { fitView, tilesFor, toView } from '../src/lib/tiles.ts';
import { layoutGrid, buttonHeight } from '../src/lib/plogging/grid.ts';
import { acceptPoint, totalDistance, gapCount, downsample, splitSegments } from '../src/lib/location/filter.ts';
import { ploggingCarbonKg, comparisonText } from '../src/lib/carbon.ts';
import type { RoutePoint } from '../src/lib/types.ts';

const it = (id: string, is_wide = false) => ({ id, is_wide });

test('기본 5종: 2·2·넓게', () => {
  const rows = layoutGrid([it('꽁초'), it('캔'), it('플라스틱'), it('비닐'), it('일반', true)]);
  assert.deepEqual(rows.map((r) => r.map((c) => c.id + (c.wide ? '*' : ''))), [['꽁초', '캔'], ['플라스틱', '비닐'], ['일반*']]);
});

test('한 칸이 남으면 넓게', () => {
  const rows = layoutGrid([it('a'), it('b'), it('c'), it('w', true)]);
  assert.deepEqual(rows.map((r) => r.map((c) => c.id + (c.wide ? '*' : ''))), [['a', 'b'], ['c*'], ['w*']]);
});

test('8개까지만', () => {
  const rows = layoutGrid('abcdefghij'.split('').map((x) => it(x)));
  assert.equal(rows.flat().length, 8);
});

test('버튼 높이 최소 56', () => {
  assert.equal(buttonHeight(300, 3, 8), 94);
  assert.equal(buttonHeight(100, 4, 8), 56);
});

const P = (lat: number, lng: number, t: number, acc = 5): RoutePoint => [lat, lng, t, acc];

test('정확도 나쁜 점·순간이동 버림', () => {
  assert.equal(acceptPoint(undefined, P(37.41, 127.12, 0, 80)), false);
  assert.equal(acceptPoint(P(37.41, 127.12, 0), P(37.411, 127.12, 5)), false); // 111m/5s
  assert.equal(acceptPoint(P(37.41, 127.12, 0), P(37.41005, 127.12, 5)), true);
});

test('끊긴 구간 사이 거리는 더하지 않음', () => {
  const pts = [P(37.41, 127.12, 0), P(37.4101, 127.12, 10), P(37.42, 127.12, 200), P(37.4201, 127.12, 210)];
  assert.equal(splitSegments(pts).length, 2);
  assert.equal(gapCount(pts), 1);
  assert.equal(totalDistance(pts), 22);
});

test('5,000점으로 줄이기', () => {
  const pts = Array.from({ length: 12000 }, (_, i) => P(37.41, 127.12, i));
  const d = downsample(pts);
  assert.equal(d.length, 5000);
  assert.equal(d[0][2], 0);
  assert.equal(d[4999][2], 11999);
});

const carbon = { per_item: { can: 0.13, plastic: 0.018, cig: 0 }, walk_per_km: 0, zero_recipe: {} };

test('탄소: 개수 × 1개당', () => {
  assert.equal(ploggingCarbonKg({ can: 5, plastic: 10, cig: 30 }, 1500, carbon), 0.83);
});

test('쉬운 비유', () => {
  const items = [{ unit_kg: 0.08, text: '페트병 {n}개' }, { unit_kg: 6.6, text: '소나무 {n}그루' }];
  assert.equal(comparisonText(0.8, items), '페트병 10개');
  assert.equal(comparisonText(13.2, items), '소나무 2그루');
  assert.equal(comparisonText(0.04, items), '페트병 0.5개');
});

test('생년월일: 달력에 있는 날, 오늘까지, 만 3~110세', () => {
  const now = new Date(2026, 11, 29);
  assert.equal(formatBirth('20150803'), '2015-08-03');
  assert.equal(birthOk('2015-08-03', now), true);
  assert.equal(birthOk('2015-02-30', now), false);
  assert.equal(birthOk('2027-01-01', now), false);
  assert.equal(birthOk('2025-01-01', now), false);
  assert.equal(ageOf('2012-12-30', now), 13);
  assert.equal(ageOf('2012-12-29', now), 14);
});

test('연락처 표시와 버전 비교', () => {
  assert.equal(formatPhone('01012345678'), '010-1234-5678');
  assert.equal(formatPhone('0111234567'), '011-123-4567');
  assert.equal(phoneOk('0212345678'), false);
  assert.ok(compareVersion('1.2.0', '1.10.0') < 0);
  assert.equal(compareVersion('1.0.0', '1.0'), 0);
});

test('경로 지도: 경로 전체가 상자 안에 들어오고 지도 조각이 상자를 덮는다', () => {
  const pts: RoutePoint[] = [[37.41, 127.12, 0, 5], [37.42, 127.13, 60, 5], [37.405, 127.128, 120, 5]];
  const v = fitView(pts, 300, 200, 20);
  for (const p of pts) {
    const [x, y] = toView(v, p);
    assert.ok(x >= 19 && x <= 281 && y >= 19 && y <= 181, `${x},${y}`);
  }
  const t = tilesFor(v);
  assert.ok(Math.min(...t.map((a) => a.x)) <= 0 && Math.max(...t.map((a) => a.x + a.size)) >= 300);
  assert.ok(Math.min(...t.map((a) => a.y)) <= 0 && Math.max(...t.map((a) => a.y + a.size)) >= 200);
  assert.ok(t.length <= 12);
  // 제자리에 서 있던 기록도 계산이 깨지지 않는다
  const one = fitView([pts[0]], 300, 200, 20, 18);
  assert.ok(one.z <= 19 && toView(one, pts[0]).every(Number.isFinite));
});
