/**
 * 일정(구글 캘린더 LED 일정) 본문 읽기
 * - LED 프레임 계산기와 같은 규칙으로 읽음
 * - 읽지 못한 값은 넣지 않음 (undefined)
 */

export interface ScheduleEvent {
  id?: string;
  title?: string;
  start?: string;
  end?: string;
  location?: string;
  description?: string;
}

/** 같은 제목(여러 날 설치)을 하나로 묶은 일정 */
export interface ScheduleGroup {
  title: string;
  /** 제목에서 앞의 [지역]을 뺀 현장 이름 */
  site: string;
  from: string;
  to: string;
  desc: string;
}

export interface ParsedScreen {
  W: number;
  H: number;
  curved: boolean;
}

export interface ParsedSchedule {
  /** 개소별 LED 크기 (mm). 여러 개소는 '/'로 구분 */
  screens: ParsedScreen[];
  /** 픽셀 피치 숫자 (예: 1.86) */
  pitch?: number;
  /** 캐비닛 크기와 가로·세로 개수 */
  cab?: { w: number; h: number; nx: number; ny: number };
  /** 프로세서 줄 원문 (예: 'Colorlight X16E') */
  processor?: string;
}

const num = (s: string) => Number(s.replace(/,/g, ''));

/** '키 : 값' 한 줄의 값 */
function lineValue(text: string, key: string): string {
  const m = text.match(new RegExp(`${key}[^:\\n]*:\\s*([^\\n]*)`));
  return m ? m[1].trim() : '';
}

export function parseSchedule(desc: string | undefined): ParsedSchedule {
  const t = String(desc ?? '');
  const out: ParsedSchedule = { screens: [] };

  // LED사이즈: 'LED해상도' 또는 'LED피치' 줄 전까지 (다음 줄로 이어지는 경우 포함)
  const sm = t.match(/LED\s*사이즈\s*:([\s\S]*?)(?:\n\s*LED\s*해상도|\n\s*LED\s*피치|$)/);
  if (sm) {
    for (const part of sm[1].split('/')) {
      const m = part.match(/(\d[\d,]*)\s*(?:mm)?\s*[x×X*]\s*(\d[\d,]*)/);
      if (m) out.screens.push({ W: num(m[1]), H: num(m[2]), curved: /커브드|곡면|플렉시블|flexible/i.test(part) });
    }
  }

  const p = lineValue(t, 'LED\\s*피치').match(/(\d+(?:\.\d+)?)/);
  if (p) out.pitch = Number(p[1]);

  const cab = t.match(/(\d{3,4})\s*[x×X*]\s*(\d{3,4})\s*(?:mm)?\s*\)?\s*:?\s*가로\s*(\d+)\s*개?\s*[×xX*]\s*세로\s*(\d+)/);
  if (cab) out.cab = { w: +cab[1], h: +cab[2], nx: +cab[3], ny: +cab[4] };

  const proc = lineValue(t, '프로세서');
  if (proc && !/확인/.test(proc)) out.processor = proc;

  return out;
}

/** 제목 앞의 [지역] 표기를 뺀 현장 이름 */
export function siteName(title: string): string {
  const s = title.replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  return s || title.trim() || '(제목 없음)';
}

/** 같은 제목의 일정을 묶음 (최근 시작일 순). 본문은 가장 긴 것을 사용 */
export function groupEvents(events: ScheduleEvent[]): ScheduleGroup[] {
  const g = new Map<string, ScheduleGroup>();
  for (const e of events) {
    const title = e.title?.trim() || '(제목 없음)';
    const d = (e.start ?? '').slice(0, 10);
    const desc = e.description ?? '';
    let x = g.get(title);
    if (!x) {
      x = { title, site: siteName(title), from: d, to: d, desc };
      g.set(title, x);
    }
    if (d && (!x.from || d < x.from)) x.from = d;
    if (d && d > x.to) x.to = d;
    if (desc.length > x.desc.length) x.desc = desc;
  }
  return [...g.values()].sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : 0));
}
