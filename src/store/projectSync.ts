import { activeProjectId, projectOwner, readAll, scopeKey, selectOwner, SYNC_CHANGE, writeAll } from './persistence';
import { canonical, mergeSnapshots, validSnapshot, type Snapshot } from './projectSyncCore';
import { getCalKey } from './scheduleApi';

const API = 'https://15.165.158.147.nip.io/gauth/app/led_planner_projects';
const FLAG = scopeKey('gsj-led:sync-enabled'), BASE = scopeKey('gsj-led:sync-base');
export const STATUS_EVENT = 'gsj-led:sync-status';
let busy = false, pending = false, timer: ReturnType<typeof setTimeout> | undefined;
let status = '';
const report = (s: string) => { status = s; window.dispatchEvent(new Event(STATUS_EVENT)); };
export const syncStatus = () => status;
export function syncEnabled() {
  try {
    const k = getCalKey();
    return !!projectOwner && k?.name === projectOwner && localStorage.getItem(FLAG) === '1';
  } catch { return false; }
}
const snapshot = (): Snapshot => Object.fromEntries(Object.entries(readAll(true)).map(([id, p]) => [id, { state: p, savedAt: p.updatedAt }]));
async function request(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try { return await fetch(url, {...init, signal:controller.signal}); } finally { clearTimeout(timeout); }
}
export async function syncProjects() {
  if (!syncEnabled()) return;
  if (busy) { pending = true; return; }
  const key = getCalKey()!;
  const same = () => syncEnabled() && getCalKey()?.key === key.key && getCalKey()?.name === key.name;
  const url = API + '?name=' + encodeURIComponent(key.name);
  busy = true;
  report('동기화 중…');
  try {
    for (let i = 0; i < 3; i++) {
      const headers = {'X-App-Key':key.key};
      const response = await request(url,{headers,cache:'no-store'});
      if (!same()) return;
      if (!response.ok) throw Error(response.status === 503 || response.status === 404 ? '서버 동기화 준비 중 · 기기 저장 유지' : '동기화 실패 · 기기 저장 유지');
      const data = await response.json();
      if (!same()) return;
      if (!Number.isInteger(data.revision) || data.revision < 0 || !validSnapshot(data.projects)) throw Error('서버 데이터 오류 · 기기 저장 유지');
      const local = snapshot();
      const base: unknown = JSON.parse(localStorage.getItem(BASE) || '{}');
      if (!validSnapshot(local) || !validSnapshot(base)) throw Error('기기 데이터 오류 · 기기 저장 유지');
      const merged = mergeSnapshots(base,local,data.projects,activeProjectId());
      const body = JSON.stringify({revision:data.revision,projects:merged});
      if (new TextEncoder().encode(body).length > 1048576) throw Error('동기화 용량 초과 · 기기 저장 유지');
      if (canonical(merged) !== canonical(data.projects)) {
        const written = await request(url,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body,cache:'no-store'});
        if (!same()) return;
        if (written.status === 409) continue;
        if (!written.ok) throw Error('서버 저장 실패 · 기기 저장 유지');
        const reply = await written.json();
        if (!Number.isInteger(reply.revision) || reply.revision < data.revision) throw Error('서버 응답 오류 · 기존 저장 유지');
      }
      if (!same()) return;
      const latest = snapshot();
      if (!validSnapshot(latest)) throw Error('기기 데이터 오류 · 기기 저장 유지');
      const final = mergeSnapshots(local,latest,merged,activeProjectId());
      // 저장 중 바뀐 입력을 그대로 유지하며 원격 변경은 별도 복사본으로 보존.
      if (canonical(final) !== canonical(latest)) writeAll(Object.fromEntries(Object.entries(final).map(([id,r]) => [id,r.state])));
      localStorage.setItem(BASE,JSON.stringify(merged));
      if (canonical(final) !== canonical(merged)) pending = true;
      report('본인 프로젝트 동기화 완료');
      return;
    }
    report('다른 기기 변경 중 · 잠시 후 재시도');
    pending = true;
  } catch (e) { report(e instanceof Error && e.message.includes('·') ? e.message : '오프라인/동기화 실패 · 기기 저장 유지'); }
  finally { busy = false; if (pending) { pending = false; scheduleSync(); } }
}
export function scheduleSync() {
  if (!syncEnabled()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncProjects(), 1200);
}
export async function enableProjectSync() {
  const k = getCalKey();
  if (!k) { report('일정 연동 링크를 먼저 열어 주세요'); return; }
  if (syncEnabled()) { await syncProjects(); return; }
  if (!window.confirm(k.name + ' 님의 본인 프로젝트만 서버에 동기화합니다. 초기 기기 저장본이 본인 것인지 확인해 주세요. 진행할까요?')) return;
  try {
    // 실제 계정 확인이 끝난 후에만 로컬 직원별 저장 위치를 전환한다.
    const res = await request(API+'?name='+encodeURIComponent(k.name), {headers:{'X-App-Key':k.key},cache:'no-store'});
    if (!res.ok || getCalKey()?.key !== k.key || getCalKey()?.name !== k.name) throw Error('서버 동기화 미준비/연동 오류 · 기기 저장 유지');
    const data = await res.json();
    if (!validSnapshot(data.projects) || !Number.isInteger(data.revision)) throw Error('서버 응답 오류 · 기기 저장 유지');
    if (projectOwner !== k.name) {
      selectOwner(k.name,!projectOwner);
      localStorage.setItem(scopeKey('gsj-led:sync-enabled',k.name),'1');
      location.reload();
    } else { localStorage.setItem(FLAG,'1'); await syncProjects(); }
  } catch(e) { report(e instanceof Error ? e.message : '동기화 실패 · 기존 저장 유지'); }
}
export function disableProjectSync() {
  if (!window.confirm('자동 동기화를 끌까요? 기존 서버 및 기기 프로젝트는 삭제하지 않습니다.')) return;
  localStorage.removeItem(FLAG); report('자동 동기화 꺼짐 · 기기 저장');
}
export function startProjectSync() {
  const refresh = () => { if (document.visibilityState !== 'hidden') scheduleSync(); };
  window.addEventListener(SYNC_CHANGE,scheduleSync);
  window.addEventListener('online',refresh);
  document.addEventListener('visibilitychange',refresh);
  const id = setInterval(refresh,5*60000);
  refresh();
  return () => {
    window.removeEventListener(SYNC_CHANGE,scheduleSync);
    window.removeEventListener('online',refresh);
    document.removeEventListener('visibilitychange',refresh);
    clearInterval(id); if (timer) clearTimeout(timer);
  };
}
