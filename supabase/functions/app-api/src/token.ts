// 회원 토큰·보호자 링크 토큰. 서버에는 SHA-256 해시만 저장한다.

function b64url(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function newToken(prefix: string) {
  return prefix + b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(text: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}
