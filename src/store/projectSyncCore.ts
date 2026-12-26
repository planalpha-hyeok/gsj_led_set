import type { Project } from '../types';
export type RecordItem = { state: Project; savedAt: number };
export type Snapshot = Record<string, RecordItem>;
export const canonical = (v: unknown): string => {
  if (v === undefined) return '';
  if (!v || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
};
const same = (a?: RecordItem, b?: RecordItem) => !a || !b ? a === b : canonical(a.state) === canonical(b.state);
export function mergeSnapshots(base: Snapshot, local: Snapshot, remote: Snapshot, activeId = ''): Snapshot {
  const out: Snapshot = Object.create(null);
  const conflicts: [string, RecordItem][] = [];
  const get = (p: Snapshot, k: string) => Object.prototype.hasOwnProperty.call(p, k) ? p[k] : undefined;
  for (const id of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])) {
    const a = get(base, id), l = get(local, id), r = get(remote, id);
    if (same(l,r)) { if (l) out[id] = l; }
    else if (id === activeId && l) { out[id] = l; if (r && !same(a,r)) conflicts.push([id,r]); }
    else if (same(a,l)) { if (r) out[id] = r; }
    else if (same(a,r)) { if (l) out[id] = l; }
    else if (!l || !r) { out[id] = (l || r)!; }
    else { out[id] = l; conflicts.push([id,r]); }
  }
  for (const [id, r] of conflicts) {
    const baseId = id.slice(0, 180) + '-sync-conflict';
    let copyId = baseId, i = 2;
    const copy = (key: string): RecordItem => ({ ...r, state: { ...r.state, id: key, name: r.state.name + ' (동기화 충돌)' } });
    while (out[copyId] && !same(out[copyId],copy(copyId))) copyId = baseId + '-' + i++;
    if (!out[copyId]) out[copyId] = copy(copyId);
  }
  return out;
}
export function validSnapshot(value: unknown): value is Snapshot {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.entries(value).every(([id, v]) => v && typeof v.state === 'object' && v.state?.id === id &&
      Array.isArray(v.state.cabinets) && Array.isArray(v.state.cabinetTypes) && Number.isFinite(v.savedAt));
}
