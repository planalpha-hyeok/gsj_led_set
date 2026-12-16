import { useEffect, useState } from 'react';
import { fillGrid } from '../../core/layout';
import { boxOf, duplicate, fillOrigin, nextPosition, type Box, type FillPlace } from '../../core/layoutEdit';
import { newId } from '../../store/defaults';
import { useProject } from '../../store/ProjectContext';
import { Icon } from '../ui/Icon';

interface Props {
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  overlapCount: number;
}

const makeId = () => newId('k');

/** 배치 편집 도구 막대: 캐비닛 추가·채우기, 선택한 캐비닛 위치·종류·복제·삭제 */
export function LayoutBar({ selected, setSelected, overlapCount }: Props) {
  const { project: p, updateCabinets } = useProject();
  const [typeId, setTypeId] = useState(p.cabinetTypes[0]?.id ?? '');
  const [cols, setCols] = useState(5);
  const [rows, setRows] = useState(3);
  const [place, setPlace] = useState<FillPlace>('right');
  const [help, setHelp] = useState(false);
  const type = p.cabinetTypes.find((t) => t.id === typeId) ?? p.cabinetTypes[0];

  const boxes = (ids?: Set<string>): Box[] => p.cabinets
    .filter((c) => !ids || ids.has(c.id))
    .map((c) => boxOf(c, p.cabinetTypes))
    .filter((b): b is Box => !!b);

  const selList = p.cabinets.filter((c) => selected.has(c.id));
  const one = selList.length === 1 ? selList[0] : undefined;

  const addOne = () => {
    if (!type) return;
    const pos = nextPosition(boxes(selected.size ? selected : undefined));
    const c = { id: makeId(), typeId: type.id, x: pos.x, y: pos.y };
    updateCabinets((cabs) => [...cabs, c]);
    setSelected(new Set([c.id]));
  };

  const fill = () => {
    if (!type) return;
    if (place === 'replace' && p.cabinets.length && !window.confirm('지금 배치를 모두 지우고 새로 채울까요? (배선도 함께 지워집니다)')) return;
    const origin = fillOrigin(boxes(), place);
    const added = fillGrid(type, cols, rows, origin.x, origin.y, makeId);
    updateCabinets((cabs) => (place === 'replace' ? added : [...cabs, ...added]));
    setSelected(new Set(added.map((c) => c.id)));
  };

  const dup = (dir: 'right' | 'below') => {
    const added = duplicate(selList, p.cabinetTypes, dir, makeId);
    updateCabinets((cabs) => [...cabs, ...added]);
    setSelected(new Set(added.map((c) => c.id)));
  };

  const remove = () => {
    updateCabinets((cabs) => cabs.filter((c) => !selected.has(c.id)));
    setSelected(new Set());
  };

  const changeType = (id: string) => {
    updateCabinets((cabs) => cabs.map((c) => (selected.has(c.id) ? { ...c, typeId: id } : c)));
  };

  return (
    <div className="wiring-bar layout-bar">
      <div className="layout-group">
        <label className="mini-field" title="추가·채우기에 쓸 캐비닛 종류">
          <span className="mini-label">종류</span>
          <select value={type?.id ?? ''} onChange={(e) => setTypeId(e.target.value)}>
            {p.cabinetTypes.map((t) => <option key={t.id} value={t.id}>{t.name || `${t.widthMm}×${t.heightMm}`}</option>)}
          </select>
        </label>
        <button type="button" className="btn sm" onClick={addOne} title="선택한 캐비닛(없으면 전체) 오른쪽에 1개 추가">
          <Icon name="plus" size={13} />추가
        </button>
        <span className="layout-sep" />
        <span className="mini-label">채우기</span>
        <SmallNumber value={cols} onChange={setCols} label="가로 개수" />
        <span className="muted">×</span>
        <SmallNumber value={rows} onChange={setRows} label="세로 개수" />
        <select className="mini-select" value={place} onChange={(e) => setPlace(e.target.value as FillPlace)} aria-label="채우기 위치">
          <option value="right">오른쪽에</option>
          <option value="below">아래에</option>
          <option value="replace">전체 교체</option>
        </select>
        <button type="button" className="btn sm" onClick={fill}><Icon name="grid" size={13} />채우기</button>
      </div>

      <div className="layout-group">
        {selList.length > 0 ? (
          <>
            <span className="kb-state">{selList.length}개 선택</span>
            {one && (
              <>
                <span className="mini-label">X</span>
                <SmallNumber value={one.x} wide onChange={(v) => updateCabinets((cabs) => cabs.map((c) => (c.id === one.id ? { ...c, x: v } : c)))} label="X 위치 (mm)" allowNegative />
                <span className="mini-label">Y</span>
                <SmallNumber value={one.y} wide onChange={(v) => updateCabinets((cabs) => cabs.map((c) => (c.id === one.id ? { ...c, y: v } : c)))} label="Y 위치 (mm)" allowNegative />
              </>
            )}
            <select className="mini-select" value="" onChange={(e) => e.target.value && changeType(e.target.value)} aria-label="종류 바꾸기">
              <option value="">종류 바꾸기…</option>
              {p.cabinetTypes.map((t) => <option key={t.id} value={t.id}>{t.name || `${t.widthMm}×${t.heightMm}`}</option>)}
            </select>
            <button type="button" className="icon-btn" onClick={() => dup('right')} title="오른쪽에 복제"><Icon name="copy" size={15} /><span className="dup-dir">→</span></button>
            <button type="button" className="icon-btn" onClick={() => dup('below')} title="아래에 복제"><Icon name="copy" size={15} /><span className="dup-dir">↓</span></button>
            <button type="button" className="icon-btn danger" onClick={remove} title="삭제 (Delete)"><Icon name="trash" size={16} /></button>
          </>
        ) : (
          <span className="muted small">캐비닛을 클릭해서 선택</span>
        )}
        {overlapCount > 0 && <span className="kb-state warn-pill">겹침 {overlapCount}개</span>}
        <button type="button" className={`icon-btn ${help ? 'on' : ''}`} onClick={() => setHelp(!help)} aria-expanded={help} title="조작 방법">
          <Icon name="help" size={17} />
        </button>
      </div>

      {help && (
        <div className="wiring-help-pop" role="note">
          <div className="help-title">화면 배치 조작</div>
          <div className="help-keys">클릭: 선택 · <kbd>Shift</kbd>+클릭: 여러 개 선택 · 빈 곳 클릭: 선택 해제 · <kbd>Ctrl</kbd>+<kbd>A</kbd>: 전체 선택</div>
          <div className="help-keys">끌기: 이동 (다른 캐비닛 가장자리에 자석처럼 붙음) · <kbd>방향키</kbd>: 10mm, <kbd>Shift</kbd>+<kbd>방향키</kbd>: 100mm 이동</div>
          <div className="help-keys"><kbd>Delete</kbd>: 삭제 · X/Y 칸에 직접 mm 입력 · 빈칸이 있어도 됨, 겹치면 빨간 테두리</div>
          <div className="help-keys">추가: 선택한 캐비닛 오른쪽에 1개 · 채우기: 가로 × 세로 개수를 기존 배치 오른쪽/아래에 한 번에</div>
        </div>
      )}
    </div>
  );
}

/** 작은 숫자 입력 (확정 시 반영) */
function SmallNumber({ value, onChange, label, wide, allowNegative }: {
  value: number; onChange: (v: number) => void; label: string; wide?: boolean; allowNegative?: boolean;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = Math.round(Number(text));
    if (!Number.isFinite(v) || (!allowNegative && v < 1)) { setText(String(value)); return; }
    if (v !== value) onChange(v);
  };
  return (
    <input className={`mini-input mono ${wide ? 'wide' : ''}`} type="number" value={text} aria-label={label} title={label}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  );
}
