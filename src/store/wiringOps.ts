import type { Cell } from '../types';

/** 수동 배선 편집 (데이터 포트·전원 회로 공용 순수 함수). 캐비닛은 id 문자열 */
interface Run {
  id: string;
  cells: Cell[];
}

/** 캐비닛이 어느 배선에 들어 있는지 찾기 */
export function findOwner<T extends Run>(runs: T[], cell: Cell): { run: T; pos: number } | null {
  for (const run of runs) {
    const pos = run.cells.indexOf(cell);
    if (pos >= 0) return { run, pos };
  }
  return null;
}

export function mapRun<T extends Run>(runs: T[], id: string, fn: (cells: Cell[]) => Cell[]): T[] {
  return runs.map((r) => (r.id === id ? { ...r, cells: fn(r.cells) } : r));
}

/** 끝에 캐비닛 추가 (다른 배선에 이미 있으면 그대로) */
export function appendCell<T extends Run>(runs: T[], id: string, cell: Cell): T[] {
  if (findOwner(runs, cell)) return runs;
  return mapRun(runs, id, (cells) => [...cells, cell]);
}

/** pos 위치까지만 남기고 뒤를 잘라냄 (pos 포함) */
export function truncateAfter<T extends Run>(runs: T[], id: string, pos: number): T[] {
  return mapRun(runs, id, (cells) => cells.slice(0, pos + 1));
}

export function removeLast<T extends Run>(runs: T[], id: string): T[] {
  return mapRun(runs, id, (cells) => cells.slice(0, -1));
}

/** 화면에서 없어진 캐비닛을 배선에서 제거 (바뀐 것이 없으면 같은 배열 반환) */
export function pruneRuns<T extends Run>(runs: T[], valid: Set<string>): T[] {
  let changed = false;
  const out = runs.map((r) => {
    const cells = r.cells.filter((c) => valid.has(c));
    if (cells.length !== r.cells.length) changed = true;
    return cells.length === r.cells.length ? r : { ...r, cells };
  });
  return changed ? out : runs;
}
