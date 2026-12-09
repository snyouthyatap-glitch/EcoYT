// 보호자 동의 페이지: 앱에서 만든 QR/링크로 들어온다 (로그인 없음)
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { guardianConsent, guardianInfo } from '../api/public';
import { Button } from '../components/ui';

export default function Guardian() {
  const { token = '' } = useParams();
  const [info, setInfo] = useState<{ nickname: string; consented: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = '지구롭게 보호자 동의';
    guardianInfo(token).then(setInfo).catch((e) => setError(e instanceof Error ? e.message : '링크를 확인하지 못했어요'));
  }, [token]);

  const submit = async () => {
    setBusy(true);
    try { await guardianConsent(token); setInfo((i) => i && { ...i, consented: true }); }
    catch (e) { setError(e instanceof Error ? e.message : '잠시 후 다시 해 주세요'); }
    finally { setBusy(false); }
  };

  return (
    <div className="public">
      <header className="public-head"><div className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} />지구롭게</div></header>
      <div className="public-body narrow">
        {error ? (
          <div className="card"><h2>링크를 열 수 없어요</h2><p>{error}</p><p className="muted small">앱에서 링크를 새로 만들어 다시 보내 달라고 해 주세요.</p></div>
        ) : !info ? <p className="muted center">불러오는 중…</p>
        : info.consented ? (
          <div className="card center"><h2>동의해 주셔서 고마워요</h2><p><strong>{info.nickname}</strong> 님이 이제 기록을 올릴 수 있어요.</p><p className="muted small">이 창은 닫아도 돼요.</p></div>
        ) : (
          <div className="card">
            <h2>보호자 동의</h2>
            <p><strong>{info.nickname}</strong> 님이 야탑유스센터 ‘지구롭게 데이터플로깅’ 앱에 가입하려고 해요. 만 14세 미만은 보호자 동의가 필요해요.</p>
            <h3>모으는 정보</h3>
            <ul className="consent-list">
              <li>별명, 성별, 나이대, 학교·소속 그룹</li>
              <li>활동 날짜·시간, 걸은 경로와 거리, 주운 쓰레기 개수·무게</li>
              <li>활동 사진 (얼굴이 나오지 않게 찍도록 안내해요)</li>
            </ul>
            <h3>쓰는 곳과 보관 기간</h3>
            <p className="small">활동 확인과 통계, 순위 표시에만 써요. 이름·연락처는 받지 않아요. 탈퇴하면 개인을 알 수 있는 정보는 지우고, 숫자만 통계로 남아요. 사진은 1년 뒤 지워요.</p>
            <label className="check big"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />위 내용을 읽었고, 아이의 가입에 동의해요</label>
            <Button kind="primary" disabled={!agree || busy} onClick={submit}>{busy ? '보내는 중…' : '동의하기'}</Button>
            <p className="muted small">문의: 야탑유스센터</p>
          </div>
        )}
      </div>
    </div>
  );
}
