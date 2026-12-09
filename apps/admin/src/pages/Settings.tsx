// ADM-07 설정: 쓰레기 종류, 제로 레시피 항목, 이달의 미션, 사진 안내 방식
import { useCallback, useEffect, useState } from 'react';
import * as api from '../api/admin';
import type { AdminConfig } from '../api/types';
import { Badge, Button, Card, ErrorText, Field, Modal } from '../components/ui';
import { todayKst } from '../labels';

type Cat = AdminConfig['categories'][number];
type Zero = AdminConfig['zero_items'][number];

export default function Settings() {
  const [cfg, setCfg] = useState<AdminConfig | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cat, setCat] = useState<Partial<Cat> | null>(null);
  const [zero, setZero] = useState<Partial<Zero> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => { api.getConfig().then(setCfg).catch(setError); }, []);
  useEffect(load, [load]);
  const act = async (fn: () => Promise<unknown>, msg = '저장했어요') => {
    setError(null);
    try { await fn(); setNotice(msg); load(); } catch (e) { setError(e); }
  };
  if (!cfg) return <div className="page"><ErrorText error={error} /></div>;

  const active = cfg.categories.filter((c) => c.is_active);
  const move = (i: number, d: number) => {
    const ids = active.map((c) => c.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    void act(() => api.reorderCategories(ids), '순서를 바꿨어요');
  };
  const guide = String(cfg.settings['photo.guide_mode'] ?? 'bag');
  const thisMonth = todayKst().slice(0, 7);
  const nextMonth = (() => { const [y, m] = thisMonth.split('-').map(Number); return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7); })();

  return (
    <div className="page">
      <div className="page-head"><h2>설정</h2></div>
      {notice && <div className="notice" onClick={() => setNotice(null)}>{notice}</div>}
      <ErrorText error={error} />

      <Card title={`쓰레기 종류 (사용 중 ${active.length}/8)`} actions={<Button small kind="primary" disabled={active.length >= 8} onClick={() => setCat({ is_active: true, is_wide: false, carbon_kg_per_item: 0 })}>종류 추가</Button>}>
        <p className="muted small">앱의 개수 버튼이 이 순서로 나와요. 1개당 탄소 값을 바꾸면 오늘부터 적용되고, 지난 기록은 그때 값으로 계산돼요.</p>
        <table className="table">
          <thead><tr><th>순서</th><th>이름</th><th>버튼</th><th>1개당 줄인 탄소</th><th>상태</th><th></th></tr></thead>
          <tbody>
            {cfg.categories.map((c) => {
              const i = active.findIndex((x) => x.id === c.id);
              return (
                <tr key={c.id} className={c.is_active ? '' : 'dim'}>
                  <td>{c.is_active && <><button className="link" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                    <button className="link" disabled={i === active.length - 1} onClick={() => move(i, 1)}>▼</button></>}</td>
                  <td>{c.name}</td>
                  <td>{c.is_wide ? '넓게' : '보통'}</td>
                  <td>{Number(c.carbon_kg_per_item)}kg</td>
                  <td>{c.is_active ? <Badge tone="green">사용 중</Badge> : <Badge>쉬는 중</Badge>}</td>
                  <td><Button small onClick={() => setCat(c)}>수정</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card title="제로 레시피 항목" actions={<Button small kind="primary" onClick={() => setZero({ is_active: true, points: 10, carbon_kg: 0 })}>항목 추가</Button>}>
        <table className="table">
          <thead><tr><th>이름</th><th>점수</th><th>1회 줄인 탄소</th><th>하루 제한</th><th>사진 안내</th><th>상태</th><th></th></tr></thead>
          <tbody>
            {cfg.zero_items.map((z) => (
              <tr key={z.id} className={z.is_active ? '' : 'dim'}>
                <td>{z.name}</td><td>{z.points}점</td><td>{Number(z.carbon_kg)}kg</td><td>{z.daily_limit ?? '없음'}</td>
                <td className="left small">{z.guide_text}</td>
                <td>{z.is_active ? <Badge tone="green">사용 중</Badge> : <Badge>쉬는 중</Badge>}</td>
                <td><Button small onClick={() => setZero(z)}>수정</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid2">
        <Card title="이달의 미션">
          {[thisMonth, nextMonth].map((m) => <MissionRow key={m} month={m} cfg={cfg} onSave={(x) => act(() => api.setMission(x))} />)}
          <p className="muted small">미션 항목을 실천하면 기본 점수에 보너스 점수가 더해져요.</p>
        </Card>
        <Card title="사진 안내 방식">
          <p className="muted small">플로깅을 끝낼 때 앱이 어떤 사진을 찍으라고 안내할지 정해요.</p>
          <div className="radio-list">
            {[['bag', '봉투 사진', '모은 쓰레기 봉투를 찍고 무게는 직접 입력'], ['scale', '저울 사진', '저울에 올린 봉투를 찍어 무게가 보이게']].map(([k, t, d]) => (
              <label key={k} className={`radio${guide === k ? ' on' : ''}`}>
                <input type="radio" name="guide" checked={guide === k} onChange={() => act(() => api.setSetting('photo.guide_mode', k))} />
                <span><strong>{t}</strong><span className="muted small">{d}</span></span>
              </label>
            ))}
          </div>
        </Card>
      </div>

      {cat && <CategoryForm value={cat} onClose={() => setCat(null)} onSave={async (c, carbonChanged) => {
        await act(async () => {
          const r = await api.upsertCategory({ id: c.id, name: c.name!, is_wide: c.is_wide, is_active: c.is_active, carbon_kg_per_item: c.carbon_kg_per_item });
          if (c.id && carbonChanged) await api.setCategoryValue(r.id, Number(c.carbon_kg_per_item));
        });
        setCat(null);
      }} />}
      {zero && <ZeroForm value={zero} onClose={() => setZero(null)} onSave={async (z, valueChanged) => {
        await act(async () => {
          const r = await api.upsertZeroItem({ id: z.id, name: z.name!, is_active: z.is_active, guide_text: z.guide_text, daily_limit: z.daily_limit ?? null,
            points: z.points, carbon_kg: z.carbon_kg });
          if (z.id && valueChanged) await api.setZeroItemValue(r.id, Number(z.points), Number(z.carbon_kg));
        });
        setZero(null);
      }} />}
    </div>
  );
}

function MissionRow({ month, cfg, onSave }: { month: string; cfg: AdminConfig; onSave: (m: { month: string; item_id: string | null; title?: string; bonus_points?: number }) => void }) {
  const cur = cfg.missions.find((m) => m.month === month);
  const [item, setItem] = useState(cur?.item_id ?? '');
  const [title, setTitle] = useState(cur?.title ?? '');
  const [bonus, setBonus] = useState(cur?.bonus_points ?? 5);
  return (
    <div className="mission">
      <strong>{Number(month.slice(5))}월</strong>
      <select value={item} onChange={(e) => setItem(e.target.value)} aria-label="미션 항목">
        <option value="">미션 없음</option>
        {cfg.zero_items.filter((z) => z.is_active).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
      </select>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${Number(month.slice(5))}월은 대중교통 타기!`} aria-label="미션 문구" />
      <input type="number" min={0} value={bonus} onChange={(e) => setBonus(Number(e.target.value))} className="num" aria-label="보너스 점수" />점
      <Button small onClick={() => onSave({ month, item_id: item || null, title, bonus_points: bonus })}>저장</Button>
    </div>
  );
}

function CategoryForm({ value, onClose, onSave }: { value: Partial<Cat>; onClose: () => void; onSave: (c: Partial<Cat>, carbonChanged: boolean) => void }) {
  const [c, setC] = useState(value);
  return (
    <Modal title={value.id ? '쓰레기 종류 수정' : '쓰레기 종류 추가'} onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button><Button kind="primary" disabled={!c.name?.trim()} onClick={() => onSave(c, Number(c.carbon_kg_per_item) !== Number(value.carbon_kg_per_item))}>저장</Button></>}>
      <Field label="이름 (6자까지)"><input maxLength={6} value={c.name ?? ''} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
      <Field label="1개당 줄인 탄소 (kg)" hint={value.id ? '바꾸면 오늘부터 적용돼요' : undefined}>
        <input type="number" step="0.0001" min={0} value={c.carbon_kg_per_item ?? 0} onChange={(e) => setC({ ...c, carbon_kg_per_item: Number(e.target.value) })} />
      </Field>
      <label className="check"><input type="checkbox" checked={!!c.is_wide} onChange={(e) => setC({ ...c, is_wide: e.target.checked })} />앱에서 버튼을 넓게 (한 줄 전체)</label>
      <label className="check"><input type="checkbox" checked={c.is_active !== false} onChange={(e) => setC({ ...c, is_active: e.target.checked })} />사용 중</label>
    </Modal>
  );
}

function ZeroForm({ value, onClose, onSave }: { value: Partial<Zero>; onClose: () => void; onSave: (z: Partial<Zero>, valueChanged: boolean) => void }) {
  const [z, setZ] = useState(value);
  const changed = Number(z.points) !== Number(value.points) || Number(z.carbon_kg) !== Number(value.carbon_kg);
  return (
    <Modal title={value.id ? '제로 레시피 항목 수정' : '제로 레시피 항목 추가'} onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button><Button kind="primary" disabled={!z.name?.trim()} onClick={() => onSave(z, changed)}>저장</Button></>}>
      <Field label="이름"><input value={z.name ?? ''} onChange={(e) => setZ({ ...z, name: e.target.value })} placeholder="텀블러 사용" /></Field>
      <div className="row">
        <Field label="점수"><input type="number" min={0} value={z.points ?? 0} onChange={(e) => setZ({ ...z, points: Number(e.target.value) })} /></Field>
        <Field label="1회 줄인 탄소 (kg)"><input type="number" step="0.001" min={0} value={z.carbon_kg ?? 0} onChange={(e) => setZ({ ...z, carbon_kg: Number(e.target.value) })} /></Field>
      </div>
      {value.id && changed && <p className="muted small">점수·탄소 값은 오늘부터 적용돼요.</p>}
      <Field label="사진 안내 문구"><input value={z.guide_text ?? ''} onChange={(e) => setZ({ ...z, guide_text: e.target.value })} placeholder="텀블러에 음료를 담은 모습을 찍어 주세요" /></Field>
      <Field label="하루 제한 (비우면 없음)"><input type="number" min={1} value={z.daily_limit ?? ''} onChange={(e) => setZ({ ...z, daily_limit: e.target.value ? Number(e.target.value) : null })} /></Field>
      <label className="check"><input type="checkbox" checked={z.is_active !== false} onChange={(e) => setZ({ ...z, is_active: e.target.checked })} />사용 중</label>
    </Modal>
  );
}
