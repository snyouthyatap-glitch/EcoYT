// JPEG 안에 GPS 위치정보(EXIF GPS IFD, 태그 0x8825)가 있는지 확인.
// 앱은 사진을 다시 압축해서 EXIF를 지우지만, 서버도 한 번 더 확인한다 (docs/04 §2.5).

export function jpegHasGps(buf: Uint8Array): boolean {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return false;
    const marker = buf[i + 1];
    const len = (buf[i + 2] << 8) | buf[i + 3];
    if (marker === 0xda || marker === 0xd9) return false; // 이미지 데이터 시작: EXIF 없음
    if (marker === 0xe1 && isExifHeader(buf, i + 4)) return tiffHasGps(buf, i + 10, Math.min(buf.length, i + 2 + len));
    i += 2 + len;
  }
  return false;
}

function isExifHeader(b: Uint8Array, o: number) {
  return b[o] === 0x45 && b[o + 1] === 0x78 && b[o + 2] === 0x69 && b[o + 3] === 0x66 && b[o + 4] === 0 && b[o + 5] === 0;
}

function tiffHasGps(b: Uint8Array, t: number, end: number): boolean {
  const le = b[t] === 0x49; // 'II' little endian, 'MM' big endian
  const u16 = (o: number) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o: number) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000
                                  : b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
  const ifd0 = t + u32(t + 4);
  if (ifd0 + 2 > end) return false;
  const n = u16(ifd0);
  for (let k = 0; k < n; k++) {
    const e = ifd0 + 2 + k * 12;
    if (e + 12 > end) return false;
    if (u16(e) === 0x8825) {
      // GPS IFD가 있어도 항목이 0개면 위치 없음
      const gps = t + u32(e + 8);
      return gps + 2 <= end ? u16(gps) > 0 : true;
    }
  }
  return false;
}
