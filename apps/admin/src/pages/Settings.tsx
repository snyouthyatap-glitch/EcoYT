// ADM-07 설정: 쓰레기 종류, 제로 레시피 항목, 이달의 미션, 사진 안내 방식
import { useCallback, useEffect, useState } from 'react';
import * as api from '../api/admin';
import type { AdminConfig, PhotoGuide } from '../api/types';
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
  const [photo, setPhoto] = useState<Partial<PhotoGuide> | null>(null);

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
  const remove = (used: boolean, name: string, fn: () => Promise<unknown>) => {
    if (used) { setError(new Error(`'${name}'은(는) 이미 기록에 쓰여서 지울 수 없어요. 수정에서 '사용 중'을 끄면 앱에서 빠져요.`)); return; }
    if (confirm(`'${name}'을(를) 지울까요? 되돌릴 수 없어요.`)) void act(fn, '지웠어요');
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
                  <td>{c.is_active && <><span className="order"><button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${c.name} 위로`}>▲</button>
                    <button className="icon-btn" disabled={i === active.length - 1} onClick={() => move(i, 1)} aria-label={`${c.name} 아래로`}>▼</button></span></>}</td>
                  <td>{c.name}</td>
                  <td>{c.is_wide ? '넓게' : '보통'}</td>
                  <td>{Number(c.carbon_kg_per_item)}kg</td>
                  <td>{c.is_active ? <Badge tone="green">사용 중</Badge> : <Badge>쉬는 중</Badge>}</td>
                  <td className="actions"><Button small onClick={() => setCat(c)}>수정</Button>
                    <Button small kind="danger" onClick={() => remove(c.used, c.name, () => api.deleteCategory(c.id))}>지우기</Button></td>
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
                <td className="actions"><Button small onClick={() => setZero(z)}>수정</Button>
                  <Button small kind="danger" onClick={() => remove(z.used, z.name, () => api.deleteZeroItem(z.id))}>지우기</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid2">
        <Card title="이달의 미션">
          {[thisMonth, nextMonth].map((m) => <MissionRow key={m} month={m} cfg={cfg} onSave={(x) => act(() => api.setMission(x), x.item_id ? '저장했어요' : '미션을 지웠어요')} />)}
          <p className="muted small">미션 항목을 실천하면 기본 점수에 보너스 점수가 더해져요.</p>
        </Card>
        <Card title="사진 안내 방식" actions={<Button small kind="primary" onClick={() => setPhoto({ is_active: true, box_text: null })}>추가</Button>}>
          <p className="muted small">플로깅을 끝낼 때 앱이 어떤 사진을 찍으라고 안내할지 정해요. 하나를 골라 주세요.</p>
          <div className="radio-list">
            {cfg.photo_guides.map((g) => (
              <div key={g.code} className={`radio${guide === g.code ? ' on' : ''}${g.is_active ? '' : ' off'}`}>
                <label className="radio-main">
                  <input type="radio" name="guide" disabled={!g.is_active} checked={guide === g.code}
                    onChange={() => act(() => api.setSetting('photo.guide_mode', g.code), `'${g.name}'으로 바꿨어요`)} />
                  <span><strong>{g.name}{!g.is_active && <Badge>쉬는 중</Badge>}</strong>
                    {g.description && <span className="muted small">{g.description}</span>}
                    <span className="muted small">앱 안내: “{g.camera_text}”{g.box_text ? ` · 사진 칸: “${g.box_text}”` : ''}</span></span>
                </label>
                <span className="radio-actions">
                  <Button small onClick={() => setPhoto(g)}>수정</Button>
                  <Button small kind="danger" disabled={guide === g.code} title={guide === g.code ? '지금 쓰는 방식은 지울 수 없어요' : undefined}
                    onClick={() => {
                      if (g.used) { setError(new Error(`'${g.name}'은 기록에 쓰인 방식이라 지울 수 없어요. 수정에서 '사용 중'을 끄면 앱에서 고를 수 없게 돼요.`)); return; }
                      if (confirm(`'${g.name}'을 지울까요?`)) void act(() => api.deletePhotoGuide(g.code), '지웠어요');
                    }}>지우기</Button>
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <RulesCard settings={cfg.settings} onSave={(changes) => act(async () => { for (const [k, v] of changes) await api.setSetting(k, v); })} />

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
      {photo && <PhotoGuideForm value={photo} current={guide === photo.code} onClose={() => setPhoto(null)} onSave={async (g) => {
        await act(() => api.upsertPhotoGuide({ code: g.code, name: g.name!.trim(), description: g.description ?? '', camera_text: g.camera_text!.trim(),
          box_text: g.box_text?.trim() || null, is_active: g.is_active !== false }));
        setPhoto(null);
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
      {cur && <Button small kind="danger" onClick={() => { if (confirm(`${Number(month.slice(5))}월 미션을 지울까요?`)) { setItem(''); onSave({ month, item_id: null }); } }}>지우기</Button>}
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

function PhotoGuideForm({ value, current, onClose, onSave }: { value: Partial<PhotoGuide>; current: boolean; onClose: () => void; onSave: (g: Partial<PhotoGuide>) => void }) {
  const [g, setG] = useState(value);
  const [box, setBox] = useState(!!value.box_text);
  return (
    <Modal title={value.code ? '사진 안내 방식 수정' : '사진 안내 방식 추가'} onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button>
        <Button kind="primary" disabled={!g.name?.trim() || !g.camera_text?.trim() || (box && !g.box_text?.trim())}
          onClick={() => onSave({ ...g, box_text: box ? g.box_text : null })}>저장</Button></>}>
      <Field label="이름"><input value={g.name ?? ''} onChange={(e) => setG({ ...g, name: e.target.value })} placeholder="저울 사진" /></Field>
      <Field label="설명 (관리자 화면에만 보여요)"><input value={g.description ?? ''} onChange={(e) => setG({ ...g, description: e.target.value })} placeholder="저울에 올린 봉투를 찍어 무게가 보이게" /></Field>
      <Field label="앱 촬영 화면 안내 문구"><input value={g.camera_text ?? ''} onChange={(e) => setG({ ...g, camera_text: e.target.value })} placeholder="봉투를 저울에 올리고, 저울 숫자가 보이게 찍어 주세요" /></Field>
      <label className="check"><input type="checkbox" checked={box} onChange={(e) => setBox(e.target.checked)} />사진 가운데에 맞춤 칸 보여 주기 (예: 저울 숫자를 칸 안에)</label>
      {box && <Field label="칸 안에 쓸 말"><input value={g.box_text ?? ''} onChange={(e) => setG({ ...g, box_text: e.target.value })} placeholder="저울 숫자를 이 칸에" /></Field>}
      <label className="check"><input type="checkbox" disabled={current} checked={g.is_active !== false} onChange={(e) => setG({ ...g, is_active: e.target.checked })} />
        사용 중{current && <span className="muted small">(지금 쓰는 방식이라 끌 수 없어요)</span>}</label>
      <p className="muted small">바꾼 내용은 앱이 설정을 새로 받을 때부터 보여요.</p>
    </Modal>
  );
}

type Comparison = { unit_kg: number; text: string };
const NUMBER_RULES: [key: string, label: string, hint: string, step: number][] = [
  ['activity.max_per_gender', '한 기록에 올릴 수 있는 인원 (남·여 각각)', '그룹 기록의 남·여 인원 최대값', 1],
  ['activity.max_hours', '활동 최대 시간 (시간)', '이보다 길면 기록을 받지 않아요', 1],
  ['flag.min_minutes', '의심: 활동 시간이 이보다 짧으면 (분)', '', 1],
  ['flag.max_items_per_minute', '의심: 1분에 이보다 많이 주우면 (개)', '', 1],
  ['carbon.walk_per_km', '걸은 1km당 줄인 탄소 (kg)', '0이면 걸은 거리는 탄소에 넣지 않아요', 0.001],
];

// 운영 기준: 사진·인원·의심 기준·순위 표시·탄소 비교 문구. 바꾼 것만 저장
function RulesCard({ settings, onSave }: { settings: Record<string, unknown>; onSave: (changes: [string, unknown][]) => Promise<void> }) {
  const initial = () => ({
    photo: settings['photo.required_on_end'] !== false,
    mask: settings['ranking.mask_names'] === true,
    nums: Object.fromEntries(NUMBER_RULES.map(([k]) => [k, String(settings[k] ?? '')])),
    weight: (settings['flag.weight_per_item_g'] ?? { min: 1, max: 500 }) as { min: number; max: number },
    comps: ((settings['comparison.items'] ?? []) as Comparison[]).map((c) => ({ ...c })),
  });
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(initial()), [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const changes = (): [string, unknown][] => {
    const out: [string, unknown][] = [];
    if (v.photo !== (settings['photo.required_on_end'] !== false)) out.push(['photo.required_on_end', v.photo]);
    if (v.mask !== (settings['ranking.mask_names'] === true)) out.push(['ranking.mask_names', v.mask]);
    for (const [k] of NUMBER_RULES) if (v.nums[k] !== String(settings[k] ?? '')) out.push([k, Number(v.nums[k])]);
    if (JSON.stringify(v.weight) !== JSON.stringify(settings['flag.weight_per_item_g'] ?? { min: 1, max: 500 })) out.push(['flag.weight_per_item_g', v.weight]);
    const comps = v.comps.filter((c) => c.text.trim() && c.unit_kg > 0);
    if (JSON.stringify(comps) !== JSON.stringify(settings['comparison.items'] ?? [])) out.push(['comparison.items', comps]);
    return out;
  };
  const pending = changes();
  const setComp = (i: number, p: Partial<Comparison>) => setV({ ...v, comps: v.comps.map((c, j) => (j === i ? { ...c, ...p } : c)) });

  return (
    <Card title="운영 기준" actions={<Button small kind="primary" disabled={!pending.length || busy}
      onClick={async () => { setBusy(true); try { await onSave(pending); } finally { setBusy(false); } }}>
      {pending.length ? `바뀐 ${pending.length}개 저장` : '저장'}</Button>}>
      <p className="muted small">바꾼 값은 오늘부터 적용돼요. 지난 기록은 그때 기준으로 남아요.</p>
      <div className="rules">
        <label className="check"><input type="checkbox" checked={v.photo} onChange={(e) => setV({ ...v, photo: e.target.checked })} />플로깅을 끝낼 때 사진을 꼭 찍게 하기</label>
        <label className="check"><input type="checkbox" checked={v.mask} onChange={(e) => setV({ ...v, mask: e.target.checked })} />순위 사이트에서 개인 별명 가리기 (예: 지구**)</label>
        <div className="rules-grid">
          {NUMBER_RULES.map(([k, label, hint, step]) => (
            <Field key={k} label={label} hint={hint || undefined}>
              <input type="number" min={0} step={step} value={v.nums[k]} onChange={(e) => setV({ ...v, nums: { ...v.nums, [k]: e.target.value } })} />
            </Field>
          ))}
          <Field label="의심: 1개당 무게가 이 범위 밖이면 (g)">
            <span className="row nowrap">
              <input type="number" min={0} value={v.weight.min} onChange={(e) => setV({ ...v, weight: { ...v.weight, min: Number(e.target.value) } })} aria-label="최소 g" />
              <span className="muted">~</span>
              <input type="number" min={0} value={v.weight.max} onChange={(e) => setV({ ...v, weight: { ...v.weight, max: Number(e.target.value) } })} aria-label="최대 g" />
            </span>
          </Field>
        </div>
        <div>
          <div className="card-head"><h4>탄소 비교 문구</h4>
            <Button small onClick={() => setV({ ...v, comps: [...v.comps, { unit_kg: 1, text: '' }] })}>문구 추가</Button></div>
          <p className="muted small">앱 결과 화면에 “줄인 탄소는 ○○만큼”으로 보여요. 문구의 {'{n}'} 자리에 숫자가 들어가요.</p>
          {v.comps.length === 0 && <p className="muted small">문구가 없어요</p>}
          {v.comps.map((c, i) => (
            <div className="comp-row" key={i}>
              <input className="grow" value={c.text} onChange={(e) => setComp(i, { text: e.target.value })} placeholder="페트병 {n}개 만들 때 나오는 탄소만큼" aria-label="문구" />
              <span className="row nowrap"><span className="muted small">1단위 =</span>
                <input type="number" className="num" step={0.01} min={0} value={c.unit_kg} onChange={(e) => setComp(i, { unit_kg: Number(e.target.value) })} aria-label="1단위 kg" />
                <span className="muted small">kg</span></span>
              <Button small kind="danger" onClick={() => setV({ ...v, comps: v.comps.filter((_, j) => j !== i) })}>지우기</Button>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
