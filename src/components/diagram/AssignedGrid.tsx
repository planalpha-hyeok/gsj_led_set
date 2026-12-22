import type { Cell, Project } from '../../types';
import { cellRect, type Geometry } from './geometry';
import { MONO_STACK, themeColors, type DiagramTheme } from './palette';

export interface Assignment {
  /** 그룹 번호 (포트 또는 회로) */
  group: number;
  /** 그룹 내 연결 순서 (1부터) */
  order: number;
}

interface Props {
  project: Project;
  geom: Geometry;
  theme: DiagramTheme;
  groups: Cell[][];
  colorOf: (group: number) => string;
  nameOf: (group: number) => string;
  /** 편집 중인 그룹 (화면 편집 시에만 사용, 나머지 그룹은 흐리게) */
  activeGroup?: number;
  /** 번호 오른쪽에 캐비닛 해상도 표시 (데이터 배선도) */
  showResolution?: boolean;
}

/** 그룹(포트/회로)별로 색칠된 캐비닛 (실제 위치·크기) */
export function AssignedGrid({ geom: g, theme, groups, colorOf, nameOf, activeGroup, showResolution }: Props) {
  const t = themeColors[theme];
  const lookup = new Map<string, Assignment>();
  groups.forEach((cells, gi) => cells.forEach((c, i) => lookup.set(c, { group: gi, order: i + 1 })));

  return (
    <g>
      {g.layout.items.map((it) => {
        const o = cellRect(g, it.id);
        const hit = lookup.get(it.id);
        const color = hit ? colorOf(hit.group) : t.cellStroke;
        const dim = activeGroup !== undefined && hit !== undefined && hit.group !== activeGroup;
        const f = Math.min(g.font, o.w * 0.17, o.h * 0.2);
        return (
          <g key={it.id}>
            <rect data-id={it.id} x={o.x + 2} y={o.y + 2} width={Math.max(1, o.w - 4)} height={Math.max(1, o.h - 4)} rx={4}
              fill={hit ? color : t.cell} fillOpacity={hit ? (dim ? 0.07 : 0.2) : 1}
              stroke={color} strokeOpacity={hit ? (dim ? 0.35 : 0.8) : 1} strokeWidth={1.5}>
              <title>{`${it.label} · ${it.w}×${it.h}mm · ${it.pxW}×${it.pxH}px${hit ? ` · ${nameOf(hit.group)} · ${hit.order}번째` : ' · 미연결'}`}</title>
            </rect>
            <text x={o.x + 7} y={o.y + 6 + f * 0.8} fill={t.textMuted} fontSize={f * 0.72} fontFamily={MONO_STACK}>
              {it.label}
              {showResolution && <tspan dx={f * 0.5} fontSize={f * 0.62}>{`${it.pxW}×${it.pxH}`}</tspan>}
            </text>
            {hit && (
              <text x={o.x + o.w - 7} y={o.y + o.h - 7} fill={t.text} fontSize={f * 0.8}
                textAnchor="end" fontFamily={MONO_STACK} fontWeight={600}>{hit.order}</text>
            )}
          </g>
        );
      })}
    </g>
  );
}
