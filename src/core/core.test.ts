import { describe, expect, it } from 'vitest';
import { findModule } from '../data/modules';
import { defaultProject } from '../store/defaults';
import { normalizeProject } from '../store/persistence';
import { appendCell, findOwner, pruneRuns, removeLast, truncateAfter } from '../store/wiringOps';
import type { ControllerSpec, DataRun, Project } from '../types';
import { analyze } from './analyze';
import { cabinetFromModules } from './cabinetBuild';
import { nextFreePort } from './dataMapping';
import { buildLayout, neighbor, overlaps, touching } from './layout';
import { duplicate, fillOrigin, snapDelta } from './layoutEdit';
import { effectivePortCapacity } from './portCapacity';
import { applyPowerPreset, detectPowerPreset } from './powerPresets';
import { computePhaseLoads, suggestPhase } from './threePhase';

/** 기본 프로젝트(640×480 P1.86, 5×3, X4m)에서 열 c, 행 r 캐비닛 id */
function idAt(p: Project, c: number, r: number): string {
  const t = p.cabinetTypes[0];
  const k = p.cabinets.find((x) => x.x === c * t.widthMm && x.y === r * t.heightMm);
  if (!k) throw new Error(`no cabinet at ${c},${r}`);
  return k.id;
}
const col = (p: Project, c: number) => [0, 1, 2].map((r) => idAt(p, c, r));

/** 기본 프로젝트에 배선 채우기 */
function wired(): Project {
  const p = defaultProject();
  // 포트당 floor(655,360 / (344×258=88,752)) = 7개 → 열 2개(6개)씩
  p.dataRuns = [
    { id: 'a', unit: 0, port: 1, cells: [...col(p, 0), ...col(p, 1).reverse()] },
    { id: 'b', unit: 0, port: 2, cells: [...col(p, 2), ...col(p, 3).reverse()] },
    { id: 'c', unit: 0, port: 3, cells: col(p, 4) },
  ];
  p.powerRuns = [
    { id: 'x', phase: 'L1', cells: [...col(p, 0), ...col(p, 1).reverse(), ...col(p, 2)] },
    { id: 'y', phase: 'L1', cells: [...col(p, 3), ...col(p, 4).reverse()] },
  ];
  return p;
}

