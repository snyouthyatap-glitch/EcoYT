// 테스트용 아주 작은 JPEG 바이트 (EXIF GPS 있음/없음)

export function jpeg(opts: { gps: boolean; bigEndian?: boolean }): Uint8Array {
  const le = !opts.bigEndian;
  const u16 = (n: number) => (le ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const u32 = (n: number) => (le ? [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24] : [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
  // TIFF: 헤더(8) + IFD0(2 + 12*1 + 4) + GPS IFD(2 + 12 + 4)
  const tag = opts.gps ? 0x8825 : 0x0112; // GPS IFD 포인터 / 방향(Orientation)
  const tiff = [
    ...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8),
    ...u16(1), ...u16(tag), ...u16(4), ...u32(1), ...u32(opts.gps ? 26 : 1), ...u32(0),
    ...u16(1), ...u16(0x0001), ...u16(2), ...u32(2), ...u32(0x4e), ...u32(0), // GPSLatitudeRef = 'N'
  ];
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff, ...exif];
  return new Uint8Array([0xff, 0xd8, ...app1, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
}
