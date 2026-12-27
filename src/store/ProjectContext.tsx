import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { analyze, type Analysis } from '../core/analyze';
import type { CabinetInstance, CabinetSpec, DataRun, PowerRun, PowerSettings, Project } from '../types';
import { loadInitialProject, normalizeProject, readAll, rememberProject, saveProject, SYNC_CHANGE } from './persistence';
import { editorSavePlan, sameProject, shouldRefreshEditor, type EditorBaseline } from './editorSync';
import { newId } from './defaults';
import { pruneRuns } from './wiringOps';

/**
 * 프로젝트 상태 + 실행 취소/다시 실행
 * coalesceKey가 같은 연속 변경(예: 드래그 한 번, 이름 입력)은 1.5초 안이면 한 단계로 묶는다.
 */
const HISTORY_LIMIT = 100;
const COALESCE_MS = 1500;

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  lastKey: string | null;
  lastTime: number;
}

type Action =
  | { type: 'apply'; fn: (p: Project) => Project; key?: string }
  | { type: 'load'; project: Project }
  | { type: 'undo' }
  | { type: 'redo' };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'apply': {
      const next = a.fn(s.project);
      if (next === s.project) return s;
      const now = Date.now();
      const merge = a.key !== undefined && a.key === s.lastKey && now - s.lastTime < COALESCE_MS;
      return {
        project: { ...next, updatedAt: now },
        past: merge ? s.past : [...s.past, s.project].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: a.key ?? null,
        lastTime: now,
      };
    }
    case 'load':
      return { project: a.project, past: [], future: [], lastKey: null, lastTime: 0 };
    case 'undo': {
      if (!s.past.length) return s;
      return { project: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.project, ...s.future], lastKey: null, lastTime: 0 };
    }
    case 'redo': {
      if (!s.future.length) return s;
      return { project: s.future[0], past: [...s.past, s.project], future: s.future.slice(1), lastKey: null, lastTime: 0 };
    }
  }
}

interface ProjectStore {
  project: Project;
  analysis: Analysis;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  setProject: (p: Project) => void;
  flushProject: () => boolean;
  update: (patch: Partial<Project>, key?: string) => void;
  /** 캐비닛 종류 수정 (id는 유지) */
  updateCabinetType: (id: string, patch: Partial<CabinetSpec>) => void;
  addCabinetType: (t: CabinetSpec) => void;
  /** 종류 삭제: 그 종류로 놓인 캐비닛도 삭제 */
  removeCabinetType: (id: string) => void;
  /** 배치 변경 (없어진 캐비닛은 배선에서도 제거). key가 같은 연속 변경은 실행 취소 한 단계 */
  updateCabinets: (fn: (cabs: CabinetInstance[]) => CabinetInstance[], key?: string) => void;
  updatePower: (patch: Partial<PowerSettings>) => void;
  updateDataRuns: (fn: (runs: DataRun[]) => DataRun[], key?: string) => void;
  updatePowerRuns: (fn: (runs: PowerRun[]) => PowerRun[], key?: string) => void;
}

