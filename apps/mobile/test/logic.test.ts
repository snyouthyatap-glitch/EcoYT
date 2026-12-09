// 실행: node --experimental-strip-types --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
