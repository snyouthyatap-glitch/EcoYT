// 플로깅: 준비 → 기록 중 → 마무리(사진·무게) → 결과
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { CameraInput, StoredPhoto } from '../components/Photo';
import { Route } from '../components/Route';
import { comparisonText, formatKm, ploggingCarbonKg } from '../lib/carbon';
import { drawCard, shareOrSave } from '../lib/card';
import { localDate } from '../lib/date';
import { downsample, gapCount, totalDistance } from '../lib/geo';
import { layoutGrid } from '../lib/grid';
import { deletePhoto, putPhoto } from '../lib/photos';
import { uuid } from '../lib/uuid';
import { shrinkPhoto } from '../lib/image';
import { askLocation, startTracking, stopTracking } from '../lib/location';
import { findGuide, getState, setState, updateSession, useStore } from '../lib/store';
import { enqueue, onOutboxChange, outboxRow, type OutboxRow } from '../lib/upload';
import { keepScreenOn, releaseScreen, wakeLockSupported } from '../lib/wake';
import { Button, Card, Check, Confirm, errText, Label, Screen, Sub, toast } from '../ui';

const vibrate = (ms = 10) => { try { navigator.vibrate?.(ms); } catch { /* 진동 없는 기기 */ } };

export function PlogStart() {
  const nav = useNavigate();
  const session = useStore((s) => s.session);
  const isGroup = session?.entry.type === 'group';
  const [ready, setReady] = useState(isGroup); // 그룹은 앞 화면에서 이미 확인함
  const [state, setLoc] = useState<'idle' | 'asking' | 'denied' | 'unavailable'>('idle');
  if (!session) return <Navigate to="/" replace />;
  if (session.started_at && !session.ended_at) return <Navigate to="/plog/run" replace />;

  const begin = async (withLocation: boolean) => {
    if (withLocation) {
      setLoc('asking');
      const r = await askLocation();
      if (r !== 'ok') { setLoc(r); return; }
    }
    updateSession((s) => ({ ...s, started_at: new Date().toISOString(), location_denied: !withLocation }));
    nav('/plog/run', { replace: true });
  };
  const cancel = () => { setState({ session: null, points: [] }); nav(isGroup ? '/' : '/me', { replace: true }); };

  return (
    <Screen title="플로깅 준비" onBack={cancel} footer={<>
      <Button disabled={!ready || state === 'asking'} onClick={() => begin(true)}>{state === 'asking' ? '위치 확인 중…' : '시작'}</Button>
      {state === 'denied' || state === 'unavailable' ? <Button kind="secondary" disabled={!ready} onClick={() => begin(false)}>위치 없이 시작</Button> : null}
    </>}>
      <Card>
        <Label>걸은 경로를 기록해요</Label>
        <Sub>"시작"을 누르면 위치 권한을 물어요. "허용"을 눌러 주세요.</Sub>
        <div className="notice warn">플로깅하는 동안 이 화면을 켜 두세요. 화면이 꺼지거나 다른 앱으로 가면 그동안의 경로는 기록되지 않아요. 쓰레기 개수는 그대로 남아요.</div>
        {!wakeLockSupported() ? <Sub>이 브라우저는 화면 꺼짐을 막지 못해요. 휴대폰 설정에서 화면 자동 꺼짐 시간을 길게 해 주세요.</Sub> : null}
      </Card>
      {state === 'denied' ? (
        <Card>
          <Label>위치 권한이 꺼져 있어요</Label>
          <Sub>아이폰: 설정 › 개인정보 보호 › 위치 서비스 › Safari 웹 사이트 › "앱을 사용하는 동안"으로 바꿔 주세요.</Sub>
          <Sub>안드로이드: 주소창 왼쪽 자물쇠 › 권한 › 위치 허용.</Sub>
          <Sub>위치 없이 시작할 수도 있어요 (거리는 0으로 기록돼요).</Sub>
        </Card>
      ) : null}
      {state === 'unavailable' ? <div className="notice warn">위치를 받지 못했어요. 휴대폰의 위치(GPS)가 켜져 있는지 확인해 주세요.</div> : null}
      {!isGroup ? <Card><Check checked={ready} onToggle={() => setReady(!ready)}>쓰레기봉투와 집게를 챙겼나요?</Check></Card> : null}
    </Screen>
  );
}

