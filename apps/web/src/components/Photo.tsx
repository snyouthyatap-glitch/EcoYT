// IndexedDB에 둔 사진을 화면에 보여 준다
import { useEffect, useState } from 'react';
import { idbGet } from '../lib/idb';

export function StoredPhoto({ id, className, alt = '찍은 사진' }: { id: string; className: string; alt?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let alive = true;
    idbGet<Blob>('photos', id).then((b) => { if (b && alive) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => {});
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [id]);
  return url ? <img src={url} className={className} alt={alt} /> : <div className={className} aria-hidden />;
}

/** 카메라(또는 사진첩)를 여는 숨은 입력. 고르면 파일을 넘긴다 */
export function CameraInput({ inputRef, onFile }: { inputRef: React.RefObject<HTMLInputElement | null>; onFile: (f: File) => void }) {
  return (
    <input ref={inputRef} type="file" accept="image/*" capture="environment" hidden
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
  );
}
