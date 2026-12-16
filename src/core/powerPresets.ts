import type { Project } from '../types';

/**
 * 전기 계산 기준 묶음
 * - company (회사 기준, 기본값): 현장 경험 기준. SMPS 정격 그대로, 차단기 정격 그대로, 한 라인 3,700W
 *   → 200W 캐비닛 한 라인 18개
 * - conservative (보수적): SMPS 효율 85%, 차단기 연속 사용 80%, 케이블 16A
 *   → 200W 캐비닛 한 라인 14개
 * 차단기 정격·전압·역률은 바꾸지 않음 (현장 설비 값이므로)
 */
export type PowerPreset = 'company' | 'conservative';

interface PresetValues {
  smpsEfficiency: number;
  derate: number;
  chainLimitA: number;
  lineLimitW: number;
}

export const POWER_PRESETS: Record<PowerPreset, PresetValues> = {
  company: { smpsEfficiency: 1, derate: 1, chainLimitA: 20, lineLimitW: 3700 },
  conservative: { smpsEfficiency: 0.85, derate: 0.8, chainLimitA: 16, lineLimitW: 3700 },
};

export const presetLabel: Record<PowerPreset, string> = {
  company: '회사 기준',
  conservative: '보수적',
};

/** 기준 묶음 적용: 전기 조건 + 모든 SMPS 캐비닛 종류의 효율 */
export function applyPowerPreset(p: Project, preset: PowerPreset): Pick<Project, 'power' | 'cabinetTypes'> {
  const v = POWER_PRESETS[preset];
  return {
    power: { ...p.power, derate: v.derate, chainLimitA: v.chainLimitA, lineLimitW: v.lineLimitW },
    cabinetTypes: p.cabinetTypes.map((t) => (t.powerMode === 'smps' ? { ...t, smpsEfficiency: v.smpsEfficiency } : t)),
  };
}

/** 지금 설정이 어느 기준 묶음과 같은지 (직접 바꿨으면 null) */
export function detectPowerPreset(p: Project): PowerPreset | null {
  for (const key of Object.keys(POWER_PRESETS) as PowerPreset[]) {
    const v = POWER_PRESETS[key];
    const same = p.power.derate === v.derate && p.power.chainLimitA === v.chainLimitA && p.power.lineLimitW === v.lineLimitW
      && p.cabinetTypes.every((t) => t.powerMode !== 'smps' || t.smpsEfficiency === v.smpsEfficiency);
    if (same) return key;
  }
  return null;
}
