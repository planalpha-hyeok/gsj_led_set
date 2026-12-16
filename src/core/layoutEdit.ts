import type { CabinetInstance, CabinetSpec } from '../types';

/**
 * 배치 편집용 순수 함수 (화면 배치 탭)
 * 위치는 mm, 왼쪽 위 기준
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxOf(c: CabinetInstance, types: CabinetSpec[]): Box | null {
  const t = types.find((x) => x.id === c.typeId);
  return t ? { x: c.x, y: c.y, w: t.widthMm, h: t.heightMm } : null;
}

export function boundsOf(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * 끌어서 옮길 때 자석: 옮기는 캐비닛들의 가장자리가 다른 캐비닛 가장자리와
 * threshold(mm) 안으로 가까우면 딱 맞게 붙인다. 붙을 곳이 없으면 1mm 단위로 반올림.
 */
export function snapDelta(moving: Box[], others: Box[], dx: number, dy: number, threshold: number): { dx: number; dy: number } {
  const best = (edges: number[], targets: number[]): number | null => {
    let pick: number | null = null;
    for (const e of edges) {
      for (const t of targets) {
        const d = t - e;
        if (Math.abs(d) <= threshold && (pick === null || Math.abs(d) < Math.abs(pick))) pick = d;
      }
    }
    return pick;
  };
  const mx = moving.flatMap((b) => [b.x + dx, b.x + b.w + dx]);
  const my = moving.flatMap((b) => [b.y + dy, b.y + b.h + dy]);
  const ox = others.flatMap((b) => [b.x, b.x + b.w]);
  const oy = others.flatMap((b) => [b.y, b.y + b.h]);
  const sx = best(mx, ox);
  const sy = best(my, oy);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return {
    dx: sx !== null ? r3(dx + sx) : Math.round(dx),
    dy: sy !== null ? r3(dy + sy) : Math.round(dy),
  };
}

export type FillPlace = 'right' | 'below' | 'replace';

/** 채우기 위치: 기존 배치 오른쪽(위 맞춤) / 아래(왼쪽 맞춤) / 처음부터 */
export function fillOrigin(existing: Box[], place: FillPlace): { x: number; y: number } {
  const b = boundsOf(existing);
  if (!b || place === 'replace') return { x: 0, y: 0 };
  return place === 'right' ? { x: b.x + b.w, y: b.y } : { x: b.x, y: b.y + b.h };
}

/** 캐비닛 1개 추가 위치: 선택한 캐비닛(없으면 전체)의 오른쪽, 위 맞춤 */
export function nextPosition(anchor: Box[]): { x: number; y: number } {
  const b = boundsOf(anchor);
  return b ? { x: b.x + b.w, y: b.y } : { x: 0, y: 0 };
}

/** 복제: 선택 묶음을 오른쪽 또는 아래에 그대로 복사 */
export function duplicate(sel: CabinetInstance[], types: CabinetSpec[], dir: 'right' | 'below', makeId: () => string): CabinetInstance[] {
  const b = boundsOf(sel.map((c) => boxOf(c, types)).filter((x): x is Box => !!x));
  if (!b) return [];
  const ox = dir === 'right' ? b.w : 0;
  const oy = dir === 'below' ? b.h : 0;
  return sel.map((c) => ({ ...c, id: makeId(), x: c.x + ox, y: c.y + oy }));
}
