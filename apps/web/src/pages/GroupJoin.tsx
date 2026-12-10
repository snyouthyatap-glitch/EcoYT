// 그룹 입구: 그룹 → 반·팀 → 남녀 인원 → 출발 전 확인
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { newSession, setState, useStore } from '../lib/store';
import type { Group, Subgroup } from '../lib/types';
import { Button, Card, Check, Chip, GroupPicker, Label, Screen, Stepper, Sub } from '../ui';

export function GroupJoin() {
  const nav = useNavigate();
  const config = useStore((s) => s.config);
  const [group, setGroup] = useState<Group | null>(null);
  const [sub, setSub] = useState<Subgroup | null>(null);
  const [male, setMale] = useState(0);
  const [female, setFemale] = useState(0);
  const [ready, setReady] = useState(false);
  const [agree, setAgree] = useState(false);
  const [more, setMore] = useState(false);
  if (!config) return <Screen title="누가 참여하나요?"><Sub>불러오는 중…</Sub></Screen>;

  const max = config.rules.max_per_gender;
  const needSub = (group?.subgroups.length ?? 0) > 0;
  const ok = !!group && (!needSub || !!sub) && male + female >= 1 && ready && agree;

  const start = () => {
    if (!group) return;
    setState({
      session: newSession({ type: 'group', group_id: group.id, group_name: group.name, subgroup_id: sub?.id ?? null, subgroup_name: sub?.name ?? null, male, female }),
      points: [],
    });
    nav('/plog/start');
  };

  return (
    <Screen title="누가 참여하나요?" footer={<Button disabled={!ok} onClick={start}>플로깅 시작하기</Button>}>
      <Card>
        <Label>그룹</Label>
        <GroupPicker groups={config.groups} value={group} onChange={(g) => { setGroup(g); setSub(null); }} />
      </Card>
      {group && needSub ? (
        <Card>
          <Label>반·팀</Label>
          <div className="row">{group.subgroups.map((sg) => <Chip key={sg.id} title={sg.name} selected={sub?.id === sg.id} onClick={() => setSub(sg)} />)}</div>
        </Card>
      ) : null}
      <Card>
        <Label>몇 명이 함께하나요? (나 포함)</Label>
        <Stepper label="남자" value={male} onChange={setMale} max={max} />
        <Stepper label="여자" value={female} onChange={setFemale} max={max} />
      </Card>
      <Card>
        <Check checked={ready} onToggle={() => setReady(!ready)}>쓰레기봉투와 집게를 챙겼나요?</Check>
        <Check checked={agree} onToggle={() => setAgree(!agree)}>걸은 경로와 사진이 센터에 저장돼요. 사진에 얼굴이 나오지 않게 찍을게요.</Check>
        {more ? <p className="sub" style={{ whiteSpace: 'pre-wrap' }}>{config.consent.text}</p> : null}
        <Button kind="ghost" onClick={() => setMore(!more)}>{more ? '접기' : '자세히 보기'}</Button>
      </Card>
    </Screen>
  );
}
