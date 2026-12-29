// 폰 저장소 (docs/02_시스템설계서.md §6.2). 앱이 꺼져도 기록을 잃지 않게 바로바로 저장한다.
import { openDatabaseSync } from 'expo-sqlite';
import type { RoutePoint } from './types';

const db = openDatabaseSync('jigurobge-v1.db');
db.execSync(`
  pragma journal_mode = wal;
  create table if not exists kv (key text primary key, value text not null);
  create table if not exists points (activity_id text not null, lat real, lng real, t integer, acc real);
  create index if not exists points_activity on points (activity_id, t);
  create table if not exists outbox (
    activity_id text primary key, body text not null, status text not null default 'waiting',
    tries integer not null default 0, next_try_at integer not null default 0, last_error text,
    created_at integer not null default 0
  );
`);

export function kvGet<T>(key: string): T | null {
  const row = db.getFirstSync<{ value: string }>('select value from kv where key = ?', key);
  return row ? (JSON.parse(row.value) as T) : null;
}
export function kvSet(key: string, value: unknown): void {
  if (value === null || value === undefined) db.runSync('delete from kv where key = ?', key);
  else db.runSync('insert or replace into kv (key, value) values (?, ?)', key, JSON.stringify(value));
}

export function addPoint(activityId: string, p: RoutePoint): void {
  db.runSync('insert into points (activity_id, lat, lng, t, acc) values (?, ?, ?, ?, ?)', activityId, p[0], p[1], p[2], p[3]);
}
export function loadPoints(activityId: string): RoutePoint[] {
  return db.getAllSync<{ lat: number; lng: number; t: number; acc: number }>(
    'select lat, lng, t, acc from points where activity_id = ? order by t', activityId,
  ).map((r) => [r.lat, r.lng, r.t, r.acc]);
}
export function deletePoints(activityId: string): void {
  db.runSync('delete from points where activity_id = ?', activityId);
}

export type OutboxRow = {
  activity_id: string; body: string; status: 'waiting' | 'sending' | 'done' | 'failed';
  tries: number; next_try_at: number; last_error: string | null; created_at: number;
};
export function outboxAdd(activityId: string, body: unknown): void {
  db.runSync('insert or replace into outbox (activity_id, body, created_at) values (?, ?, ?)', activityId, JSON.stringify(body), Date.now());
}
export function outboxAll(): OutboxRow[] {
  return db.getAllSync<OutboxRow>('select * from outbox order by created_at desc');
}
export function outboxGet(activityId: string): OutboxRow | null {
  return db.getFirstSync<OutboxRow>('select * from outbox where activity_id = ?', activityId);
}
export function outboxDelete(activityId: string): void {
  db.runSync('delete from outbox where activity_id = ?', activityId);
}
export function outboxUpdate(activityId: string, patch: Partial<Pick<OutboxRow, 'status' | 'tries' | 'next_try_at' | 'last_error'>>): void {
  const cur = outboxGet(activityId);
  if (!cur) return;
  const n = { ...cur, ...patch };
  db.runSync('update outbox set status = ?, tries = ?, next_try_at = ?, last_error = ? where activity_id = ?',
    n.status, n.tries, n.next_try_at, n.last_error, activityId);
}
