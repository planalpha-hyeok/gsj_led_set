import { describe, it, expect } from 'vitest';
import { defaultProject } from './defaults';
import { mergeSnapshots, validSnapshot, canonical } from './projectSyncCore';
const record = (id: string, name: string) => ({state:{...defaultProject(), id, name}, savedAt:1});
describe('private project sync', () => {
  it('first sync retains distinct local and remote ids', () => {
    const l = {a: record('a','local')}, r = {b:record('b','remote')};
    expect(Object.keys(mergeSnapshots({},l,r))).toEqual(['a','b']);
  });
  it('same project changed simultaneously retains both plans', () => {
    const base = {a:record('a','base')};
    const l = {a:{...base.a,state:{...base.a.state,name:'실측 A'}}};
    const r = {a:{...base.a,state:{...base.a.state,name:'실측 B'}}};
    const got = mergeSnapshots(base,l,r);
    expect(got.a.state.name).toBe('실측 A');
    expect(got['a-sync-conflict'].state.name).toBe('실측 B (동기화 충돌)');
    expect(validSnapshot(got)).toBe(true);
    expect(canonical(mergeSnapshots(got,got,got))).toBe(canonical(got));
  });
  it('untouched local saved project accepts remote edit without a conflict copy', () => {
    const base = {a:record('a','base')};
    const r = {a:{...base.a,state:{...base.a.state,name:'remote'}}};
    const got = mergeSnapshots(base,base,r);
    expect(got.a.state.name).toBe('remote');
    expect(Object.keys(got)).toEqual(['a']);
    expect(mergeSnapshots({}, {}, got).a.state.name).toBe('remote');
  });
  it('delete vs edit keeps edit and one-sided deletion applies', () => {
    const base = {a:record('a','base')};
    const r = {a:{...base.a,state:{...base.a.state,name:'edited'}}};
    expect(mergeSnapshots(base,{},r).a.state.name).toBe('edited');
    expect(mergeSnapshots(base,{},base)).toEqual({});
  });
  it('rejects malformed remote data and mismatched record identity', () => {
    expect(validSnapshot({bad:record('other','bad')})).toBe(false);
    expect(validSnapshot({bad:{state:{},savedAt:0}})).toBe(false);
  });
});
