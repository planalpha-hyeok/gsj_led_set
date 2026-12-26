import { describe, expect, it } from 'vitest';
import { groupEvents, parseSchedule, siteName } from './scheduleParse';
import { matchController, planFromSchedule } from './scheduleProject';

const ONE = `LED사이즈 : 4480x2400
LED해상도 : 2912x1560
LED피치 : P1.86
케비넷사이즈 및 수량 : 상단 4단 (640x480mm): 가로 7개 × 세로 5개 = 35EA
모듈사이즈 및 수량 : 320mm x 160mm 210ea
프로세서 : Colorlight X4m`;

const MULTI = `LED사이즈 : 10,880mm x 2,080mm (22.6sqm) 커브드 / 7,040mm x 3,200mm
LED해상도 : 확인 후 기재
LED피치 : 1.53
케비넷사이즈 및 수량 : 확인 후 기재
프로세서 : Colorlight X16E`;

describe('일정 본문 읽기', () => {
  it('한 개소: 크기·피치·캐비닛·프로세서', () => {
    const p = parseSchedule(ONE);
    expect(p.screens).toEqual([{ W: 4480, H: 2400, curved: false }]);
    expect(p.pitch).toBe(1.86);
    expect(p.cab).toEqual({ w: 640, h: 480, nx: 7, ny: 5 });
    expect(p.processor).toBe('Colorlight X4m');
  });

  it('여러 개소: / 로 나누고 쉼표·mm·커브드 처리', () => {
    const p = parseSchedule(MULTI);
    expect(p.screens).toEqual([
      { W: 10880, H: 2080, curved: true },
      { W: 7040, H: 3200, curved: false },
    ]);
    expect(p.pitch).toBe(1.53);
    expect(p.cab).toBeUndefined();
  });

  it('제목 [지역] 제거, 같은 제목도 개별 일정', () => {
    expect(siteName('[부산] 카카오AI센터 LED')).toBe('카카오AI센터 LED');
    const g = groupEvents([
      { id: 'a', title: '[서울] A현장', start: '2026-12-02', end: '2026-12-04', description: '짧음' },
      { id: 'b', title: '[서울] A현장', start: '2026-12-01', description: '더 긴 본문' },
      { title: '[대구] B현장', start: '2026-12-10', description: '' },
    ]);
    expect(g.length).toBe(3);
    expect(g[0].site).toBe('B현장');
    expect(g[1]).toMatchObject({ id: 'a', from: '2026-12-02', to: '2026-12-03', desc: '짧음' });
    expect(g[2]).toMatchObject({ id: 'b', desc: '더 긴 본문' });
  });
});

describe('일정 → 프로젝트', () => {
  it('프로세서 이름은 정확히 같을 때만 (X16E ≠ X16)', () => {
    expect(matchController('Colorlight X16E')).toBeUndefined();
    expect(matchController('Colorlight X16')?.id).toBe('cl-x16');
    expect(matchController('노바스타 VX400 Pro')?.id).toBe('ns-vx400pro');
    expect(matchController('VX400')?.id).toBe('ns-vx400');
  });

  it('한 개소: 캐비닛 7×5, P1.86 모듈 조합, X4m', () => {
    const [s] = planFromSchedule({ title: '[부산] 현장', site: '현장', from: '', to: '', desc: ONE });
    expect(s.project.cabinets.length).toBe(35);
    expect(s.project.cabinetTypes[0]).toMatchObject({ widthMm: 640, heightMm: 480, moduleId: 'm320-p186', widthPx: 344, heightPx: 258 });
    expect(s.project.controllerId).toBe('cl-x4m');
    expect(s.todo).toEqual([]);
  });

  it('여러 개소: 개소마다 프로젝트, 캐비닛은 추정 표시', () => {
    const plans = planFromSchedule({ title: '[서울] 현장', site: '현장', from: '', to: '', desc: MULTI });
    expect(plans.map((x) => x.name)).toEqual(['현장 (1개소)', '현장 (2개소)']);
    // 10880×2080: 640×480 안 나눠짐 → 640×640? 2080/640 아님 → 960? 아님 → 320×480? 아님 → 320×640? 아님 → 직접 배치
    expect(plans[0].project.cabinets.length).toBe(0);
    expect(plans[0].todo.some((t) => t.includes('직접 배치'))).toBe(true);
    expect(plans[0].todo.some((t) => t.includes('커브드'))).toBe(true);
    // 7040×3200: 640×640 → 11×5
    expect(plans[1].project.cabinets.length).toBe(55);
    expect(plans[1].project.cabinetTypes[0]).toMatchObject({ widthMm: 640, heightMm: 640, moduleId: 'm320-p153' });
    expect(plans[1].todo.some((t) => t.includes('추정'))).toBe(true);
    expect(plans[1].todo.some((t) => t.includes('X16E'))).toBe(true);
    // 프로젝트 id는 서로 다름
    expect(plans[0].project.id).not.toBe(plans[1].project.id);
  });

  it('본문이 비어도 프로젝트 1개 + 확인 항목', () => {
    const plans = planFromSchedule({ title: 'X', site: 'X', from: '', to: '', desc: '' });
    expect(plans.length).toBe(1);
    expect(plans[0].todo.length).toBeGreaterThan(0);
  });
});
