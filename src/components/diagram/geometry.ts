import { buildLayout, cabinetTypeCounts, type ScreenLayout } from '../../core/layout';
import type { Cell, Project } from '../../types';

/** 배선도 좌표 (그림 단위). 캐비닛은 실제 mm 위치·크기 비율대로 */
export interface Geometry {
  /** 가장 많이 쓴 캐비닛의 그림 크기 (글자·선 굵기 기준) */
  cellW: number;
  cellH: number;
  padL: number;
  padT: number;
  padR: number;
  padB: number;
  width: number;
  height: number;
  gridW: number;
  gridH: number;
  font: number;
  /** 그림 단위 / mm */
  k: number;
  layout: ScreenLayout;
  rects: Map<string, Rect>;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 좌우 최소 여백, 그림 최소 폭 (제목·범례가 들어갈 자리) */
export const SIDE_MARGIN = 60;
export const MIN_WIDTH = 680;

/**
 * 화면 전체를 가로 가운데에 놓는다 (좌우 여백 동일)
 * extraBottom: 범례 높이 (없으면 0)
 */
export function computeGeometry(p: Project, extraBottom = 0): Geometry {
  const layout = buildLayout(p);
  const main = cabinetTypeCounts(layout)[0]?.type ?? p.cabinetTypes[0];
  // 가장 많이 쓴 캐비닛 폭을 100으로 두고 mm 비율로 그림
  const cellW = 100;
  const k = main && main.widthMm > 0 ? cellW / main.widthMm : 0.2;
  const cellH = Math.max(30, (main?.heightMm ?? 500) * k);
  const gridW = layout.widthMm * k;
  const gridH = Math.max(layout.heightMm * k, layout.items.length ? 0 : cellH);
  const width = Math.max(gridW + SIDE_MARGIN * 2, MIN_WIDTH);
  const padL = (width - gridW) / 2;
  const padR = width - padL - gridW;
  const padT = 84;
  const padB = 48 + extraBottom;
  const rects = new Map<string, Rect>(layout.items.map((it) => [it.id, {
    x: padL + (it.x - layout.minX) * k,
    y: padT + (it.y - layout.minY) * k,
    w: it.w * k,
    h: it.h * k,
  }]));
  return {
    cellW, cellH, padL, padT, padR, padB, width,
    height: padT + gridH + padB,
    gridW, gridH,
    font: Math.min(cellW, cellH) * 0.17,
    k, layout, rects,
  };
}

const EMPTY: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** 캐비닛의 위치와 크기 (그림 좌표) */
export function cellRect(g: Geometry, cell: Cell): Rect {
  return g.rects.get(cell) ?? EMPTY;
}

export function cellOrigin(g: Geometry, cell: Cell): { x: number; y: number } {
  const r = cellRect(g, cell);
  return { x: r.x, y: r.y };
}

export function cellCenter(g: Geometry, cell: Cell): { x: number; y: number } {
  const r = cellRect(g, cell);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** 캐비닛 이름 (행-열) */
export function cellLabel(g: Geometry, cell: Cell): string {
  return g.layout.byId.get(cell)?.label ?? '';
}
