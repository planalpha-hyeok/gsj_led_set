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
  it('one-sided phone measurement remains the original on an idle open PC and fresh third reader', async () => {
    const original = {...defaultProject(),id:'A'};
    const old = {...original,cabinetTypes:[{...original.cabinetTypes[0],widthMm:3000}]};
    const phone = {...old,updatedAt:old.updatedAt+1,cabinetTypes:[{...old.cabinetTypes[0],widthMm:3025}]};
    const item = (p: typeof old) => ({state:p,savedAt:p.updatedAt});
    let server = {revision:2,projects:{A:item(phone)}};
    let puts=0;
    const mk = (local: Record<string,typeof old>, base: Record<string,ReturnType<typeof item>>) => ({
      'gsj-led:owner':'A',
      'gsj-led:projects:owner:A':JSON.stringify(local),
      'gsj-led:current:owner:A':'A',
      'gsj-led:sync-base:owner:A':JSON.stringify(base),
      'gsj-led:sync-enabled:owner:A':'1',
      'ledFrameCalc.calKey':JSON.stringify({name:'A',key:'a'.repeat(32)}),
    }) as Record<string,string>;
    const sync = async (data: Record<string,string>) => {
      vi.stubGlobal('localStorage',{getItem:(k:string)=>data[k]??null,setItem:(k:string,v:string)=>{data[k]=v;},removeItem:(k:string)=>{delete data[k];}});
      vi.stubGlobal('window',new EventTarget());
      vi.stubGlobal('fetch',vi.fn(async (_url:string,opts:RequestInit) => {
        if(opts.method==='PUT'){
          puts++; const body=JSON.parse(opts.body as string);
          expect(body.revision).toBe(server.revision);
          server={revision:server.revision+1,projects:body.projects};
          return new Response(JSON.stringify({revision:server.revision}));
        }
        return new Response(JSON.stringify(server));
      }));
      vi.resetModules();
      await (await import('./projectSync')).syncProjects();
      vi.unstubAllGlobals();
      return JSON.parse(data['gsj-led:projects:owner:A']);
    };
    const pc = await sync(mk({A:old},{A:item(old)}));
    expect(pc.A.cabinetTypes[0].widthMm).toBe(3025);
    expect(Object.keys(pc)).toEqual(['A']);
    const fresh = await sync(mk({},{}));
    expect(fresh.A.cabinetTypes[0].widthMm).toBe(3025);
    expect(Object.keys(fresh)).toEqual(['A']);
    expect(puts).toBe(0);
    const concurrent={...old,updatedAt:old.updatedAt+2,cabinetTypes:[{...old.cabinetTypes[0],widthMm:3030}]};
    const edited=await sync(mk({A:concurrent},{A:item(old)}));
    expect(puts).toBe(1);
    expect(Object.values(edited).map((p:any)=>p.cabinetTypes[0].widthMm).sort()).toEqual([3025,3030]);
    expect(Object.values(server.projects).map(p=>p.state.cabinetTypes[0].widthMm).sort()).toEqual([3025,3030]);
  });

});
