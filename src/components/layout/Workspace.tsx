import { useState } from 'react';
import { useProject } from '../../store/ProjectContext';
import { useTheme } from '../../store/theme';
import { diagramSize, type ViewKind } from '../diagram/diagramSize';
import { ZoomPan } from '../diagram/ZoomPan';
import { MappingDiagram } from '../mapping/MappingDiagram';
import { PowerDiagram } from '../power/PowerDiagram';
import { ReportView } from '../report/ReportView';
import { LayoutEditor } from '../screen/LayoutEditor';
import { Icon, type IconName } from '../ui/Icon';
import { cellRect, computeGeometry } from '../diagram/geometry';
import type { CellInteraction } from '../diagram/ZoomPan';
import { useKeyboardWiring, type KeyboardWiring } from '../wiring/useKeyboardWiring';
import { useWiringEditor } from '../wiring/useWiringEditor';
import { WiringBar } from '../wiring/WiringBar';

export type TabKind = ViewKind | 'report';

/** short: 좁은 화면용 짧은 이름 */
export const TABS: { id: TabKind; label: string; short: string; icon: IconName }[] = [
  { id: 'screen', label: '화면 배치', short: '배치', icon: 'grid' },
  { id: 'mapping', label: '데이터 배선', short: '데이터', icon: 'route' },
  { id: 'power', label: '전원 배선', short: '전원', icon: 'bolt' },
  { id: 'report', label: '요약 보고서', short: '보고서', icon: 'report' },
];

interface Props {
  tab: TabKind;
  onTab: (t: TabKind) => void;
}

/** 가운데 작업 영역: 탭 + 배선 편집 + 배선도 */
export function Workspace({ tab, onTab }: Props) {
  const { project: p, analysis: a } = useProject();
  const { theme } = useTheme();
  const [dataSel, setDataSel] = useState<string>();
  const [powerSel, setPowerSel] = useState<string>();

  // 선택한 배선이 삭제/실행 취소로 사라지면 첫 번째 배선을 선택
  const dataActive = p.dataRuns.some((r) => r.id === dataSel) ? dataSel : p.dataRuns[0]?.id;
  const powerActive = p.powerRuns.some((r) => r.id === powerSel) ? powerSel : p.powerRuns[0]?.id;

  const dataEditor = useWiringEditor('data', dataActive, setDataSel);
  const powerEditor = useWiringEditor('power', powerActive, setPowerSel);
  const dataKb = useKeyboardWiring('data', tab === 'mapping', dataActive, setDataSel);
  const powerKb = useKeyboardWiring('power', tab === 'power', powerActive, setPowerSel);

  /** 마우스로 캐비닛을 누르면 키보드 커서도 그 위치로 */
  const withCursor = (editor: CellInteraction, kb: KeyboardWiring): CellInteraction => ({
    ...editor,
    onDown: (cell, pt, e) => {
      if (cell !== null) kb.setCursor(cell);
      return editor.onDown(cell, pt, e);
    },
  });

  const renderStage = () => {
    if (tab === 'report') return <ReportView />;
    const size = diagramSize(tab, p, a);
    const props = { project: p, analysis: a, theme };
    const fitKey = `${tab}-${p.id}-${p.cabinets.length}-${p.cabinetTypes.length}`;
    if (tab === 'screen') return <LayoutEditor />;
    const isData = tab === 'mapping';
    const kb = isData ? dataKb : powerKb;
    const g = computeGeometry(p);
    const co = kb.cursor ? cellRect(g, kb.cursor) : null;
    const focus = co && co.w > 0 ? { x: co.x, y: co.y, w: co.w, h: co.h } : undefined;
    const activeIndex = isData
      ? p.dataRuns.findIndex((r) => r.id === dataActive)
      : p.powerRuns.findIndex((r) => r.id === powerActive);
    return (
      <div className="stage-edit">
        <WiringBar kind={isData ? 'data' : 'power'} activeId={isData ? dataActive : powerActive}
          setActiveId={isData ? setDataSel : setPowerSel} drawing={kb.drawing} cursor={kb.cursor} />
        <div className="stage-canvas">
          <ZoomPan width={size.width} height={size.height} fitKey={fitKey} focus={focus}
            interaction={withCursor(isData ? dataEditor : powerEditor, kb)}>
            {isData
              ? <MappingDiagram {...props} activeIndex={activeIndex >= 0 ? activeIndex : undefined} cursor={kb.cursor ?? undefined} drawing={kb.drawing} />
              : <PowerDiagram {...props} activeIndex={activeIndex >= 0 ? activeIndex : undefined} cursor={kb.cursor ?? undefined} drawing={kb.drawing} />}
          </ZoomPan>
        </div>
      </div>
    );
  };

  return (
    <main className="workspace">
      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
            className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => onTab(t.id)}>
            <Icon name={t.icon} size={15} />
            <span className="tab-full">{t.label}</span>
            <span className="tab-short">{t.short}</span>
          </button>
        ))}
      </nav>
      <div className="stage">{renderStage()}</div>
    </main>
  );
}
