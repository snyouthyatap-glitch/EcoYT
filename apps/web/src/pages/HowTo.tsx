// 사용법. '그룹으로 참여'를 누를 때마다 먼저 보여 주고(next=group), 다 읽으면 그룹 입구로
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Card, Screen, Sub } from '../ui';

const steps = [
  ['누가 참여하는지 골라요', '그룹과 반을 고르고 남자·여자 인원을 적어요. 개인은 회원가입 후 로그인해요.'],
  ['걸으면서 주울 때마다 눌러요', '쓰레기 버튼을 누를 때마다 1개씩 늘어요. 잘못 눌렀으면 [수정]에서 고쳐요.'],
  ['끝내기 → 사진 → 무게', '주운 쓰레기 사진을 찍고, 저울로 잰 무게를 적으면 결과가 나와요.'],
] as const;

export function HowTo() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const toGroup = params.get('next') === 'group';
  return (
    <Screen title="사용법" footer={<Button onClick={() => (toGroup ? nav('/group', { replace: true }) : nav(-1))}>{toGroup ? '알겠어요, 시작할게요' : '확인'}</Button>}>
      {toGroup ? <p className="lead">시작하기 전에 한 번 읽어 주세요</p> : null}
      <div className="steps" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {steps.map(([t, d], i) => (
          <Card key={t}>
            <span className="step-num">{i + 1}</span>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h3 style={{ fontSize: 17 }}>{t}</h3>
              <Sub>{d}</Sub>
            </div>
          </Card>
        ))}
      </div>
      <div className="notice info">플로깅하는 동안에는 화면을 켜 두세요. 웹은 화면이 꺼지면 경로를 기록하지 못해요. 쓰레기 개수와 무게는 그대로 남아요.</div>
      <div className="notice ok">아이폰: 사파리에서 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 쓸 수 있어요.</div>
    </Screen>
  );
}
