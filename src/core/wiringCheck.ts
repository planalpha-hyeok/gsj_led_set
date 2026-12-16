import type { Cell, Issue } from '../types';
import { touching, type ScreenLayout } from './layout';

/** 배선에 들어 있는 캐비닛 중 화면에 실제로 있는 것만 */
export function existing(l: ScreenLayout, cells: Cell[]): Cell[] {
  return cells.filter((c) => l.byId.has(c));
}

/**
 * 수동 배선 공통 검사 (데이터·전원)
 * - 중복 연결, 미연결 캐비닛, 붙어 있지 않은 캐비닛끼리 연결
 */
export function checkGroups(l: ScreenLayout, groups: { name: string; cells: Cell[] }[], kind: string): { unassigned: number; issues: Issue[] } {
  const issues: Issue[] = [];
  const seen = new Map<string, string>();
  const name = (c: Cell) => l.byId.get(c)?.label ?? '?';

  for (const g of groups) {
    for (let i = 0; i < g.cells.length; i++) {
      const c = g.cells[i];
      const prev = seen.get(c);
      if (prev) {
        issues.push({ severity: 'error', message: `${kind}: 캐비닛 ${name(c)}이 ${prev}와 ${g.name}에 중복 연결됨` });
      }
      seen.set(c, g.name);
      if (i > 0) {
        const a = l.byId.get(g.cells[i - 1]);
        const b = l.byId.get(c);
        if (a && b && !touching(a, b)) {
          issues.push({ severity: 'warning', message: `${kind} ${g.name}: ${a.label} → ${b.label} 캐비닛이 붙어 있지 않음 (케이블 길이 확인)` });
        }
      }
    }
  }

  const unassigned = l.items.filter((it) => !seen.has(it.id)).length;
  if (unassigned > 0) {
    issues.push({ severity: 'warning', message: `${kind}: 연결되지 않은 캐비닛 ${unassigned}개` });
  }
  return { unassigned, issues };
}
