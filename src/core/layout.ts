import type { CabinetInstance, CabinetSpec, Cell, Project } from '../types';

/**
 * 화면 배치 (캐비닛 목록 기준)
 * - 캐비닛마다 종류(크기·해상도)와 위치(mm, 왼쪽 위)가 있다
 * - 빈칸 허용, 겹침은 오류
 * - 픽셀 좌표 = (위치 - 화면 왼쪽 위) ÷ 그 캐비닛의 피치 → 컨트롤러 매핑용
 */
export interface PlacedCabinet {
  id: string;
  type: CabinetSpec;
  /** mm (원래 좌표) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 픽셀 (화면 왼쪽 위 기준) */
  pxX: number;
  pxY: number;
  pxW: number;
  pxH: number;
  /** 읽는 순서 이름: 행-열 (예: 1-3) */
  label: string;
  row: number;
  col: number;
}

export interface ScreenLayout {
  items: PlacedCabinet[];
  byId: Map<string, PlacedCabinet>;
  /** 전체 범위 (mm) */
  minX: number;
  minY: number;
  widthMm: number;
  heightMm: number;
  /** 전체 범위 (px) */
  widthPx: number;
  heightPx: number;
  /** 실제 LED 픽셀 합계 (빈칸 제외) */
  totalPixels: number;
}

const TOL = 1;

export function typeOf(p: Project, typeId: string): CabinetSpec | undefined {
  return p.cabinetTypes.find((t) => t.id === typeId);
}

export function buildLayout(p: Project): ScreenLayout {
  const raw = p.cabinets
    .map((c) => ({ c, type: typeOf(p, c.typeId) }))
    .filter((x): x is { c: CabinetInstance; type: CabinetSpec } => !!x.type);
  if (raw.length === 0) {
    return { items: [], byId: new Map(), minX: 0, minY: 0, widthMm: 0, heightMm: 0, widthPx: 0, heightPx: 0, totalPixels: 0 };
  }
  const minX = Math.min(...raw.map((r) => r.c.x));
  const minY = Math.min(...raw.map((r) => r.c.y));

  // 행 구분: 위쪽 y가 같은 캐비닛끼리 한 행, 행 안에서는 x 순서
  const tops = [...new Set(raw.map((r) => Math.round(r.c.y)))].sort((a, b) => a - b);
  const rowOf = (y: number) => tops.findIndex((t) => Math.abs(t - y) <= TOL);

  const items: PlacedCabinet[] = raw.map(({ c, type }) => {
    const pitchX = type.widthPx > 0 ? type.widthMm / type.widthPx : 1;
    const pitchY = type.heightPx > 0 ? type.heightMm / type.heightPx : 1;
    return {
      id: c.id, type, x: c.x, y: c.y, w: type.widthMm, h: type.heightMm,
      pxX: Math.round((c.x - minX) / pitchX),
      pxY: Math.round((c.y - minY) / pitchY),
      pxW: type.widthPx, pxH: type.heightPx,
      label: '', row: rowOf(c.y), col: 0,
    };
  });
  const byRow = new Map<number, PlacedCabinet[]>();
  items.forEach((it) => byRow.set(it.row, [...(byRow.get(it.row) ?? []), it]));
  byRow.forEach((list) => list.sort((a, b) => a.x - b.x).forEach((it, i) => {
    it.col = i;
    it.label = `${it.row + 1}-${i + 1}`;
  }));

  return {
    items,
    byId: new Map(items.map((it) => [it.id, it])),
    minX,
    minY,
    widthMm: Math.max(...items.map((i) => i.x + i.w)) - minX,
    heightMm: Math.max(...items.map((i) => i.y + i.h)) - minY,
    widthPx: Math.max(...items.map((i) => i.pxX + i.pxW)),
    heightPx: Math.max(...items.map((i) => i.pxY + i.pxH)),
    totalPixels: items.reduce((s, i) => s + i.pxW * i.pxH, 0),
  };
}

export function cabinetPixels(l: ScreenLayout, id: Cell): number {
  const it = l.byId.get(id);
  return it ? it.pxW * it.pxH : 0;
}

/** 두 캐비닛이 변을 맞대고 붙어 있는지 */
export function touching(a: PlacedCabinet, b: PlacedCabinet): boolean {
  const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const sideBySide = (Math.abs(a.x + a.w - b.x) <= TOL || Math.abs(b.x + b.w - a.x) <= TOL) && overlapY > TOL;
  const stacked = (Math.abs(a.y + a.h - b.y) <= TOL || Math.abs(b.y + b.h - a.y) <= TOL) && overlapX > TOL;
  return sideBySide || stacked;
}

/** 겹친 캐비닛 쌍 */
export function overlaps(l: ScreenLayout): [PlacedCabinet, PlacedCabinet][] {
  const out: [PlacedCabinet, PlacedCabinet][] = [];
  for (let i = 0; i < l.items.length; i++) {
    for (let j = i + 1; j < l.items.length; j++) {
      const a = l.items[i];
      const b = l.items[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > TOL && oy > TOL) out.push([a, b]);
    }
  }
  return out;
}

/**
 * 방향키 이동: 지금 캐비닛에서 그 방향에 있는 가장 가까운 캐비닛
 * 붙어 있는 캐비닛을 먼저, 없으면 그 방향의 가장 가까운 캐비닛
 */
export function neighbor(l: ScreenLayout, from: Cell, dx: number, dy: number): Cell | null {
  const a = l.byId.get(from);
  if (!a) return null;
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  let best: { id: string; score: number } | null = null;
  for (const b of l.items) {
    if (b.id === a.id) continue;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    const along = (bx - ax) * dx + (by - ay) * dy;
    if (along <= TOL) continue;
    // 진행 방향으로 겹치는 범위가 있어야 같은 줄로 봄
    const lateralOverlap = dx !== 0
      ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      : Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const across = Math.abs(dx !== 0 ? by - ay : bx - ax);
    const score = (touching(a, b) ? 0 : 1e6) + (lateralOverlap > TOL ? 0 : 1e5) + along + across * 2;
    if (!best || score < best.score) best = { id: b.id, score };
  }
  return best?.id ?? null;
}

/** 같은 종류 캐비닛을 가로 × 세로로 채운 목록 (x0, y0 = 왼쪽 위 mm) */
export function fillGrid(type: CabinetSpec, cols: number, rows: number, x0: number, y0: number, makeId: () => string): CabinetInstance[] {
  const out: CabinetInstance[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({ id: makeId(), typeId: type.id, x: x0 + c * type.widthMm, y: y0 + r * type.heightMm });
    }
  }
  return out;
}

/** 크기별 캐비닛 수량 (자재표용, 종류 이름 기준). 많은 순 */
export function cabinetTypeCounts(l: ScreenLayout): { type: CabinetSpec; count: number }[] {
  const map = new Map<string, { type: CabinetSpec; count: number }>();
  for (const it of l.items) {
    const e = map.get(it.type.id) ?? { type: it.type, count: 0 };
    e.count += 1;
    map.set(it.type.id, e);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}
