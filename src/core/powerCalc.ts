import type { CabinetSpec, Cell, Project } from '../types';
import { cabinetAreaM2 } from './cabinetBuild';
import { buildLayout, cabinetTypeCounts, type ScreenLayout } from './layout';

export interface PowerTotals {
  /** 캐비닛 1개 SMPS 정격 출력 합계 (W, 가장 많이 쓴 종류 기준) */
  cabinetSmpsW: number;
  /** 캐비닛 1개 최대 입력 전력 (W) = SMPS 정격 × 개수 ÷ 효율 */
  cabinetW: number;
  /** 캐비닛 1개 전류 (A, 상전압 기준) */
  cabinetA: number;
  /** 최대 입력 전력 합계 (W) */
  totalW: number;
  /** 피상전력 (kVA) */
  totalKVA: number;
  /** 단상 총 전류 (A) */
  singlePhaseA: number;
  /** 3상 평형 시 선전류 (A) = P / (√3 × V선간 × 역률) */
  threePhaseLineA: number;
}

/**
 * 캐비닛 종류 1개의 최대 입력 전력 (W)
 * - SMPS 기준: SMPS 정격 출력 × 개수 ÷ 효율
 * - ㎡당 W 기준: 사양서 소비전력(W/㎡) × 캐비닛 면적 (이미 입력 전력이므로 효율로 나누지 않음)
 */
export function typePowerW(t: CabinetSpec): number {
  if (t.powerMode === 'area') return t.powerPerM2 * cabinetAreaM2(t);
  const eff = t.smpsEfficiency > 0 ? t.smpsEfficiency : 1;
  return (t.smpsW * t.smpsCount) / eff;
}

/** 배치된 캐비닛 1개의 입력 전력 (W). 없는 캐비닛은 0 */
export function cabinetPowerW(l: ScreenLayout, id: Cell): number {
  const it = l.byId.get(id);
  return it ? typePowerW(it.type) : 0;
}

/** 상전압 × 역률: W ↔ A 환산 값 */
export function voltPf(p: Project): number {
  return p.power.phaseVoltage * (p.power.powerFactor > 0 ? p.power.powerFactor : 1);
}

/**
 * 전력·전류 계산 (항상 최대 전력 기준, 캐비닛마다 종류별 전력 합산)
 * cabinetW / cabinetA / cabinetSmpsW 는 가장 많이 쓴 캐비닛 종류 기준 (표시용)
 */
export function computePower(p: Project): PowerTotals {
  const pw = p.power;
  const l = buildLayout(p);
  const main = cabinetTypeCounts(l)[0]?.type ?? p.cabinetTypes[0];
  const cabinetW = main ? typePowerW(main) : 0;
  const pf = pw.powerFactor > 0 ? pw.powerFactor : 1;
  const totalW = l.items.reduce((s, it) => s + typePowerW(it.type), 0);
  return {
    cabinetSmpsW: main ? main.smpsW * main.smpsCount : 0,
    cabinetW,
    cabinetA: cabinetW / voltPf(p),
    totalW,
    totalKVA: totalW / pf / 1000,
    singlePhaseA: totalW / voltPf(p),
    threePhaseLineA: totalW / (Math.sqrt(3) * pw.lineVoltage * pf),
  };
}

/** 표준 차단기 정격 (A) 중 필요 전류 ÷ 사용률 이상인 최소값 */
const STANDARD_BREAKERS = [16, 20, 30, 32, 40, 50, 60, 63, 75, 100, 125, 150, 175, 200, 225, 250, 300, 400, 500, 630];

export function recommendBreaker(currentA: number, derate: number): number | null {
  const need = currentA / (derate > 0 ? derate : 1);
  return STANDARD_BREAKERS.find((b) => b >= need) ?? null;
}
