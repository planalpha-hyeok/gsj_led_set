import type { Project } from '../types';
import { canonical } from './projectSyncCore';

export type EditorBaseline = { draft: Project; saved?: Project };
export const sameProject = (a?: Project, b?: Project) => a === undefined || b === undefined ? a === b : canonical(a) === canonical(b);
/** 현재 편집기 보호와 저장본 동기화는 구분한다. 열어둔 것 자체는 수정이 아니다. */
export function editorSavePlan(baseline: EditorBaseline, draft: Project, saved?: Project): 'skip' | 'save' | 'copy' {
  if (baseline.saved && sameProject(baseline.draft, draft)) return 'skip';
  if (sameProject(saved, draft)) return 'skip';
  return sameProject(saved, baseline.saved) ? 'save' : 'copy';
}
export function shouldRefreshEditor(baseline: EditorBaseline, draft: Project, saved?: Project): saved is Project {
  return !!baseline.saved && !!saved && draft.id === saved.id && sameProject(baseline.draft, draft) && !sameProject(baseline.saved, saved);
}
