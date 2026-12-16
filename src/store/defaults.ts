import { cabinetFromModules } from '../core/cabinetBuild';
import { fillGrid } from '../core/layout';
import { findModule } from '../data/modules';
import type { CabinetSpec, DataRun, Phase, PowerRun, Project } from '../types';

export function newId(prefix = 'p'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function newDataRun(unit: number, port: number): DataRun {
  return { id: newId('d'), unit, port, cells: [] };
}

export function newPowerRun(phase: Phase): PowerRun {
  return { id: newId('c'), phase, cells: [] };
}

/** 캐비닛 기본값: 320×160 P1.86 모듈 2×3 (640×480), SMPS 200W × 1개, 효율 100% (회사 기준) */
export function defaultCabinet(): CabinetSpec {
  const base: CabinetSpec = {
    id: newId('t'), name: '', widthPx: 0, heightPx: 0, widthMm: 0, heightMm: 0,
    smpsW: 200, smpsCount: 1, smpsEfficiency: 1,
    powerMode: 'smps', powerPerM2: 0, weightKg: 8,
  };
  return cabinetFromModules(base, findModule('m320-p186')!, 2, 3);
}

/** 새 프로젝트 기본값: 640×480 P1.86 캐비닛 5×3, Colorlight X4m, 전기는 회사 기준 (한 라인 3,700W, 차단기·케이블 20A 그대로) */
export function defaultProject(): Project {
  const type = defaultCabinet();
  return {
    version: 3,
    id: newId(),
    name: '새 프로젝트',
    updatedAt: Date.now(),
    cabinetTypes: [type],
    cabinets: fillGrid(type, 5, 3, 0, 0, () => newId('k')),
    controllerId: 'cl-x4m',
    receivingCardId: 'cl-k5plus',
    bitDepth: 8,
    frameRate: 60,
    power: {
      system: 'single',
      phaseVoltage: 220,
      lineVoltage: 380,
      powerFactor: 0.95,
      breakerA: 20,
      derate: 1,
      chainLimitA: 20,
      lineLimitW: 3700,
    },
    dataRuns: [newDataRun(0, 1)],
    powerRuns: [newPowerRun('L1')],
    customControllers: [],
    customCards: [],
  };
}