const Ctx = createContext<ProjectStore | null>(null);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    project: loadInitialProject(), past: [], future: [], lastKey: null, lastTime: 0,
  }));
  const { project } = state;


  const current = useRef(project);
  current.current = project;
  const [initialBaseline] = useState<EditorBaseline>(() => ({ draft: project, saved: readAll()[project.id] }));
  const baseline = useRef(initialBaseline);
  const writing = useRef(false);
  const notifiedDeleted = useRef<string | null>(null);

  const flushProject = useCallback(() => {
    try {
      const draft = current.current, all = readAll(true);
      const saved = all[draft.id], action = editorSavePlan(baseline.current, draft, saved);
      if (action === 'skip') {
        if (saved && sameProject(draft, saved)) baseline.current = { draft, saved };
        return true;
      }
      let next = draft;
      if (action === 'copy') {
        let id = newId(); while (all[id]) id = newId();
        next = { ...draft, id, name: draft.name + ' (편집 충돌)', updatedAt: Date.now() };
      }
      writing.current = true;
      try {
        if (!saveProject(next)) { window.alert('저장 실패: 현재 입력값은 유지됩니다. 파일 저장으로 보관하세요.'); return false; }
      } finally { writing.current = false; }
      baseline.current = { draft: next, saved: next };
      current.current = next;
      if (action === 'copy') {
        dispatch({ type: 'load', project: next });
        window.alert('다른 기기의 저장본을 보호하기 위해 현재 편집값을 별도 프로젝트로 저장했습니다.');
      }
      return true;
    } catch {
      window.alert('저장본을 읽지 못했습니다. 현재 입력값은 유지됩니다.');
      return false;
    }
  }, []);

  // 실제 변경만 저장. 동기화 중 저장본이 갱신되어도 미수정 편집기를 다시 기록하지 않는다.
  useEffect(() => {
    const t = setTimeout(flushProject, 500);
    const flush = () => { flushProject(); };
    window.addEventListener('pagehide', flush);
    return () => { clearTimeout(t); window.removeEventListener('pagehide', flush); };
  }, [project, flushProject]);

  useEffect(() => {
    const refresh = () => {
      if (writing.current) return;
      const draft = current.current, saved = readAll()[draft.id];
      if (!saved && baseline.current.saved && sameProject(baseline.current.draft, draft) && notifiedDeleted.current !== draft.id) {
        notifiedDeleted.current = draft.id;
        window.alert('이 프로젝트가 다른 기기에서 삭제되었습니다. 현재 화면을 유지하되 다시 편집하면 복사본으로 저장합니다.');
      }
      if (!shouldRefreshEditor(baseline.current, draft, saved)) return;
      notifiedDeleted.current = null;
      const next = normalizeProject(saved);
      baseline.current = { draft: next, saved };
      current.current = next;
      dispatch({ type: 'load', project: next });
    };
    window.addEventListener(SYNC_CHANGE, refresh);
    const storage = () => refresh();
    window.addEventListener('storage', storage);
    return () => { window.removeEventListener(SYNC_CHANGE, refresh); window.removeEventListener('storage', storage); };
  }, []);
  
  const setProject = useCallback((p: Project) => {
    const before = readAll()[p.id];
    const alreadyOpen = p.id === current.current.id && before && sameProject(normalizeProject(before), p);
    if (!flushProject() || alreadyOpen) return;
    const saved = readAll()[p.id];
    const matches = saved && sameProject(normalizeProject(saved), p);
    // 가져온 파일과 같은 ID의 저장본이 있어도 내용이 다르면 복사본으로 보존한다.
    baseline.current = { draft: p, saved: matches ? saved : undefined };
    current.current = p;
    notifiedDeleted.current = null;
    rememberProject(p.id);
    dispatch({ type: 'load', project: p });
  }, [flushProject]);

  const apply = useCallback((fn: (p: Project) => Project, key?: string) => dispatch({ type: 'apply', fn, key }), []);

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (입력 칸에서는 브라우저 기본 동작 유지)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select')) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); dispatch({ type: 'undo' }); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const analysis = useMemo(() => analyze(project), [project]);

  const store = useMemo<ProjectStore>(() => ({
    project,
    analysis,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    setProject,
    flushProject,
    update: (patch, key) => apply((p) => ({ ...p, ...patch }), key),
    updateCabinetType: (id, patch) => apply((p) => ({
      ...p, cabinetTypes: p.cabinetTypes.map((t) => (t.id === id ? { ...t, ...patch, id } : t)),
    })),
    addCabinetType: (t) => apply((p) => ({ ...p, cabinetTypes: [...p.cabinetTypes, t] })),
    removeCabinetType: (id) => apply((p) => {
      if (p.cabinetTypes.length <= 1) return p;
      return withCabinets({ ...p, cabinetTypes: p.cabinetTypes.filter((t) => t.id !== id) }, p.cabinets.filter((c) => c.typeId !== id));
    }),
    updateCabinets: (fn, key) => apply((p) => {
      const cabs = fn(p.cabinets);
      return cabs === p.cabinets ? p : withCabinets(p, cabs);
    }, key),
    updatePower: (patch) => apply((p) => ({ ...p, power: { ...p.power, ...patch } })),
    updateDataRuns: (fn, key) => apply((p) => {
      const runs = fn(p.dataRuns);
      return runs === p.dataRuns ? p : { ...p, dataRuns: runs };
    }, key),
    updatePowerRuns: (fn, key) => apply((p) => {
      const runs = fn(p.powerRuns);
      return runs === p.powerRuns ? p : { ...p, powerRuns: runs };
    }, key),
  }), [project, analysis, state.past.length, state.future.length, apply, setProject, flushProject]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

/** 배치를 바꾸고, 없어진 캐비닛은 배선에서 제거 */
function withCabinets(p: Project, cabinets: CabinetInstance[]): Project {
  const valid = new Set(cabinets.map((c) => c.id));
  return { ...p, cabinets, dataRuns: pruneRuns(p.dataRuns, valid), powerRuns: pruneRuns(p.powerRuns, valid) };
}

export function useProject(): ProjectStore {
  const v = useContext(Ctx);
  if (!v) throw new Error('ProjectProvider 밖에서 useProject 사용');
  return v;
}
