/**
 * 일정 서버 연동 (가이드삼정 일정 캘린더 → LED 일정)
 * - 키는 관리자에게 받은 링크(#calkey=이름~키)를 한 번 열면 저장됨
 * - LED 프레임 계산기와 같은 주소(planalpha-hyeok.github.io)라 저장 위치를 같이 씀
 *   → 계산기에서 연동했으면 여기서도 바로 사용 가능
 */
import type { ScheduleEvent } from '../core/scheduleParse';

const API = 'https://15.165.158.147.nip.io/gauth/app/led_events';
const LS_KEY = 'ledFrameCalc.calKey';

export interface CalKey {
  name: string;
  key: string;
}

export function getCalKey(): CalKey | null {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null') as CalKey | null;
    return v && typeof v.name === 'string' && typeof v.key === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function setCalKey(v: CalKey | null): void {
  try {
    if (v) localStorage.setItem(LS_KEY, JSON.stringify(v));
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* 저장 불가 → 무시 */
  }
}

/** 주소의 #calkey=이름~키 를 읽어 저장하고 주소에서 지움. 저장했으면 이름을 돌려줌 */
export function readCalKeyFromHash(): string | null {
  const m = location.hash.match(/^#calkey=([^~]+)~([0-9a-f]{32})$/);
  if (!m) return null;
  let name: string;
  try {
    name = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  setCalKey({ name, key: m[2] });
  history.replaceState(null, '', location.pathname + location.search);
  return name;
}

const ERROR_TEXT: Record<string, string> = {
  bad_key: '연동 키가 맞지 않습니다. 관리자에게 연동 링크를 다시 받아 열어 주세요.',
  not_linked: '구글 캘린더 연동이 안 되어 있습니다. 관리자에게 캘린더 연동 링크를 받아 먼저 연동해 주세요.',
  no_calendar: "'가이드삼정 일정' 캘린더를 찾지 못했습니다. 관리자에게 문의해 주세요.",
  disabled: '서버에서 이 기능이 꺼져 있습니다. 관리자에게 문의해 주세요.',
};

/** 지난 30일 ~ 앞으로 90일 LED 일정. 실패하면 사용자에게 보여줄 문장으로 오류를 던짐 */
export async function fetchLedEvents(k: CalKey): Promise<ScheduleEvent[]> {
  let res: Response;
  try {
    res = await fetch(`${API}?name=${encodeURIComponent(k.name)}`, { headers: { 'X-App-Key': k.key }, cache: 'no-store' });
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하거나, 서버가 아직 준비되지 않았을 수 있습니다.');
  }
  const data = (await res.json().catch(() => ({}))) as { events?: ScheduleEvent[]; error?: string };
  if (!res.ok) throw new Error((data.error && ERROR_TEXT[data.error]) || `서버 오류(${res.status})입니다. 잠시 후 다시 시도해 주세요.`);
  return Array.isArray(data.events) ? data.events : [];
}

let cache: { key: CalKey; events: ScheduleEvent[]; time: number } | null = null;
let inflight: { key: CalKey; promise: Promise<ScheduleEvent[]> } | null = null;
const matches = (a: CalKey | null, b: CalKey) => a?.name === b.name && a?.key === b.key;
export async function syncSchedule(k: CalKey, force = false): Promise<ScheduleEvent[]> {
  if (!force && cache && matches(cache.key,k) && Date.now()-cache.time < 5*60000) return cache.events;
  if (inflight && matches(inflight.key,k)) return inflight.promise;
  const promise = fetchLedEvents(k).then(events => {
    if (matches(getCalKey(),k)) cache = {key:k, events,time:Date.now()};
    return events;
  });
  inflight = {key:k,promise};
  try { return await promise; } finally { if (inflight?.promise === promise) inflight = null; }
}
export function startScheduleSync() {
  const refresh = () => {
    if (document.visibilityState === 'hidden') return;
    const k = getCalKey(); if (k) void syncSchedule(k).catch(() => {});
  };
  window.addEventListener('online',refresh);
  document.addEventListener('visibilitychange',refresh);
  const id = setInterval(refresh,5*60000);
  refresh();
  return () => { window.removeEventListener('online',refresh); document.removeEventListener('visibilitychange',refresh); clearInterval(id); };
}