export function PlogRun() {
  const nav = useNavigate();
  const session = useStore((s) => s.session);
  const points = useStore((s) => s.points);
  const config = useStore((s) => s.config);
  const member = useStore((s) => s.member);
  const [edit, setEdit] = useState(false);
  const [ask, setAsk] = useState(false);
  const [hidden, setHidden] = useState(false);
  const tracking = !!session && !!session.started_at && !session.ended_at && !session.location_denied;

  useEffect(() => {
    if (!tracking) return;
    startTracking();
    void keepScreenOn();
    return () => { stopTracking(); void releaseScreen(); };
  }, [tracking]);

  // 뒤로가기로 기록 화면을 벗어나지 않게
  useEffect(() => {
    history.pushState(null, '', location.href);
    const pop = () => { history.pushState(null, '', location.href); setAsk(true); };
    window.addEventListener('popstate', pop);
    const vis = () => { if (document.visibilityState === 'hidden') setHidden(true); };
    document.addEventListener('visibilitychange', vis);
    const leave = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', leave);
    return () => { window.removeEventListener('popstate', pop); document.removeEventListener('visibilitychange', vis); window.removeEventListener('beforeunload', leave); };
  }, []);

  const cats = useMemo(() => [...(config?.categories ?? [])].sort((a, b) => a.sort_order - b.sort_order), [config]);
  const rows = useMemo(() => layoutGrid(cats), [cats]);
  if (!session || !session.started_at) return <Navigate to="/" replace />;
  if (session.ended_at) return <Navigate to="/plog/finish" replace />;
  if (!config) return null;

  const counts = session.counts;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const name = (id: string) => cats.find((c) => c.id === id)?.name ?? '';
  const bump = (id: string, d: number) => {
    vibrate();
    updateSession((s) => ({ ...s, counts: { ...s.counts, [id]: Math.max(0, (s.counts[id] ?? 0) + d) } }));
  };
  const who = session.entry.type === 'group'
    ? `${session.entry.subgroup_name ?? session.entry.group_name} · 남${session.entry.male} 여${session.entry.female}`
    : member?.nickname ?? '';
  // 서버는 최대 시간을 넘는 기록을 받지 않는다. 창을 켜 둔 채 잊었다면 최대 시간에서 끝낸 것으로
  const maxEnd = new Date(session.started_at).getTime() + config.rules.max_hours * 3600000;
  const overtime = Date.now() > maxEnd;
  const finish = () => {
    setAsk(false);
    stopTracking();
    updateSession((s) => ({ ...s, ended_at: new Date(Math.min(Date.now(), maxEnd)).toISOString() }));
    nav('/plog/finish', { replace: true });
  };

  return (
    <div className="run">
      <div className="run-top">
        <div className="who">{who}</div>
        <div className="stats">
          <span aria-label={`걸은 거리 ${formatKm(session.distance_m)}킬로미터`}>{formatKm(session.distance_m)}<small>km</small></span>
          <span aria-label={`주운 쓰레기 ${total}개`}>{total}<small>개</small></span>
        </div>
      </div>
      <div className="run-map">
        <Route points={points} emptyText={session.location_denied ? '' : '걸으면 경로가 그려져요'} />
        <div className="banner">
          {overtime ? <div className="notice warn">{config.rules.max_hours}시간이 넘었어요. 끝내기를 누르면 {config.rules.max_hours}시간까지만 기록돼요</div>
            : session.location_denied ? <div className="notice warn">위치 없이 기록 중이에요</div>
            : hidden ? <div className="notice warn" onClick={() => setHidden(false)}>화면이 꺼진 동안의 경로는 빠졌어요. 화면을 켜 두세요</div> : null}
        </div>
      </div>
      <div className="run-btns">
        {rows.map((row, i) => (
          <div className="r" key={i}>
            {row.map((cell) => edit ? (
              <div key={cell.id} className="cat edit">
                <button type="button" className="round" aria-label={`${name(cell.id)} 빼기`} onClick={() => bump(cell.id, -1)}>−</button>
                <span className="mid"><span className="n">{name(cell.id)}</span><span className="c">{counts[cell.id] ?? 0}</span></span>
                <button type="button" className="round" aria-label={`${name(cell.id)} 더하기`} onClick={() => bump(cell.id, 1)}>+</button>
              </div>
            ) : (
              <button type="button" key={cell.id} className="cat" onClick={() => bump(cell.id, 1)} aria-label={`${name(cell.id)} ${counts[cell.id] ?? 0}개, 누르면 하나 더하기`}>
                <span className="n">{name(cell.id)}</span><span className="c">{counts[cell.id] ?? 0}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="run-bottom">
        <Button kind="secondary" className={`edit-btn${edit ? ' on' : ''}`} aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? '완료' : '수정'}</Button>
        <Button className="end" onClick={() => setAsk(true)}>끝내기</Button>
      </div>
      <Confirm open={ask} title="정말 끝낼까요?" body="끝내면 사진을 찍고 무게를 적어요." ok="끝내기" cancel="계속하기" onOk={finish} onCancel={() => setAsk(false)} />
    </div>
  );
}

export function PlogFinish() {
  const nav = useNavigate();
  const session = useStore((s) => s.session);
  const config = useStore((s) => s.config);
  const [weight, setWeight] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const cam = useRef<HTMLInputElement>(null);
  const leaving = useRef(false); // 결과로 넘어가는 중에는 '기록 없음' 이동을 막는다
  if (!session) return leaving.current ? null : <Navigate to="/" replace />;
  if (!session.ended_at) return <Navigate to="/plog/run" replace />;
  if (!config) return null;

  const guide = findGuide(config, session.photo_guide_mode);
  const needPhoto = config.rules.photo_required_on_end && session.photos.length === 0;
  const w = Number(weight);
  const weightOk = /^\d{1,2}(\.\d{1,2})?$/.test(weight) && w >= 0.01 && w <= config.rules.weight_max_kg;

  const addPhoto = async (f: File) => {
    setBusy(true);
    try {
      const blob = await shrinkPhoto(f);
      const id = uuid();
      await putPhoto(id, blob);
      updateSession((s) => ({ ...s, photos: [...s.photos, { id, taken_at: new Date().toISOString() }] }));
    } catch (e) { toast(errText(e, '사진을 저장하지 못했어요')); } finally { setBusy(false); }
  };
  const removePhoto = (id: string) => { void deletePhoto(id); updateSession((s) => ({ ...s, photos: s.photos.filter((p) => p.id !== id) })); };

  const complete = async () => {
    const s = getState().session;
    if (!s) return;
    setBusy(true);
    // 끝낸 시각 뒤의 점은 뺀다 (최대 시간에서 끊었을 때)
    const endMs = new Date(s.ended_at ?? Date.now()).getTime();
    const pts = s.location_denied ? [] : getState().points.filter((p) => p[2] * 1000 <= endMs);
    const distance = totalDistance(pts);
    const entry = s.entry;
    const payload = {
      client_activity_id: s.client_activity_id,
      activity_type: 'plogging',
      entry: entry.type === 'group'
        ? { type: 'group', group_id: entry.group_id, subgroup_id: entry.subgroup_id, male_count: entry.male, female_count: entry.female }
        : { type: 'personal' },
      started_at: s.started_at,
      ended_at: s.ended_at ?? new Date().toISOString(),
      location_denied: s.location_denied,
      distance_m: distance,
      gps_gap_count: gapCount(pts),
      route: downsample(pts),
      counts: config.categories.map((c) => ({ category_id: c.id, count: s.counts[c.id] ?? 0 })),
      weight_kg: w,
      photo_guide_mode: s.photo_guide_mode,
      consent_version: entry.type === 'group' ? config.consent.group_version : config.consent.version,
    };
    try {
      await enqueue(s.client_activity_id, {
        auth: entry.type === 'personal',
        member_id: entry.type === 'personal' ? getState().member?.member_id ?? null : null,
        photos: s.photos.map((p, i) => ({ local_id: `p${i + 1}`, photo_id: p.id, taken_at: p.taken_at, bytes: 0 })),
        payload,
      });
    } catch (e) { setBusy(false); toast(errText(e, '저장하지 못했어요')); return; }
    leaving.current = true;
    setState({
      lastResult: { client_activity_id: s.client_activity_id, entry, counts: s.counts, distance_m: distance, weight_kg: w, points: downsample(pts, 800), finished_at: new Date().toISOString() },
      session: null, points: [],
    });
    nav('/plog/result', { replace: true });
  };

  return (
    <Screen title="마무리" back={false} footer={needPhoto
      ? <Button disabled={busy} onClick={() => cam.current?.click()}>{busy ? '사진 저장 중…' : '사진 찍기'}</Button>
      : <Button disabled={!weightOk || busy} onClick={complete}>결과 보기</Button>}>
      <CameraInput inputRef={cam} onFile={addPhoto} />
      <Card>
        <Label>{needPhoto ? '먼저 사진을 찍어 주세요' : '찍은 사진'}</Label>
        <div className="notice info">{guide.camera_text}{guide.box_text ? ` (${guide.box_text})` : ''}</div>
        {session.photos.length ? (
          <div className="thumbs">
            {session.photos.map((p) => (
              <div key={p.id} style={{ position: 'relative' }}>
                <StoredPhoto id={p.id} className="thumb" />
                <button type="button" className="round" aria-label="사진 지우기" onClick={() => removePhoto(p.id)}
                  style={{ position: 'absolute', top: -10, right: -10, width: 32, height: 32, fontSize: 18, boxShadow: 'var(--sh-card)', background: '#fff' }}>×</button>
              </div>
            ))}
          </div>
        ) : null}
        {!needPhoto && session.photos.length < 3 ? <Button kind="secondary" disabled={busy} onClick={() => cam.current?.click()}>{session.photos.length ? '한 장 더 찍기' : '사진 찍기'}</Button> : null}
      </Card>
      {!needPhoto ? (
        <Card>
          <Label>주운 쓰레기 무게</Label>
          <div className="weight">
            <input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder="0.00" aria-label="무게 (kg)" aria-invalid={(!!weight && !weightOk) || undefined} />
            <b>kg</b>
          </div>
          {weight && !weightOk ? <p className="err">0.01 ~ {config.rules.weight_max_kg} 사이, 소수 둘째 자리까지 적어 주세요</p> : null}
        </Card>
      ) : null}
      <Button kind="ghost" onClick={() => setAsk(true)}>기록 계속하기</Button>
      <Confirm open={ask} title="끝내기를 취소할까요?" body="다시 기록 화면으로 돌아가요." ok="계속 기록하기" cancel="아니요"
        onOk={() => { setAsk(false); updateSession((x) => ({ ...x, ended_at: null })); nav('/plog/run', { replace: true }); }} onCancel={() => setAsk(false)} />
    </Screen>
  );
}

export function PlogResult() {
  const nav = useNavigate();
  const r = useStore((s) => s.lastResult);
  const config = useStore((s) => s.config);
  const member = useStore((s) => s.member);
  const [row, setRow] = useState<OutboxRow | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!r) return;
    const load = () => { outboxRow(r.client_activity_id).then((x) => setRow(x ?? null)).catch(() => {}); };
    load();
    return onOutboxChange(load);
  }, [r]);

  if (!r || !config) return <Navigate to="/" replace />;
  const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
  const carbon = ploggingCarbonKg(r.counts, r.distance_m, config.carbon);
  const compare = comparisonText(carbon, config.comparison);
  const who = (r.entry.type === 'group' ? `${r.entry.group_name} ${r.entry.subgroup_name ?? ''}` : member?.nickname ?? '').trim();
  const date = new Date(r.finished_at).toLocaleDateString('ko-KR');
  const byCat = [...config.categories].sort((a, b) => a.sort_order - b.sort_order).filter((c) => (r.counts[c.id] ?? 0) > 0);
  const stats = [
    { label: '걸은 거리', value: formatKm(r.distance_m), unit: 'km' },
    { label: '주운 쓰레기', value: String(total), unit: '개' },
    { label: '무게', value: r.weight_kg.toFixed(2), unit: 'kg' },
    { label: '줄인 탄소', value: carbon.toFixed(2), unit: 'kg' },
  ];
  const cats = byCat.map((c) => `${c.name} ${r.counts[c.id]}`).join(' · ');

  const saveCard = async () => {
    setBusy(true);
    try {
      const blob = await drawCard({ who, date, points: r.points, stats, cats, compare: compare ? `${compare} 지구를 지켰어요` : null });
      const res = await shareOrSave(blob, `지구롭게_${localDate(new Date(r.finished_at))}.png`);
      if (res === 'saved') toast('인증 카드를 내려받았어요');
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };

  const status = !row ? '' : row.status === 'done' ? '센터로 보냈어요'
    : row.status === 'failed' ? `보내지 못했어요: ${row.last_error ?? ''}`
    : row.status === 'sending' ? '보내는 중…' : '인터넷이 연결되면 자동으로 보낼게요';

  return (
    <Screen title="오늘의 플로깅" back={false} footer={<>
      <Button disabled={busy} onClick={saveCard}>{busy ? '만드는 중…' : '인증 카드 저장·공유'}</Button>
      <Button kind="secondary" onClick={() => nav(r.entry.type === 'group' || !member ? '/' : '/me', { replace: true })}>처음으로</Button>
    </>}>
      <div className="result">
        <span className="brand">지구롭게</span>
        <Sub>{who} · {date}</Sub>
        {r.points.length > 1 ? <div className="map"><Route points={r.points} /></div> : null}
        <div className="grid">
          {stats.map((s) => <div className="cell" key={s.label}><div className="k">{s.label}</div><div className="v">{s.value}<small>{s.unit}</small></div></div>)}
        </div>
        {cats ? <p style={{ fontSize: 14 }}>{cats}</p> : null}
        {compare ? <p className="compare">{compare} 지구를 지켰어요</p> : null}
      </div>
      <p className={row?.status === 'failed' ? 'err' : 'sub'} style={{ textAlign: 'center' }} role="status">{status}</p>
    </Screen>
  );
}
