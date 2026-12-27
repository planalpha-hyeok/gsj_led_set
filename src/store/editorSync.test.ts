import { describe, expect, it } from 'vitest';
import { defaultProject } from './defaults';
import { editorSavePlan, shouldRefreshEditor } from './editorSync';
const p = (mm: number) => {
  const base = defaultProject();
  return { ...base, id:'A', cabinetTypes:[{...base.cabinetTypes[0],widthMm:mm}] };
};
const measured = (base: ReturnType<typeof p>, mm: number) => ({...base,cabinetTypes:[{...base.cabinetTypes[0],widthMm:mm}]});
describe('live editor versus saved sync baseline', () => {
  it('idle editor never republishes stale measurement; refresh accepts newer saved value', () => {
    const old = p(3000), updated = measured(old,3025), baseline = {draft:old,saved:old};
    expect(editorSavePlan(baseline,old,updated)).toBe('skip');
    expect(shouldRefreshEditor(baseline,old,updated)).toBe(true);
    const refreshed = {draft:updated,saved:updated};
    expect(editorSavePlan(refreshed,updated,updated)).toBe('skip');
  });
  it('a genuine local edit remains live and saves as separate copy if remote changed since open', () => {
    const old = p(3000), phone = measured(old,3025), pc = measured(old,3030), baseline = {draft:old,saved:old};
    expect(shouldRefreshEditor(baseline,pc,phone)).toBe(false);
    expect(editorSavePlan(baseline,pc,phone)).toBe('copy');
    expect(editorSavePlan(baseline,pc,old)).toBe('save');
  });
  it('an untouched editor does not resurrect remote deletion; later edit saves copy', () => {
    const old = p(3000), baseline = {draft:old,saved:old};
    expect(editorSavePlan(baseline,old,undefined)).toBe('skip');
    expect(editorSavePlan(baseline,measured(old,3030),undefined)).toBe('copy');
  });
  it('new project saves, and conflicting imported project id makes a copy', () => {
    const local=p(3000), remote=measured(local,3025);
    expect(editorSavePlan({draft:local},local,undefined)).toBe('save');
    expect(editorSavePlan({draft:local},local,remote)).toBe('copy');
  });
});