describe('기본 프로젝트', () => {
  it('640×480 P1.86 5×3 = 1720×774, X4m 포트당 최대 7개', () => {
    const a = analyze(defaultProject());
    expect(a.screen.cabinetCount).toBe(15);
    expect([a.screen.widthPx, a.screen.heightPx]).toEqual([1720, 774]);
    expect(a.data!.cabinetsPerPort).toBe(7);
    expect(a.data!.unassigned).toBe(15);
  });
  it('배선 완료 시 미연결 0, 오류 없음, 전력·전류', () => {
    const a = analyze(wired());
    expect(a.data!.unassigned).toBe(0);
    expect(a.circuits.unassigned).toBe(0);
    expect(a.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(a.data!.ports[0].load).toBeCloseTo(532512 / 655360, 6);
    // 회사 기준: SMPS 200W 그대로, ÷ (220 × 0.95) = 0.957A × 9, 한 라인 3,700W → 18개
    expect(a.power.cabinetW).toBeCloseTo(200, 6);
    expect(a.circuits.circuits[0].currentA).toBeCloseTo((200 / 209) * 9, 6);
    expect(a.circuits.cabinetsPerCircuit).toBe(18);
  });
});

describe('수동 배선 검사', () => {
  it('포트 용량 초과', () => {
    const p = wired();
    p.dataRuns = [{ id: 'a', unit: 0, port: 1, cells: [...col(p, 0), ...col(p, 1), idAt(p, 2, 0), idAt(p, 2, 1)] }];
    expect(analyze(p).issues.some((i) => i.severity === 'error' && i.message.includes('포트 용량 초과'))).toBe(true);
  });
  it('같은 포트 번호 중복 / 장비 포트 수 초과', () => {
    const p = wired();
    p.dataRuns[1].port = 1;
    p.dataRuns[2].port = 5;
    const msgs = analyze(p).issues.map((i) => i.message).join('\n');
    expect(msgs).toContain('같은 포트 번호');
    expect(msgs).toContain('포트가 4개뿐');
  });
  it('붙어 있지 않은 연결 경고 (이름은 행-열)', () => {
    const p = wired();
    p.dataRuns[2].cells = [idAt(p, 4, 0), idAt(p, 4, 2), idAt(p, 4, 1)];
    expect(analyze(p).issues.some((i) => i.message.includes('1-5 → 3-5') && i.message.includes('붙어 있지 않음'))).toBe(true);
  });
  it('회로 과부하', () => {
    const p = wired();
    p.powerRuns = [{ id: 'x', phase: 'L1', cells: p.cabinets.map((c) => c.id) }];
    expect(analyze(p).issues.some((i) => i.message.includes('회로 과부하'))).toBe(false); // 15 × 200W = 3,000W ≤ 3,700W
    p.power = { ...p.power, lineLimitW: 2800 };
    expect(analyze(p).issues.some((i) => i.message.includes('회로 과부하'))).toBe(true);
  });
  it('캐비닛을 지우면 배선에서도 빠짐 (정규화)', () => {
    const p = wired();
    p.cabinets = p.cabinets.filter((c) => c.id !== idAt(p, 0, 0));
    expect(normalizeProject(p).dataRuns[0].cells).toHaveLength(5);
  });
});

describe('배선 편집 함수', () => {
  const runs: DataRun[] = [{ id: 'a', unit: 0, port: 1, cells: ['k1', 'k2'] }, { id: 'b', unit: 0, port: 2, cells: [] }];
  it('추가: 다른 배선에 있는 캐비닛은 추가 안 됨', () => {
    expect(appendCell(runs, 'b', 'k1')).toBe(runs);
    expect(appendCell(runs, 'b', 'k3')[1].cells).toEqual(['k3']);
  });
  it('마지막 제거 / 잘라내기 / 찾기 / 정리', () => {
    expect(removeLast(runs, 'a')[0].cells).toEqual(['k1']);
    expect(truncateAfter(runs, 'a', 0)[0].cells).toEqual(['k1']);
    expect(findOwner(runs, 'k2')).toEqual({ run: runs[0], pos: 1 });
    expect(pruneRuns(runs, new Set(['k1']))[0].cells).toEqual(['k1']);
    expect(pruneRuns(runs, new Set(['k1', 'k2']))).toBe(runs);
  });
  it('다음 빈 포트', () => {
    const p = wired();
    expect(nextFreePort(p, 4)).toEqual({ unit: 0, port: 4 });
    p.dataRuns.push({ id: 'd', unit: 0, port: 4, cells: [] });
    expect(nextFreePort(p, 4)).toEqual({ unit: 1, port: 1 });
  });
});

describe('포트 용량 / 3상', () => {
  const ctrl = { pixelsPerPort: 650000, maxPixels: 2600000, ports: 4 } as ControllerSpec;
  it('8bit 60Hz / 10bit / 120Hz', () => {
    expect(effectivePortCapacity(ctrl, 8, 60)).toBe(650000);
    expect(effectivePortCapacity(ctrl, 10, 60)).toBe(325000);
    expect(effectivePortCapacity(ctrl, 8, 120)).toBe(325000);
  });
  it('상별 합계, 불평형률, 추천 상', () => {
    const mk = (phase: 'L1' | 'L2' | 'L3', a: number) => ({ index: 0, id: '', label: '', cells: [], currentA: a, watts: a * 220, load: 0, phase });
    const r = computePhaseLoads([mk('L1', 10), mk('L2', 10), mk('L3', 5)], true);
    expect(r.phases.map((x) => x.currentA)).toEqual([10, 10, 5]);
    expect(r.imbalancePct).toBeCloseTo((5 / (25 / 3)) * 100, 6);
    expect(suggestPhase(r.phases)).toBe('L3');
  });
});

describe('모듈 조합 캐비닛 / ㎡당 W', () => {
  const base = defaultProject().cabinetTypes[0];
  it('320×160 P1.86 2×4 = 640×640, 344×344px, id 유지', () => {
    const c = cabinetFromModules(base, findModule('m320-p186')!, 2, 4);
    expect([c.widthMm, c.heightMm, c.widthPx, c.heightPx]).toEqual([640, 640, 344, 344]);
    expect(c.name).toBe('640×640 P1.86 (모듈 8장)');
    expect(c.id).toBe(base.id);
  });
  it('600W/㎡ × 0.3072㎡ = 184.32W, 0이면 오류', () => {
    const p = defaultProject();
    p.cabinetTypes = [{ ...base, powerMode: 'area', powerPerM2: 600 }];
    expect(analyze(p).power.cabinetW).toBeCloseTo(184.32, 6);
    p.cabinetTypes = [{ ...base, powerMode: 'area', powerPerM2: 0 }];
    expect(analyze(p).issues.some((i) => i.message.includes('캐비닛 전력이 0'))).toBe(true);
  });
});

describe('자유 배치 (캐비닛마다 크기·위치 다름)', () => {
  /** 640×480 P1.86 2개 + 그 오른쪽에 320×480 P1.86 1개, 아래 줄은 엇갈림, 빈칸 있음 */
  function free(): Project {
    const p = defaultProject();
    const big = p.cabinetTypes[0];
    const small = cabinetFromModules({ ...big, id: 'small' }, findModule('m320-p186')!, 1, 3);
    p.cabinetTypes = [big, small];
    p.cabinets = [
      { id: 'a', typeId: big.id, x: 0, y: 0 },
      { id: 'b', typeId: big.id, x: 640, y: 0 },
      { id: 'c', typeId: 'small', x: 1280, y: 0 },
      { id: 'd', typeId: 'small', x: 0, y: 480 },
      { id: 'e', typeId: big.id, x: 320, y: 480 },
      // 960~1600 아래 줄은 빈칸
    ];
    p.dataRuns = [];
    p.powerRuns = [];
    return p;
  }
  it('이름(행-열), 픽셀 좌표, 전체 해상도, 실제 픽셀 합', () => {
    const l = buildLayout(free());
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => l.byId.get(id)!.label)).toEqual(['1-1', '1-2', '1-3', '2-1', '2-2']);
    expect([l.byId.get('c')!.pxX, l.byId.get('e')!.pxX, l.byId.get('e')!.pxY]).toEqual([688, 172, 258]);
    expect([l.widthPx, l.heightPx, l.widthMm, l.heightMm]).toEqual([860, 516, 1600, 960]);
    expect(l.totalPixels).toBe(344 * 258 * 3 + 172 * 258 * 2);
  });
  it('붙어 있음 / 방향 이웃 / 겹침', () => {
    const l = buildLayout(free());
    const g = (id: string) => l.byId.get(id)!;
    expect(touching(g('a'), g('b'))).toBe(true);
    expect(touching(g('a'), g('e'))).toBe(true); // a 아래쪽 절반과 e 위쪽이 맞닿음
    expect(touching(g('c'), g('e'))).toBe(false);
    expect(neighbor(l, 'a', 1, 0)).toBe('b');
    expect(neighbor(l, 'b', 0, 1)).toBe('e');
    expect(neighbor(l, 'c', 1, 0)).toBeNull();
    expect(overlaps(l)).toEqual([]);
    const p = free();
    p.cabinets.push({ id: 'z', typeId: 'small', x: 100, y: 100 });
    expect(analyze(p).issues.some((i) => i.message.includes('겹침'))).toBe(true);
  });
  it('전력·수신카드는 캐비닛마다 계산 (SMPS 같으면 크기 무관)', () => {
    const a = analyze(free());
    expect(a.power.totalW).toBeCloseTo(200 * 5, 6);
    expect(a.cardResult!.totalCards).toBe(5);
  });
});

