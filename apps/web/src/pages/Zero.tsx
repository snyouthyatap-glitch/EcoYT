// 제로 레시피: 항목 고르기 → 인증 방법 안내 → 사진 → 소감 → 기록
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CameraInput, StoredPhoto } from '../components/Photo';
import { deletePhoto, putPhoto } from '../lib/photos';
import { uuid } from '../lib/uuid';
import { shrinkPhoto } from '../lib/image';
import { getState, useStore } from '../lib/store';
import type { ZeroItem } from '../lib/types';
import { enqueue } from '../lib/upload';
import { Button, Card, errText, Label, Screen, Sheet, Sub, toast } from '../ui';

export function Zero() {
  const nav = useNavigate();
  const config = useStore((s) => s.config);
  const [item, setItem] = useState<ZeroItem | null>(null);
  const [guide, setGuide] = useState(false);
  const [shot, setShot] = useState<{ id: string; taken_at: string } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  if (!config) return <Screen title="제로 레시피"><Sub>불러오는 중…</Sub></Screen>;
  const { items, mission } = config.zero_recipe;
  const bonus = (it: ZeroItem) => (mission && mission.item_id === it.id ? mission.bonus_points : 0);

  if (done !== null && item) {
    return (
      <Screen title="제로 레시피" back={false} footer={<Button onClick={() => nav('/me', { replace: true })}>처음으로</Button>}>
        <Card>
          <p style={{ fontSize: 24, fontWeight: 800, color: 'var(--green)' }}>기록했어요!</p>
          <Sub>{item.name} · 센터가 확인하면 {done}점이 더해져요</Sub>
          <Sub>줄인 탄소 {(config.carbon.zero_recipe[item.id] ?? 0).toFixed(3)} kg</Sub>
        </Card>
      </Screen>
    );
  }

  const onFile = async (f: File) => {
    setBusy(true);
    try {
      const blob = await shrinkPhoto(f);
      const id = uuid();
      await putPhoto(id, blob);
      if (shot) void deletePhoto(shot.id);
      setShot({ id, taken_at: new Date().toISOString() });
    } catch (e) { toast(errText(e, '사진을 저장하지 못했어요')); } finally { setBusy(false); }
  };

  const submit = async () => {
    if (!item || !shot) return;
    setBusy(true);
    const id = uuid();
    const now = new Date().toISOString();
    try {
      await enqueue(id, {
        auth: true,
        member_id: getState().member?.member_id ?? null,
        photos: [{ local_id: 'p1', photo_id: shot.id, taken_at: shot.taken_at, bytes: 0 }],
        payload: { client_activity_id: id, activity_type: 'zero_recipe', entry: { type: 'personal' }, zero_recipe_item_id: item.id,
          note: note.trim() || null, started_at: now, ended_at: now, consent_version: config.consent.version },
      });
      setDone(item.points + bonus(item));
    } catch (e) { toast(errText(e, '저장하지 못했어요')); } finally { setBusy(false); }
  };

  return (
    <Screen title="제로 레시피" footer={<Button disabled={!item || !shot || busy} onClick={submit}>기록하기</Button>}>
      <CameraInput inputRef={cam} onFile={onFile} />
      {mission ? <div className="mission">이달의 미션 · {mission.title} (+{mission.bonus_points}점)</div> : null}
      <Card>
        <Label>어떤 실천을 했나요?</Label>
        <div className="zero-items">
          {items.map((it) => (
            <button type="button" key={it.id} className={`zero-item${item?.id === it.id ? ' on' : ''}`} aria-pressed={item?.id === it.id}
              onClick={() => { setItem(it); if (shot) { void deletePhoto(shot.id); setShot(null); } }}>
              <b>{it.name}</b><small className="num">{it.points}점{bonus(it) ? ` +${bonus(it)}` : ''}</small>
            </button>
          ))}
        </div>
        {items.length === 0 ? <Sub>지금은 실천 항목이 없어요.</Sub> : null}
      </Card>
      {item ? (
        <Card>
          <Label>인증 사진</Label>
          {shot ? <StoredPhoto id={shot.id} className="photo" /> : null}
          <Button kind={shot ? 'secondary' : 'primary'} disabled={busy} onClick={() => setGuide(true)}>{busy ? '사진 저장 중…' : shot ? '다시 찍기' : '사진 찍기'}</Button>
        </Card>
      ) : null}
      {item ? (
        <Card>
          <label className="field"><span>소감 한 줄 (선택)</span>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={50} placeholder="예: 버스 타고 등교!" />
          </label>
        </Card>
      ) : null}
      <Sheet open={guide} onClose={() => setGuide(false)}>
        <h2>이렇게 찍어 주세요</h2>
        <p style={{ fontSize: 16 }}>{item?.guide_text}</p>
        {item?.example_photo_url ? <img src={item.example_photo_url} className="photo" alt="예시 사진" /> : null}
        <Button onClick={() => { setGuide(false); cam.current?.click(); }}>카메라 열기</Button>
        <Button kind="secondary" onClick={() => setGuide(false)}>닫기</Button>
      </Sheet>
    </Screen>
  );
}
