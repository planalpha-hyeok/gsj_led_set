import type { CabinetSpec, Project } from '../types';
import { buildLayout, cabinetTypeCounts } from './layout';

export interface ScreenInfo {
  cabinetCount: number;
  /** 가장 많이 쓴 캐비닛 종류 (포트당 개수 등 기준) */
  mainType?: CabinetSpec;
  /** 기준 캐비닛 1개 픽셀 */
  cabinetPixels: number;
  /** 전체 범위 해상도 (빈칸 포함) */
  widthPx: number;
  heightPx: number;
  /** 실제 LED 픽셀 합계 (빈칸 제외) */
  totalPixels: number;
  /** 전체 범위 크기 (빈칸 포함) */
  widthMm: number;
  heightMm: number;
  /** 실제 캐비닛 면적 합계 (빈칸 제외) */
  areaM2: number;
  weightKg: number;
  pitchMm: number;
  aspect: string;
}

/** 화면 전체 크기·해상도 계산 */
export function computeScreen(p: Project): ScreenInfo {
  const l = buildLayout(p);
  const mainType = cabinetTypeCounts(l)[0]?.type ?? p.cabinetTypes[0];
  return {
    cabinetCount: l.items.length,
    mainType,
    cabinetPixels: mainType ? mainType.widthPx * mainType.heightPx : 0,
    widthPx: l.widthPx,
    heightPx: l.heightPx,
    totalPixels: l.totalPixels,
    widthMm: l.widthMm,
    heightMm: l.heightMm,
    areaM2: l.items.reduce((s, i) => s + i.w * i.h, 0) / 1_000_000,
    weightKg: l.items.reduce((s, i) => s + i.type.weightKg, 0),
    pitchMm: mainType && mainType.widthPx > 0 ? mainType.widthMm / mainType.widthPx : 0,
    aspect: aspectText(l.widthPx, l.heightPx),
  };
}

function aspectText(w: number, h: number): string {
  if (w <= 0 || h <= 0) return '-';
  const ratio = w / h;
  const known: [number, string][] = [[16 / 9, '16:9'], [4 / 3, '4:3'], [21 / 9, '21:9'], [1, '1:1'], [9 / 16, '9:16'], [32 / 9, '32:9']];
  for (const [v, t] of known) if (Math.abs(ratio - v) < 0.01) return t;
  return `${ratio.toFixed(2)}:1`;
}