describe('배치 편집 함수', () => {
  it('자석: 가까운 가장자리에 붙고, 멀면 1mm 반올림', () => {
    const others = [{ x: 0, y: 0, w: 640, h: 480 }];
    const moving = [{ x: 700, y: 10, w: 320, h: 480 }];
    expect(snapDelta(moving, others, -40.4, -6.2, 38)).toEqual({ dx: -60, dy: -10 });
    expect(snapDelta(moving, others, 200.4, 300.6, 38)).toEqual({ dx: 200, dy: 301 });
  });
  it('채우기 위치 / 복제', () => {
    const boxes = [{ x: 0, y: 0, w: 3200, h: 1440 }];
    expect(fillOrigin(boxes, 'right')).toEqual({ x: 3200, y: 0 });
    expect(fillOrigin(boxes, 'below')).toEqual({ x: 0, y: 1440 });
    expect(fillOrigin(boxes, 'replace')).toEqual({ x: 0, y: 0 });
    const p = defaultProject();
    let n = 0;
    const dup = duplicate(p.cabinets.slice(0, 2), p.cabinetTypes, 'below', () => `n${n++}`);
    expect(dup.map((c) => [c.x, c.y])).toEqual([[0, 480], [640, 480]]);
  });
});

describe('이전 버전 파일 변환 (행×열 → 캐비닛 목록)', () => {
  /** 버전 2: 640×480 5×3, E열 1장 폭, 3행 2장 높이, 배선 {c,r} */
  const v2 = () => {
    const d = defaultProject();
    const cab = { ...d.cabinetTypes[0], id: 'old-template-id' };
    return {
      version: 2, id: 'old', name: '옛 프로젝트', updatedAt: 1,
      cabinet: cab, cols: 5, rows: 3, colModules: { '4': 1 }, rowModules: { '2': 2 },
      controllerId: 'cl-x4m', receivingCardId: 'cl-k5plus', bitDepth: 8, frameRate: 60, power: d.power,
      dataRuns: [{ id: 'a', unit: 0, port: 1, cells: [{ c: 4, r: 0 }, { c: 4, r: 1 }, { c: 4, r: 2 }] }],
      powerRuns: [], customControllers: [], customCards: [],
    } as unknown as Partial<Project>;
  };
  it('크기·해상도·종류·배선이 그대로 유지', () => {
    const p = normalizeProject(v2());
    const a = analyze(p);
    expect(p.version).toBe(3);
    expect(p.cabinets).toHaveLength(15);
    expect(p.cabinetTypes.map((t) => `${t.widthMm}x${t.heightMm}`).sort()).toEqual(['320x320', '320x480', '640x320', '640x480']);
    expect([a.screen.widthPx, a.screen.heightPx]).toEqual([1548, 688]);
    expect(p.dataRuns[0].cells).toEqual(['k-4-0', 'k-4-1', 'k-4-2']);
    expect(a.data!.ports[0].pixels).toBe(172 * 258 * 2 + 172 * 172);
  });
  it('버전 1(전력 W 입력) 캐비닛 → SMPS 같은 값 × 1, 효율 100%', () => {
    const raw = { ...v2(), cabinet: { id: 'x', name: 'old', widthPx: 128, heightPx: 128, widthMm: 500, heightMm: 500, powerMaxW: 300, weightKg: 7 }, colModules: {}, rowModules: {} } as unknown as Partial<Project>;
    const p = normalizeProject(raw);
    expect(p.cabinetTypes[0].moduleId).toBeUndefined();
    expect(analyze(p).power.cabinetW).toBe(300);
    expect(p.cabinetTypes[0].widthPx).toBe(128);
  });
});

