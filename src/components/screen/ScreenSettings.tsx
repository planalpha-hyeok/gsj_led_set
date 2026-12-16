import { useState } from 'react';
import { newId } from '../../store/defaults';
import { useProject } from '../../store/ProjectContext';
import { Icon } from '../ui/Icon';
import { Section } from '../ui/Section';
import { CabinetSettings } from './CabinetSettings';

/**
 * 캐비닛 종류 관리 (설정 패널)
 * - 화면에 쓰는 캐비닛 종류 목록. 종류마다 모듈·크기·해상도·전력이 다를 수 있음
 * - 배치(위치)는 "화면 배치" 탭에서 편집
 */
export function ScreenSettings() {
  const { project: p, addCabinetType, removeCabinetType } = useProject();
  const [selected, setSelected] = useState<string>(p.cabinetTypes[0]?.id ?? '');
  const sel = p.cabinetTypes.some((t) => t.id === selected) ? selected : p.cabinetTypes[0]?.id ?? '';
  const count = (id: string) => p.cabinets.filter((c) => c.typeId === id).length;

  const add = () => {
    const base = p.cabinetTypes.find((t) => t.id === sel) ?? p.cabinetTypes[0];
    const t = { ...base, id: newId('t') };
    addCabinetType(t);
    setSelected(t.id);
  };

  const remove = () => {
    const n = count(sel);
    if (p.cabinetTypes.length <= 1) return;
    const name = p.cabinetTypes.find((t) => t.id === sel)?.name ?? '';
    if (n > 0 && !window.confirm(`"${name}" 종류를 삭제하면 화면에 놓인 이 종류 캐비닛 ${n}개도 삭제됩니다. 계속할까요?`)) return;
    removeCabinetType(sel);
  };

  return (
    <Section title="캐비닛 종류" icon="screen" aside={
      <button type="button" className="link-btn" onClick={add}><Icon name="plus" size={13} /> 종류 추가</button>
    }>
      <div className="type-list">
        {p.cabinetTypes.map((t) => (
          <button key={t.id} type="button" className={`type-item ${t.id === sel ? 'on' : ''}`} onClick={() => setSelected(t.id)}>
            <span className="type-name">{t.name || `${t.widthMm}×${t.heightMm}`}</span>
            <span className="type-meta mono">{t.widthPx}×{t.heightPx}px · {count(t.id)}개</span>
          </button>
        ))}
      </div>
      {p.cabinetTypes.length > 1 && (
        <button type="button" className="link-btn danger" onClick={remove}><Icon name="trash" size={13} /> 선택한 종류 삭제</button>
      )}
      {sel && <CabinetSettings typeId={sel} />}
      <p className="hint">캐비닛 위치는 "화면 배치" 탭에서 추가·이동·삭제합니다. "종류 추가"는 선택한 종류를 복사해서 만듭니다.</p>
    </Section>
  );
}
