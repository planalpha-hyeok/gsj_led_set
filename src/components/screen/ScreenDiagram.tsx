import type { Analysis } from '../../core/analyze';
import { cabinetTypeCounts } from '../../core/layout';
import type { Project } from '../../types';
import { DiagramBase } from '../diagram/DiagramBase';
import { cellRect, computeGeometry } from '../diagram/geometry';
import { MONO_STACK, portColor, themeColors, type DiagramTheme } from '../diagram/palette';

interface Props {
  project: Project;
  analysis: Analysis;
  theme: DiagramTheme;
  /** 편집 중 선택된 캐비닛 (화면 편집 시에만) */
  selected?: Set<string>;
  /** 겹친 캐비닛 표시 (화면 편집 시에만) */
  overlapping?: Set<string>;
}

/** 화면 배치도: 캐비닛 위치·크기·이름(행-열)·픽셀 시작 좌표. 종류가 여러 개면 종류별 색 */
export function ScreenDiagram({ project: p, analysis: a, theme, selected, overlapping }: Props) {
  const t = themeColors[theme];
  const g = computeGeometry(p);
  const s = a.screen;
  const types = cabinetTypeCounts(g.layout);
  const multi = types.length > 1;
  const typeColor = (id: string) => portColor(Math.max(0, types.findIndex((x) => x.type.id === id)), theme);

  return (
    <DiagramBase
      project={p}
      geom={g}
      theme={theme}
      title="화면 배치"
      subtitle={`캐비닛 ${s.cabinetCount}개${multi ? ` (${types.length}종)` : ` · ${types[0]?.type.name ?? ''}`} · ${s.widthPx} × ${s.heightPx} px (${s.aspect})`}
    >
      {g.layout.items.map((it) => {
        const o = cellRect(g, it.id);
        const sel = selected?.has(it.id);
        const bad = overlapping?.has(it.id);
        const color = bad ? '#e5484d' : sel ? t.accent : multi ? typeColor(it.type.id) : t.cellStroke;
        const f = Math.min(g.font, o.w * 0.16, o.h * 0.2);
        return (
          <g key={it.id}>
            <rect data-id={it.id} x={o.x + 1.5} y={o.y + 1.5} width={Math.max(1, o.w - 3)} height={Math.max(1, o.h - 3)} rx={4}
              fill={sel ? t.accent : multi ? color : t.cell} fillOpacity={sel ? 0.18 : multi ? 0.12 : 1}
              stroke={color} strokeWidth={sel || bad ? 3 : 1.5}>
              <title>{`${it.label} · ${it.type.name} · ${it.w}×${it.h}mm · ${it.pxW}×${it.pxH}px · 시작 X ${it.pxX}, Y ${it.pxY}`}</title>
            </rect>
            <text x={o.x + o.w / 2} y={o.y + o.h / 2 - f * 0.45} fill={t.text} fontSize={f}
              textAnchor="middle" fontWeight={700} fontFamily={MONO_STACK}>{it.label}</text>
            <text x={o.x + o.w / 2} y={o.y + o.h / 2 + f * 0.6} fill={t.textMuted} fontSize={f * 0.62}
              textAnchor="middle" fontFamily={MONO_STACK}>{`${it.pxX},${it.pxY}`}</text>
            {multi && (
              <text x={o.x + o.w / 2} y={o.y + o.h / 2 + f * 1.35} fill={color} fontSize={f * 0.58}
                textAnchor="middle" fontFamily={MONO_STACK} fontWeight={700}>{`${it.w}×${it.h}`}</text>
            )}
          </g>
        );
      })}
      {g.layout.items.length === 0 && (
        <text x={g.width / 2} y={g.padT + g.cellH / 2} fill={t.textMuted} fontSize={14} textAnchor="middle">
          캐비닛이 없습니다. "캐비닛 추가" 또는 "채우기"로 배치하세요.
        </text>
      )}
    </DiagramBase>
  );
}