describe('한 라인 최대 W / 계산 기준 묶음', () => {
  it('기본 = 회사 기준: 3,700W 적용 → 200W 캐비닛 18개', () => {
    const p = defaultProject();
    const a = analyze(p);
    expect(detectPowerPreset(p)).toBe('company');
    expect(a.circuits.limitBy).toBe('lineW');
    expect(a.circuits.circuitLimitW).toBeCloseTo(3700, 6);
    expect(a.circuits.cabinetsPerCircuit).toBe(18);
  });
  it('보수적: 효율 85% (235.3W), 20A×80% = 16A ≈ 3,344W → 14개', () => {
    const p = defaultProject();
    Object.assign(p, applyPowerPreset(p, 'conservative'));
    const a = analyze(p);
    expect(detectPowerPreset(p)).toBe('conservative');
    expect(a.power.cabinetW).toBeCloseTo(200 / 0.85, 6);
    expect(a.circuits.circuitLimitW).toBeCloseTo(16 * 220 * 0.95, 6);
    expect(a.circuits.cabinetsPerCircuit).toBe(14);
  });
  it('값을 직접 바꾸면 기준 묶음 아님, 0이면 한 라인 W 사용 안 함', () => {
    const p = defaultProject();
    p.power = { ...p.power, lineLimitW: 0 };
    expect(detectPowerPreset(p)).toBeNull();
    expect(analyze(p).circuits.limitBy).not.toBe('lineW');
  });
});
