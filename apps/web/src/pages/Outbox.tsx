// 아직 센터로 보내지 못한 기록: 다시 보내기·버리기
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { discard, onOutboxChange, pendingRows, retry, type OutboxRow } from '../lib/upload';
import { useStore } from '../lib/store';
import { Button, Card, Confirm, Screen, Sub } from '../ui';

/** 못 보낸 기록 수 (첫 화면 안내용) */
export function usePending(): OutboxRow[] {
  const member = useStore((s) => s.member);
  const [rows, setRows] = useState<OutboxRow[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => { pendingRows().then((r) => alive && setRows(r)).catch(() => {}); };
    load();
    const off = onOutboxChange(load);
    return () => { alive = false; off(); };
  }, [member?.member_id]);
  return rows;
}

export function PendingBanner() {
  const nav = useNavigate();
  const rows = usePending();
  if (rows.length === 0) return null;
  const failed = rows.filter((r) => r.status === 'failed').length;
  return (
    <button type="button" className={`notice ${failed ? 'warn' : 'info'} row`} style={{ width: '100%', textAlign: 'left', minHeight: 48 }} onClick={() => nav('/outbox')}>
      <span className="grow">{failed ? `보내지 못한 기록 ${rows.length}건이 있어요` : `보낼 기록 ${rows.length}건이 기다리고 있어요`}</span><span aria-hidden>›</span>
    </button>
  );
}

const kindText = (r: OutboxRow) => {
  const p = r.body.payload as { activity_type?: string; entry?: { type?: string } };
  const what = p.activity_type === 'zero_recipe' ? '제로 레시피' : '플로깅';
  return `${p.entry?.type === 'group' ? '그룹 ' : ''}${what}`;
};

export function OutboxPage() {
  const rows = usePending();
  const [busy, setBusy] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  return (
    <Screen title="보낼 기록">
      <Sub>인터넷이 연결되고 이 화면(앱)이 열려 있을 때 센터로 보내요. 아이폰은 앱을 닫으면 보내지 못하니 가끔 열어 주세요.</Sub>
      {rows.length === 0 ? <div className="notice ok">모든 기록을 센터로 보냈어요.</div> : null}
      {rows.map((r) => (
        <Card key={r.activity_id}>
          <div className="row">
            <b className="grow">{kindText(r)}</b>
            <span className="sub num">{new Date(r.created_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <p className={r.status === 'failed' ? 'err' : 'sub'}>
            {r.status === 'failed' ? `보내지 못했어요: ${r.last_error ?? ''}` : r.status === 'sending' ? '보내는 중…' : r.last_error ? `다시 보낼게요 (${r.last_error})` : navigator.onLine ? '보낼 차례를 기다려요' : '인터넷이 연결되면 보낼게요'}
          </p>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <Button small kind="secondary" className="grow" disabled={busy === r.activity_id}
              onClick={async () => { setBusy(r.activity_id); await retry(r.activity_id).catch(() => {}); setBusy(null); }}>{busy === r.activity_id ? '보내는 중…' : '지금 보내기'}</Button>
            <Button small kind="danger" className="grow" onClick={() => setDrop(r.activity_id)}>버리기</Button>
          </div>
        </Card>
      ))}
      <Confirm open={!!drop} title="이 기록을 버릴까요?" body="버리면 센터로 보내지 않고 사진도 지워요. 되돌릴 수 없어요." ok="버리기" danger
        onOk={async () => { if (drop) await discard(drop); setDrop(null); }} onCancel={() => setDrop(null)} />
    </Screen>
  );
}
