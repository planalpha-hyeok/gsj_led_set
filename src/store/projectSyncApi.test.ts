import { describe, expect, it, vi } from 'vitest';
import { defaultProject } from './defaults';
describe('project synchronization API flow', () => {
  it('authenticates the selected employee, preserves local projects on outage and uploads into own snapshot only', async () => {
    const p = {...defaultProject(),id:'local',name:'실측'};
    const data: Record<string,string> = {
      'gsj-led:owner':'A',
      'gsj-led:projects:owner:A':JSON.stringify({local:p}),
      'gsj-led:sync-enabled:owner:A':'1',
      'ledFrameCalc.calKey':JSON.stringify({name:'A',key:'a'.repeat(32)}),
    };
    vi.stubGlobal('localStorage',{getItem:(k:string)=>data[k]??null,setItem:(k:string,v:string)=>{data[k]=v;},removeItem:(k:string)=>{delete data[k];}});
    vi.stubGlobal('window',new EventTarget());
    vi.resetModules();
    const {syncProjects} = await import('./projectSync');
    let outage = true, puts = 0;
    vi.stubGlobal('fetch',vi.fn(async (url:string,options:RequestInit) => {
      expect(url).toContain('led_planner_projects?name=A');
      expect((options.headers as Record<string,string>)['X-App-Key']).toBe('a'.repeat(32));
      if (outage) return new Response('{}',{status:503});
      if (options.method === 'PUT') {
        puts++; const body = JSON.parse(options.body as string);
        expect(body.revision).toBe(0);
        expect(body.projects.local.state.name).toBe('실측');
        return new Response(JSON.stringify({revision:1}));
      }
      return new Response(JSON.stringify({revision:0,projects:{}}));
    }));
    await syncProjects();
    expect(JSON.parse(data['gsj-led:projects:owner:A']).local.name).toBe('실측');
    expect(puts).toBe(0);
    outage = false;
    await syncProjects();
    expect(puts).toBe(1);
    data['ledFrameCalc.calKey']=JSON.stringify({name:'B',key:'b'.repeat(32)});
    await syncProjects();
    expect(puts).toBe(1);
    vi.unstubAllGlobals();
  });
});
