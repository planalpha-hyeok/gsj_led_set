/**
 * 일정 → 프로젝트 만들기
 * - 한 일정에 LED가 여러 개소면 개소마다 프로젝트를 따로 만듦
 * - 채운 값(filled)과 확인이 필요한 값(todo)을 함께 돌려줌
 */
import { builtInControllers } from '../data';
import { modules, type ModuleSpec } from '../data/modules';
import { defaultCabinet, defaultProject, newId } from '../store/defaults';
import type { CabinetSpec, ControllerSpec, Project } from '../types';
import { cabinetFromModules } from './cabinetBuild';
import { fillGrid } from './layout';
import { parseSchedule, type ParsedScreen, type ScheduleGroup } from './scheduleParse';

export interface SitePlan {
  name: string;
  project: Project;
  filled: string[];
  todo: string[];
}

/** 일정에 캐비닛 정보가 없을 때 LED 크기를 나눠 보는 순서 (회사 기본 640×480 먼저) */
const GUESS_320 = [[640, 480], [640, 640], [960, 480], [960, 640], [320, 480], [320, 640]];
const GUESS_250 = [[500, 500], [500, 1000]];

const pitchOf = (m: ModuleSpec) => Number(m.pitch.replace(/^P/i, ''));

/** 피치가 같은 모듈 중 캐비닛 크기로 나눠떨어지는 것 */
function findModuleFor(pitch: number, w: number, h: number): ModuleSpec | undefined {
  return modules.find((m) => Math.abs(pitchOf(m) - pitch) < 0.02 && w % m.widthMm === 0 && h % m.heightMm === 0);
}

/** 캐비닛 종류 만들기: 맞는 모듈이 있으면 모듈 조합, 없으면 크기 ÷ 피치로 해상도 계산 */
function makeCabinet(w: number, h: number, pitch: number): CabinetSpec {
  const base = defaultCabinet();
  const m = findModuleFor(pitch, w, h);
  if (m) return cabinetFromModules(base, m, w / m.widthMm, h / m.heightMm);
  return {
    ...base,
    name: `${w}×${h} P${pitch}`,
    widthMm: w,
    heightMm: h,
    widthPx: Math.round(w / pitch),
    heightPx: Math.round(h / pitch),
    moduleId: undefined,
    moduleCols: undefined,
    moduleRows: undefined,
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]/g, '');

/** 프로세서 줄에서 목록에 있는 모델 찾기 (모델명이 단어로 정확히 일치할 때만. 예: X16E는 X16으로 보지 않음) */
export function matchController(text: string): ControllerSpec | undefined {
  const words = text.split(/[\s,/()]+/).map(norm).filter(Boolean);
  // 한 단어 또는 이어진 두 단어 ('VX400 Pro' → 'vx400pro')
  const keys = new Set([...words, ...words.slice(1).map((w, i) => words[i] + w)]);
  return [...builtInControllers]
    .sort((a, b) => b.model.length - a.model.length)
    .find((c) => keys.has(norm(c.model)));
}

function screenLabel(s: ParsedScreen): string {
  return `${s.W.toLocaleString()}×${s.H.toLocaleString()} mm${s.curved ? ' 커브드' : ''}`;
}

export function planFromSchedule(g: ScheduleGroup): SitePlan[] {
  const p = parseSchedule(g.desc);
  const screens: (ParsedScreen | undefined)[] = p.screens.length ? p.screens : [undefined];
  const multi = screens.length > 1;
  const ctrl = p.processor ? matchController(p.processor) : undefined;

  return screens.map((sc, i) => {
    const filled: string[] = [];
    const todo: string[] = [];
    const name = multi ? `${g.site} (${i + 1}개소)` : g.site;
    filled.push(`프로젝트 이름: ${name}`);

    if (sc) filled.push(`LED 크기: ${screenLabel(sc)}`);
    else todo.push('LED 크기를 읽지 못함');
    if (sc?.curved) todo.push('커브드 화면: 평면으로 배치됨');

    let pitch = p.pitch;
    if (pitch) filled.push(`피치: P${pitch}`);
    else {
      pitch = 1.86;
      todo.push('피치를 읽지 못함: P1.86으로 넣음');
    }

    // 캐비닛 크기·개수
    let cab: { w: number; h: number; nx: number; ny: number } | undefined;
    if (p.cab) {
      const total = { W: p.cab.w * p.cab.nx, H: p.cab.h * p.cab.ny };
      const same = sc && total.W === sc.W && total.H === sc.H;
      if (same || !sc) {
        cab = p.cab;
        filled.push(`캐비닛: ${p.cab.w}×${p.cab.h}, 가로 ${p.cab.nx} × 세로 ${p.cab.ny}`);
      } else if (!multi) {
        cab = p.cab;
        filled.push(`캐비닛: ${p.cab.w}×${p.cab.h}, 가로 ${p.cab.nx} × 세로 ${p.cab.ny}`);
        todo.push(`캐비닛 합계(${total.W}×${total.H})가 LED 크기와 다름: 확인 필요`);
      }
    }
    if (!cab && sc) {
      const use250 = modules.some((m) => m.widthMm === 250 && Math.abs(pitchOf(m) - pitch!) < 0.02) && sc.W % 500 === 0 && sc.H % 500 === 0;
      const list = use250 ? [...GUESS_250, ...GUESS_320] : [...GUESS_320, ...GUESS_250];
      const hit = list.find(([w, h]) => sc.W % w === 0 && sc.H % h === 0);
      if (hit) {
        cab = { w: hit[0], h: hit[1], nx: sc.W / hit[0], ny: sc.H / hit[1] };
        todo.push(`캐비닛 정보 없음: ${hit[0]}×${hit[1]}, 가로 ${cab.nx} × 세로 ${cab.ny}로 추정`);
      }
    }

    const type = cab ? makeCabinet(cab.w, cab.h, pitch) : makeCabinet(640, 480, pitch);
    if (!cab) todo.push('캐비닛 구성을 정하지 못함: 화면 탭에서 직접 배치');
    else if (!type.moduleId) todo.push(`P${pitch} ${cab.w}×${cab.h}에 맞는 모듈이 목록에 없음: 해상도는 크기 ÷ 피치로 계산`);

    const base = defaultProject();
    if (ctrl) filled.push(`컨트롤러: ${ctrl.model}`);
    else if (p.processor) todo.push(`프로세서 '${p.processor}'는 목록에 없음: 직접 선택`);
    else todo.push('프로세서를 읽지 못함: 기본값 X4m');

    const project: Project = {
      ...base,
      name,
      ...(g.id ? {scheduleSource: {eventId:g.id,screen:i,from:g.from,to:g.to,width:sc?.W,height:sc?.H,pitch:p.pitch}} : {}),
      cabinetTypes: [type],
      cabinets: cab ? fillGrid(type, cab.nx, cab.ny, 0, 0, () => newId('k')) : [],
      controllerId: ctrl?.id ?? base.controllerId,
    };
    return { name, project, filled, todo };
  });
}
