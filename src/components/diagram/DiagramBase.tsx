import type { ReactNode } from 'react';
import type { Project } from '../../types';
import type { Geometry } from './geometry';
import { FONT_STACK, MONO_STACK, themeColors, type DiagramTheme } from './palette';

interface Props {
  project: Project;
  geom: Geometry;
  theme: DiagramTheme;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

/** 모든 배선도 공통 틀: 배경, 제목, 전체 범위 치수, 크기 표시 */
export function DiagramBase({ geom: g, theme, title, subtitle, children }: Props) {
  const t = themeColors[theme];
  const rulerFont = Math.max(11, g.font * 0.8);
  const lay = g.layout;
  const totalW = lay.widthMm;
  const totalH = lay.heightMm;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={g.width}
      height={g.height}
      viewBox={`0 0 ${g.width} ${g.height}`}
      fontFamily={FONT_STACK}
    >
      <rect x={0} y={0} width={g.width} height={g.height} fill={t.bg} />

      <text x={g.width / 2} y={34} fill={t.title} fontSize={19} fontWeight={800} textAnchor="middle">{title}</text>
      {subtitle && <text x={g.width / 2} y={56} fill={t.textMuted} fontSize={12.5} textAnchor="middle">{subtitle}</text>}

      {/* 전체 범위 (빈칸 포함) 점선 테두리와 치수 */}
      {g.layout.items.length > 0 && (
        <g>
          <rect x={g.padL - 3} y={g.padT - 3} width={g.gridW + 6} height={g.gridH + 6} rx={6}
            fill="none" stroke={t.ruler} strokeOpacity={0.5} strokeDasharray="6 6" />
          <text x={g.padL + g.gridW / 2} y={g.padT - 12} fill={t.textMuted} fontSize={rulerFont}
            textAnchor="middle" fontFamily={MONO_STACK}>{`${Math.round(totalW)} mm`}</text>
          <text x={g.padL - 12} y={g.padT + g.gridH / 2} fill={t.textMuted} fontSize={rulerFont}
            textAnchor="middle" fontFamily={MONO_STACK}
            transform={`rotate(-90 ${g.padL - 12} ${g.padT + g.gridH / 2})`}>{`${Math.round(totalH)} mm`}</text>
        </g>
      )}

      {children}

      {/* 전체 크기 */}
      <text x={g.width / 2} y={g.padT + g.gridH + 28} fill={t.textMuted} fontSize={12} textAnchor="middle" fontFamily={MONO_STACK}>
        {`${(totalW / 1000).toFixed(2)} m × ${(totalH / 1000).toFixed(2)} m · ${lay.widthPx} × ${lay.heightPx} px`}
      </text>
    </svg>
  );
}
