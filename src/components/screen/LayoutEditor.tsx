import { useEffect, useMemo, useRef, useState } from 'react';
import { buildLayout, overlaps } from '../../core/layout';
import { boxOf, snapDelta, type Box } from '../../core/layoutEdit';
import { useProject } from '../../store/ProjectContext';
import { useTheme } from '../../store/theme';
import { computeGeometry } from '../diagram/geometry';
import { diagramSize } from '../diagram/diagramSize';
import { ZoomPan, type CellInteraction, type Point } from '../diagram/ZoomPan';
import { LayoutBar } from './LayoutBar';
import { ScreenDiagram } from './ScreenDiagram';

/**
 * 화면 배치 편집 (화면 배치 탭)
 * - 클릭: 선택 / Shift+클릭: 여러 개 선택 / 빈 곳 클릭: 선택 해제
 * - 끌기: 선택한 캐비닛 이동 (다른 캐비닛 가장자리에 자석처럼 붙음)
 * - 방향키: 10mm 이동, Shift+방향키: 100mm / Delete: 삭제 / Ctrl+A: 전체 선택 / Esc: 선택 해제
 */
export function LayoutEditor() {
  const { project: p, analysis: a, updateCabinets } = useProject();
  const { theme } = useTheme();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // 지워진 캐비닛은 선택에서 제외
  const sel = useMemo(() => new Set([...selected].filter((id) => p.cabinets.some((c) => c.id === id))), [selected, p.cabinets]);
  const overlapping = useMemo(() => new Set(overlaps(buildLayout(p)).flat().map((x) => x.id)), [p]);

  const latest = useRef({ p, sel });
  latest.current = { p, sel };
  const drag = useRef<{ start: Point; orig: Map<string, { x: number; y: number }>; key: string; k: number; single: string | null; moved: boolean } | null>(null);
  const strokes = useRef(0);

  /** 선택한 캐비닛 이동 (mm). 자석 적용 여부 선택 */
  const moveSelected = (orig: Map<string, { x: number; y: number }>, dx: number, dy: number, key: string, snap: boolean) => {
    const { p: cur } = latest.current;
    const moving: Box[] = [];
    const others: Box[] = [];
    for (const c of cur.cabinets) {
      const o = orig.get(c.id);
      const b = boxOf(o ? { ...c, x: o.x, y: o.y } : c, cur.cabinetTypes);
      if (!b) continue;
      (o ? moving : others).push(b);
    }
    const mainW = cur.cabinetTypes[0]?.widthMm ?? 500;
    const d = snap ? snapDelta(moving, others, dx, dy, Math.max(20, mainW * 0.06)) : { dx, dy };
    updateCabinets((cabs) => cabs.map((c) => {
      const o = orig.get(c.id);
      return o ? { ...c, x: Math.round(o.x + d.dx), y: Math.round(o.y + d.dy) } : c;
    }), key);
  };

  const interaction: CellInteraction = {
    onDown: (cell, pt, e) => {
      if (cell === null) {
        if (!e.shiftKey) setSelected(new Set());
        return false;
      }
      if (e.shiftKey) {
        const next = new Set(latest.current.sel);
        if (next.has(cell)) next.delete(cell); else next.add(cell);
        setSelected(next);
        return true;
      }
      const group = latest.current.sel.has(cell) ? latest.current.sel : new Set([cell]);
      if (!latest.current.sel.has(cell)) setSelected(group);
      const orig = new Map<string, { x: number; y: number }>();
      latest.current.p.cabinets.forEach((c) => group.has(c.id) && orig.set(c.id, { x: c.x, y: c.y }));
      strokes.current += 1;
      // 여러 개 선택 중 하나를 눌렀다가 움직이지 않고 떼면 그 하나만 선택
      const single = latest.current.sel.has(cell) && latest.current.sel.size > 1 ? cell : null;
      drag.current = { start: pt, orig, key: `layout-drag-${strokes.current}`, k: computeGeometry(latest.current.p).k, single, moved: false };
      return true;
    },
    onMove: () => undefined,
    onDrag: (pt) => {
      const d = drag.current;
      if (!d || d.k <= 0) return;
      const dx = (pt.x - d.start.x) / d.k;
      const dy = (pt.y - d.start.y) / d.k;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      moveSelected(d.orig, dx, dy, d.key, true);
    },
    onUp: () => {
      const d = drag.current;
      if (d && !d.moved && d.single) setSelected(new Set([d.single]));
      drag.current = null;
    },
  };

  // 키보드: 방향키 이동, Delete 삭제, Ctrl+A 전체 선택, Esc 해제
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea') || document.querySelector('.modal-backdrop')) return;
      const { p: cur, sel: s } = latest.current;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(new Set(cur.cabinets.map((c) => c.id)));
        return;
      }
      if (e.key === 'Escape') { setSelected(new Set()); return; }
      if (!s.size) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        updateCabinets((cabs) => cabs.filter((c) => !s.has(c.id)));
        setSelected(new Set());
        return;
      }
      const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const d = dir[e.key];
      if (!d) return;
      e.preventDefault();
      const step = e.shiftKey ? 100 : 10;
      const orig = new Map<string, { x: number; y: number }>();
      cur.cabinets.forEach((c) => s.has(c.id) && orig.set(c.id, { x: c.x, y: c.y }));
      moveSelected(orig, d[0] * step, d[1] * step, `layout-nudge`, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const size = diagramSize('screen', p, a);
  return (
    <div className="stage-edit">
      <LayoutBar selected={sel} setSelected={setSelected} overlapCount={overlapping.size} />
      <div className="stage-canvas">
        <ZoomPan width={size.width} height={size.height} fitKey={`screen-${p.id}-${p.cabinets.length}-${p.cabinetTypes.length}`}
          interaction={interaction} className="layout-edit">
          <ScreenDiagram project={p} analysis={a} theme={theme} selected={sel} overlapping={overlapping} />
        </ZoomPan>
      </div>
    </div>
  );
}
