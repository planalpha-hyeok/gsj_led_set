import { cabinetFromModules } from '../core/cabinetBuild';
import { findModule } from '../data/modules';
import type { CabinetInstance, CabinetSpec, DataRun, PowerRun } from '../types';
import { defaultCabinet } from './defaults';

/**
 * 이전 버전(1·2) 프로젝트 → 버전 3 (캐비닛 목록)
 * - 행 × 열 격자를 캐비닛 목록으로 펼침 (위치 mm, id = k-열-행)
 * - 열별 폭·행별 높이 변경은 크기가 다른 캐비닛 종류로 변환
 * - 배선의 {c, r} 칸 → 캐비닛 id
 * 계산 결과(해상도·전력·배선)가 바뀌지 않도록 변환한다.
 */
type Raw = Record<string, unknown>;

export function isV3(raw: Raw): boolean {
  return Array.isArray(raw.cabinets) && Array.isArray(raw.cabinetTypes);
}

/** 이전 캐비닛 전력 값(최대/평균 W)을 SMPS 방식으로 (결과 유지: 정격 = 최대 W, 효율 100%) */
export function migrateCabinetSpec(raw: Raw | undefined, fallbackId: string): CabinetSpec {
  const d = defaultCabinet();
  const cab = { ...d, ...(raw as Partial<CabinetSpec>) } as CabinetSpec & { powerMaxW?: number; powerAvgW?: number };
  if (typeof cab.powerMaxW === 'number') {
    cab.smpsW = cab.powerMaxW;
    cab.smpsCount = 1;
    cab.smpsEfficiency = 1;
  }
  if (cab.powerMode !== 'area') cab.powerMode = 'smps';
  if (typeof cab.powerPerM2 !== 'number') cab.powerPerM2 = 0;
  delete cab.powerMaxW;
  delete cab.powerAvgW;
  // 모듈 정보가 없던 캐비닛은 직접 입력 캐비닛 (기본값의 모듈 정보가 섞이지 않게)
  if (raw && !(raw as Partial<CabinetSpec>).moduleId) {
    delete cab.moduleId;
    delete cab.moduleCols;
    delete cab.moduleRows;
  }
  // 예전 버전은 템플릿 이름 등이 id였으므로 종류 id는 새로 지정
  cab.id = fallbackId;
  return cab;
}

export function migrateToV3(raw: Raw): Raw {
  if (isV3(raw)) return raw;

  const base = migrateCabinetSpec(raw.cabinet as Raw | undefined, 't-base');
  const cols = Number.isInteger(raw.cols) && (raw.cols as number) > 0 ? (raw.cols as number) : 5;
  const rows = Number.isInteger(raw.rows) && (raw.rows as number) > 0 ? (raw.rows as number) : 3;
  const mod = findModule(base.moduleId);
  const colMods = (raw.colModules ?? {}) as Record<string, number>;
  const rowMods = (raw.rowModules ?? {}) as Record<string, number>;
  const override = (map: Record<string, number>, i: number, baseN: number | undefined) => {
    const v = map[String(i)];
    return mod && typeof v === 'number' && v >= 1 && Math.round(v) !== baseN ? Math.round(v) : undefined;
  };

  const colN = Array.from({ length: cols }, (_, c) => override(colMods, c, base.moduleCols));
  const rowN = Array.from({ length: rows }, (_, r) => override(rowMods, r, base.moduleRows));
  const types = new Map<string, CabinetSpec>([['base', base]]);
  const typeFor = (c: number, r: number): CabinetSpec => {
    if (colN[c] === undefined && rowN[r] === undefined) return base;
    const mc = colN[c] ?? base.moduleCols ?? 1;
    const mr = rowN[r] ?? base.moduleRows ?? 1;
    const key = `${mc}x${mr}`;
    if (!types.has(key)) types.set(key, cabinetFromModules({ ...base, id: `t-${key}` }, mod!, mc, mr));
    return types.get(key)!;
  };

  const widths = Array.from({ length: cols }, (_, c) => typeFor(c, 0).widthMm);
  const heights = Array.from({ length: rows }, (_, r) => typeFor(0, r).heightMm);
  const cabinets: CabinetInstance[] = [];
  let y = 0;
  for (let r = 0; r < rows; r++) {
    let x = 0;
    for (let c = 0; c < cols; c++) {
      cabinets.push({ id: `k-${c}-${r}`, typeId: typeFor(c, r).id, x, y });
      x += widths[c];
    }
    y += heights[r];
  }

  const toId = (cell: unknown) => {
    const o = cell as { c?: number; r?: number };
    return typeof o?.c === 'number' && typeof o?.r === 'number' ? `k-${o.c}-${o.r}` : String(cell);
  };
  const mapRuns = <T extends { cells: unknown[] }>(runs: unknown): T[] | undefined =>
    Array.isArray(runs) ? (runs as T[]).map((r) => ({ ...r, cells: (r.cells ?? []).map(toId) })) : undefined;

  const out: Raw = { ...raw };
  delete out.cabinet;
  delete out.cols;
  delete out.rows;
  delete out.colModules;
  delete out.rowModules;
  delete out.mapping;
  out.cabinetTypes = [...types.values()];
  out.cabinets = cabinets;
  const dr = mapRuns<DataRun>(raw.dataRuns);
  const pr = mapRuns<PowerRun>(raw.powerRuns);
  if (dr) out.dataRuns = dr;
  if (pr) out.powerRuns = pr;
  return out;
}
