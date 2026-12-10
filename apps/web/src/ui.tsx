// 공통 화면 조각
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { searchGroups } from './lib/search';
import type { Group } from './lib/types';

export function Screen({ title, back = true, onBack, footer, children }: {
  title?: string; back?: boolean; onBack?: () => void; footer?: ReactNode; children: ReactNode;
}) {
  const nav = useNavigate();
  useEffect(() => { if (title) document.title = `${title} · 지구롭게`; }, [title]);
  return (
    <div className="screen">
      {title !== undefined ? (
        <header className="head">
          {back ? <button className="back" aria-label="뒤로" onClick={onBack ?? (() => (history.length > 1 ? nav(-1) : nav('/', { replace: true })))}>‹</button> : <span style={{ width: 12 }} />}
          <h1>{title}</h1>
        </header>
      ) : null}
      <main className="body">{children}</main>
      {footer ? <div className="foot">{footer}</div> : null}
    </div>
  );
}

type BtnProps = { kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; small?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>;
export function Button({ kind = 'primary', small, className, type = 'button', ...rest }: BtnProps) {
  return <button type={type} className={`btn ${kind}${small ? ' small' : ''}${className ? ` ${className}` : ''}`} {...rest} />;
}

export const Card = ({ children, className, ...rest }: React.HTMLAttributes<HTMLDivElement>) =>
  <section className={`card${className ? ` ${className}` : ''}`} {...rest}>{children}</section>;
export const Label = ({ children }: { children: ReactNode }) => <h2 className="label">{children}</h2>;
export const Sub = ({ children }: { children: ReactNode }) => <p className="sub">{children}</p>;

export function Chip({ title, selected, onClick }: { title: string; selected: boolean; onClick: () => void }) {
  return <button type="button" className={`chip${selected ? ' on' : ''}`} aria-pressed={selected} onClick={onClick}>{title}</button>;
}

export function Check({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} className={`check${checked ? ' on' : ''}`} onClick={onToggle}>
      <span className="box" aria-hidden>{checked ? '✓' : ''}</span><span>{children}</span>
    </button>
  );
}

export function Stepper({ label, value, onChange, max }: { label: string; value: number; onChange: (n: number) => void; max: number }) {
  return (
    <div className="stepper">
      <span className="name">{label}</span>
      <button type="button" className="round" aria-label={`${label} 빼기`} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
      <span className="val" aria-live="polite">{value}</span>
      <button type="button" className="round" aria-label={`${label} 더하기`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export function Field({ label, error, children }: { label: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error ? <small className="err">{error}</small> : null}
    </label>
  );
}

export function Password({ value, onChange, placeholder, autoComplete, invalid }: {
  value: string; onChange: (v: string) => void; placeholder?: string; autoComplete: string; invalid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input className="input" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder} autoComplete={autoComplete} maxLength={64} aria-invalid={invalid || undefined} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? '비밀번호 가리기' : '비밀번호 보기'}>{show ? '가리기' : '보기'}</button>
    </div>
  );
}

export function MenuRow({ title, sub, onClick }: { title: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" className="menu-row" onClick={onClick}>
      <span className="t"><b>{title}</b>{sub ? <small>{sub}</small> : null}</span>
      <span className="chev" aria-hidden>›</span>
    </button>
  );
}

/** 그룹 검색해서 고르기. 검색어가 없으면 목록을 보여 주지 않는다 (#22) */
export function GroupPicker({ groups, value, onChange }: { groups: Group[]; value: Group | null; onChange: (g: Group | null) => void }) {
  const [q, setQ] = useState('');
  const query = q.trim();
  const found = useMemo(() => (query ? searchGroups(groups, query).slice(0, 8) : []), [groups, query]);
  if (value) {
    return (
      <button type="button" className="picked" onClick={() => { setQ(''); onChange(null); }} aria-label={`${value.name}, 눌러서 다시 고르기`}>
        <b>{value.name}</b><span>바꾸기</span>
      </button>
    );
  }
  return (
    <div className="pick-list">
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="그룹 이름을 검색하세요 (예: 야탑초, ㅇㅌㅊ)"
        aria-label="그룹 검색" autoComplete="off" enterKeyHint="search" />
      {found.map((g) => (
        <button type="button" key={g.id} className="pick-item" onClick={() => onChange(g)}>
          <b>{g.name}</b>{g.aliases.length ? <small>{g.aliases.join(', ')}</small> : null}
        </button>
      ))}
      {query && found.length === 0 ? <p className="sub">찾는 그룹이 없어요. 선생님께 그룹 이름을 확인해 주세요.</p> : null}
    </div>
  );
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

/** 확인 창 (window.confirm 대신 화면 안에서) */
export function Confirm({ open, title, body, ok, cancel = '취소', danger, onOk, onCancel }: {
  open: boolean; title: string; body?: string; ok: string; cancel?: string; danger?: boolean; onOk: () => void; onCancel: () => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel}>
      <h2>{title}</h2>
      {body ? <p className="sub">{body}</p> : null}
      <Button kind={danger ? 'danger' : 'primary'} onClick={onOk}>{ok}</Button>
      <Button kind="secondary" onClick={onCancel}>{cancel}</Button>
    </Sheet>
  );
}

let toastSet: ((t: string | null) => void) | null = null;
export function toast(t: string) { toastSet?.(t); }
export function Toaster() {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => { toastSet = setT; return () => { toastSet = null; }; }, []);
  useEffect(() => { if (!t) return; const id = setTimeout(() => setT(null), 2600); return () => clearTimeout(id); }, [t]);
  return t ? <div className="toast" role="status">{t}</div> : null;
}

export const errText = (e: unknown, fallback = '잠시 후 다시 해 주세요') => (e instanceof Error && e.message ? e.message : fallback);
