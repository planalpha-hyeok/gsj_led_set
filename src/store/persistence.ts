import type { Project } from '../types';
import { defaultProject } from './defaults';
import { migrateCabinetSpec, migrateToV3 } from './migrate';

/**
 * 브라우저 내부 저장 (localStorage)
 * 브라우저 데이터를 지우면 사라지므로, 중요한 프로젝트는 JSON 파일로 내보내서 보관
 */
const BASE_PROJECTS = 'gsj-led:projects';
const BASE_CURRENT = 'gsj-led:current';
export const OWNER_KEY = 'gsj-led:owner';
export const readOwner = () => { try { return localStorage.getItem(OWNER_KEY) || ''; } catch { return ''; } };
export const projectOwner = readOwner();
export const scopeKey = (k: string, owner = projectOwner) => owner ? k + ':owner:' + encodeURIComponent(owner) : k;
const KEY_PROJECTS = scopeKey(BASE_PROJECTS);
const KEY_CURRENT = scopeKey(BASE_CURRENT);
export const SYNC_CHANGE = 'gsj-led:project-change';
export function selectOwner(owner: string, migrateLegacy: boolean) {
  if (projectOwner === owner) return;
  if (!projectOwner && migrateLegacy) {
    const old = readAll(true), key = scopeKey(BASE_PROJECTS, owner);
    const target = JSON.parse(localStorage.getItem(key) || '{}') as Record<string, Project>;
    for (const [id, p] of Object.entries(old)) {
      if (!target[id]) target[id] = p;
      else if (JSON.stringify(target[id]) !== JSON.stringify(p)) {
        let n = id + '-local'; let i = 2;
        while (target[n]) n = id + '-local-' + i++;
        target[n] = {...p, id:n, name: p.name + ' (기기 복사본)'};
      }
    }
    localStorage.setItem(key, JSON.stringify(target));
    const current = localStorage.getItem(BASE_CURRENT);
    if (current && !localStorage.getItem(scopeKey(BASE_CURRENT,owner))) localStorage.setItem(scopeKey(BASE_CURRENT,owner),current);
  }
  localStorage.setItem(OWNER_KEY,owner);
}
export function rememberProject(id: string) { try { localStorage.setItem(KEY_CURRENT, id); } catch { /* 작업표 데이터는 유지 */ } }

export function readAll(strict = false): Record<string, Project> {
  try {
    const raw = localStorage.getItem(KEY_PROJECTS);
    const p = raw ? JSON.parse(raw) : {};
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw Error('invalid projects');
    return Object.assign(Object.create(null),p);
  } catch (e) {
    if (strict) throw e;
    return Object.create(null);
  }
}

export function writeAll(all: Record<string, Project>): void {
  localStorage.setItem(KEY_PROJECTS, JSON.stringify(all));
  window.dispatchEvent(new Event(SYNC_CHANGE));
}

export function listProjects(): Project[] {
  return Object.values(readAll()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveProject(p: Project): boolean {
  try {
    const all = readAll(true);
    all[p.id] = p;
    writeAll(all);
    localStorage.setItem(KEY_CURRENT, p.id);
    return true;
  } catch {
    return false;
  }
}

export function deleteProject(id: string): void {
  try { const all = readAll(true); delete all[id]; writeAll(all); } catch { window.alert('저장본 삭제 실패: 기존 작업표 유지'); }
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
