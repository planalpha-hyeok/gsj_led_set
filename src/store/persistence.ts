import type { Project } from '../types';
import { defaultProject } from './defaults';
import { migrateCabinetSpec, migrateToV3 } from './migrate';

/**
 * 브라우저 내부 저장 (localStorage)
 * 브라우저 데이터를 지우면 사라지므로, 중요한 프로젝트는 JSON 파일로 내보내서 보관
 */
const KEY_PROJECTS = 'gsj-led:projects';
const KEY_CURRENT = 'gsj-led:current';

function readAll(): Record<string, Project> {
  try {
    const raw = localStorage.getItem(KEY_PROJECTS);
    return raw ? (JSON.parse(raw) as Record<string, Project>) : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, Project>): void {
  try {
    localStorage.setItem(KEY_PROJECTS, JSON.stringify(all));
  } catch {
    /* 저장 불가 (사생활 보호 모드 등) → 무시 */
  }
}

export function listProjects(): Project[] {
  return Object.values(readAll()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveProject(p: Project): void {
  const all = readAll();
  all[p.id] = p;
  writeAll(all);
  try {
    localStorage.setItem(KEY_CURRENT, p.id);
  } catch {
    /* 무시 */
  }
}

export function deleteProject(id: string): void {
  const all = readAll();
  delete all[id];
  writeAll(all);
}

export function loadInitialProject(): Project {
  try {
    const id = localStorage.getItem(KEY_CURRENT);
    const all = readAll();
    if (id && all[id]) return normalizeProject(all[id]);
  } catch {
    /* 무시 */
  }
  return defaultProject();
}

/**
 * 불러온 데이터를 현재 버전(3)으로 맞춤
 * - 이전 버전(행 × 열 격자)은 캐비닛 목록으로 변환 (migrate.ts)
 * - 빠진 항목은 기본값으로 채움
 */
export function normalizeProject(input: Partial<Project> | Record<string, unknown>): Project {
  const d = defaultProject();
  const raw = migrateToV3(input as Record<string, unknown>) as Partial<Project>;
  const power = { ...d.power, ...raw.power };
  delete (power as { route?: unknown }).route;
  delete (power as { basis?: unknown }).basis;

  const types = Array.isArray(raw.cabinetTypes) && raw.cabinetTypes.length
    ? raw.cabinetTypes.map((t, i) => migrateCabinetSpec(t as unknown as Record<string, unknown>, t.id || `t-${i}`))
    : d.cabinetTypes;
  const typeIds = new Set(types.map((t) => t.id));
  const cabinets = (Array.isArray(raw.cabinets) ? raw.cabinets : d.cabinets)
    .filter((c) => c && typeIds.has(c.typeId) && Number.isFinite(c.x) && Number.isFinite(c.y));
  const ids = new Set(cabinets.map((c) => c.id));
  const clean = <T extends { cells: unknown[] }>(runs: T[]): T[] =>
    runs.map((r) => ({ ...r, cells: (r.cells ?? []).filter((c): c is string => typeof c === 'string' && ids.has(c)) }));

  const p: Project = {
    ...d,
    ...raw,
    cabinetTypes: types,
    cabinets,
    power,
    dataRuns: clean(Array.isArray(raw.dataRuns) ? raw.dataRuns : d.dataRuns),
    powerRuns: clean(Array.isArray(raw.powerRuns) ? raw.powerRuns : d.powerRuns),
    customControllers: raw.customControllers ?? [],
    customCards: raw.customCards ?? [],
    version: 3,
  };
  return p;
}
