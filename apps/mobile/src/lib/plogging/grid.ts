// 쓰레기 버튼 격자 배치 (docs/02_시스템설계서.md §6.4)
// 관리자 설정 화면의 폰 미리보기도 같은 함수를 쓴다.

export type GridItem = { id: string; is_wide: boolean };
export type GridCell = { id: string; wide: boolean };
export type GridRow = GridCell[];

export const MAX_ACTIVE = 8;

/** 2열로 순서대로 채우고, 넓은 종류는 한 줄 전체. 일반 종류가 한 칸만 남으면 그 종류를 넓게 늘린다. */
export function layoutGrid(items: GridItem[]): GridRow[] {
  const rows: GridRow[] = [];
  let pending: GridCell | null = null;
  for (const it of items.slice(0, MAX_ACTIVE)) {
    if (it.is_wide) {
      if (pending) { rows.push([{ ...pending, wide: true }]); pending = null; }
      rows.push([{ id: it.id, wide: true }]);
    } else if (pending) {
      rows.push([pending, { id: it.id, wide: false }]);
      pending = null;
    } else {
      pending = { id: it.id, wide: false };
    }
  }
  if (pending) rows.push([{ ...pending, wide: true }]);
  return rows;
}

/** 버튼 영역 높이를 줄 수로 나눈 버튼 높이 (최소 56). */
export function buttonHeight(areaHeight: number, rowCount: number, gap: number, min = 56): number {
  if (rowCount === 0) return min;
  return Math.max(min, Math.floor((areaHeight - gap * (rowCount - 1)) / rowCount));
}
