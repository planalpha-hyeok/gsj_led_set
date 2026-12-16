import type { Project } from '../types';
import type { Analysis } from './analyze';
import { limitByLabel } from './powerCircuit';
import { buildLayout, cabinetTypeCounts } from './layout';
import { typePowerW } from './powerCalc';

export interface ReportRow {
  label: string;
  value: string;
  note?: string;
}

export interface Report {
  summary: ReportRow[];
  power: ReportRow[];
  bom: ReportRow[];
  ports: string[][];
  circuits: string[][];
}

const n = (v: number) => v.toLocaleString();
const sumJumpers = (groups: { cells: unknown[] }[]) => groups.reduce((s, g) => s + Math.max(0, g.cells.length - 1), 0);

/** 보고서용 표 데이터 (화면 표와 PDF가 같은 데이터를 사용) */
export function buildReport(p: Project, a: Analysis): Report {
  const s = a.screen;
  const pw = a.power;
  const three = p.power.system === 'three';
  const ports = a.data?.ports ?? [];
  const units = a.data?.units.length ?? 0;
  const circuits = a.circuits.circuits;

  const types = cabinetTypeCounts(buildLayout(p));
  const summary: ReportRow[] = [
    { label: '캐비닛', value: `${n(s.cabinetCount)}개 (${types.length}종)`, note: types.map((x) => `${x.type.name} ×${x.count}`).join(', ') },
    { label: '해상도', value: `${n(s.widthPx)} × ${n(s.heightPx)} px (${s.aspect})`, note: `${n(s.totalPixels)} px` },
    { label: '크기', value: `${(s.widthMm / 1000).toFixed(3)} × ${(s.heightMm / 1000).toFixed(3)} m`, note: `${s.areaM2.toFixed(2)} m²` },
    { label: '피치', value: `${s.pitchMm.toFixed(2)} mm` },
    { label: '무게', value: `${n(Math.round(s.weightKg))} kg`, note: '캐비닛만, 구조물 제외' },
    { label: '컨트롤러', value: a.controller ? `${a.controller.model} × ${units}대` : '-', note: a.data ? `포트당 ${n(a.data.portCapacity)} px` : undefined },
    { label: '수신카드', value: a.card ? `${a.card.model} × ${a.cardResult?.totalCards ?? 0}장` : '-' },
  ];

  const power: ReportRow[] = [
    ...types.map(({ type: t }) => ({
      label: `${t.widthMm}×${t.heightMm} 1개`,
      value: `${typePowerW(t).toFixed(1)} W`,
      note: t.powerMode === 'area'
        ? `${t.powerPerM2} W/㎡ × ${((t.widthMm * t.heightMm) / 1e6).toFixed(4)}㎡`
        : `SMPS ${t.smpsW}W × ${t.smpsCount} ÷ 효율 ${Math.round(t.smpsEfficiency * 100)}%`,
    })),
    { label: '최대 전력', value: `${(pw.totalW / 1000).toFixed(2)} kW`, note: `역률 ${p.power.powerFactor}` },
    { label: '피상전력', value: `${pw.totalKVA.toFixed(2)} kVA` },
    three
      ? { label: '상별 전류', value: a.phases.phases.map((x) => `${x.phase} ${x.currentA.toFixed(1)}A`).join(' / '), note: `불평형 ${a.phases.imbalancePct.toFixed(1)}%` }
      : { label: '총 전류', value: `${pw.singlePhaseA.toFixed(1)} A`, note: `${p.power.phaseVoltage}V 단상` },
    { label: '메인 차단기 (참고)', value: a.mainBreakerA ? `${a.mainBreakerA} A 이상` : '분전반 분할 필요', note: `사용률 ${Math.round(p.power.derate * 100)}% 기준` },
    { label: '회로(한 라인) 허용', value: `${Math.round(a.circuits.circuitLimitW).toLocaleString()} W · ${a.circuits.circuitLimitA.toFixed(1)} A`,
      note: `${limitByLabel[a.circuits.limitBy]} 기준 (차단기 ${p.power.breakerA}A×${Math.round(p.power.derate * 100)}%, 케이블 ${p.power.chainLimitA}A${p.power.lineLimitW > 0 ? `, 한 라인 ${p.power.lineLimitW.toLocaleString()}W` : ''} 중 가장 엄격한 값)` },
  ];

  // 종류가 여러 개면 종류별 수량
  const sizeRows: ReportRow[] = types.length > 1
    ? types.map((x) => ({ label: `  └ ${x.type.name}`, value: `${x.count} 개`, note: `${x.type.widthPx}×${x.type.heightPx}px` }))
    : [];

  const bom: ReportRow[] = [
    { label: '캐비닛', value: `${n(s.cabinetCount)} 개` },
    ...sizeRows,
    { label: '수신카드', value: `${n(a.cardResult?.totalCards ?? 0)} 장` },
    { label: '컨트롤러', value: `${units} 대` },
    { label: '데이터 케이블 (컨트롤러 → 캐비닛)', value: `${ports.length} 개` },
    { label: '데이터 점퍼 (캐비닛 간)', value: `${sumJumpers(ports)} 개` },
    { label: '전원 회로 (분기 차단기)', value: `${circuits.length} 개` },
    { label: '전원 인입 케이블', value: `${circuits.length} 개` },
    { label: '전원 점퍼 (캐비닛 간)', value: `${sumJumpers(circuits)} 개` },
  ];
  if ((a.data?.unassigned ?? 0) > 0 || a.circuits.unassigned > 0) {
    bom.push({ label: '미연결 캐비닛', value: `데이터 ${a.data?.unassigned ?? 0} / 전원 ${a.circuits.unassigned}`, note: '배선 미완료' });
  }

  const portRows = [...ports].sort((x, y) => x.unit - y.unit || x.portNo - y.portNo).map((pr) => [
    pr.label,
    String(pr.cells.length),
    n(pr.pixels),
    `${(pr.load * 100).toFixed(1)}%`,
  ]);

  const circuitRows = circuits.map((c) => [
    c.label,
    three ? c.phase : '-',
    String(c.cells.length),
    n(Math.round(c.watts)),
    c.currentA.toFixed(2),
    `${(c.load * 100).toFixed(1)}%`,
  ]);

  return { summary, power, bom, ports: portRows, circuits: circuitRows };
}

export const portHeader = ['포트', '캐비닛', '픽셀', '사용률'];
export const circuitHeader = ['회로', '상', '캐비닛', '전력(W)', '전류(A)', '사용률'];
