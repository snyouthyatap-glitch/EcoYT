// 찍은 사진을 긴 변 1280px JPEG로 줄인다. 캔버스로 다시 그리면 위치정보(EXIF)도 같이 지워진다
const LONG_SIDE = 1280;

export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  const src: CanvasImageSource & { width: number; height: number } = bmp ?? (await loadImg(file));
  const scale = Math.min(1, LONG_SIDE / Math.max(src.width, src.height));
  const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d')!.drawImage(src, 0, 0, w, h);
  bmp?.close();
  // 서버는 1MB까지 받는다. 넘으면 화질을 낮춰 다시
  for (const q of [0.8, 0.65, 0.5, 0.35]) {
    const b = await toJpeg(canvas, q);
    if (b.size <= MAX_BYTES) return b;
  }
  throw new Error('사진이 너무 커요. 다시 찍어 주세요');
}

const MAX_BYTES = 1000 * 1000;
const toJpeg = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('사진을 만들지 못했어요'))), 'image/jpeg', q));

function loadImg(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(img.src); resolve(img); };
    img.onerror = () => reject(new Error('사진을 읽지 못했어요'));
    img.src = URL.createObjectURL(file);
  });
}
