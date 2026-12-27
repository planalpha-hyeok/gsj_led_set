import { useState, useEffect } from 'react';
import { defaultProject, newId } from '../../store/defaults';
import { deleteProject, listProjects, normalizeProject, SYNC_CHANGE } from '../../store/persistence';
import { useProject } from '../../store/ProjectContext';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { enableProjectSync, disableProjectSync, syncEnabled, syncStatus, STATUS_EVENT } from '../../store/projectSync';
import type { Project } from '../../types';

/** 목록 표시용 요약 (이전 버전 저장분도 변환해서 표시) */
function summary(raw: Project): string {
  const q = normalizeProject(raw);
  const types = q.cabinetTypes.length;
  return `캐비닛 ${q.cabinets.length}개 · ${types > 1 ? `${types}종` : q.cabinetTypes[0]?.name ?? ''}`;
}

/** 브라우저에 저장된 프로젝트 목록 */
export function ProjectsDialog({ onClose, onNew }: { onClose: () => void; onNew: () => void }) {
  const { project, setProject, flushProject } = useProject();
  const [list, setList] = useState(listProjects);
  const [sync, setSync] = useState(syncStatus);
  useEffect(() => {
    const refresh = () => setList(listProjects());
    const update = () => setSync(syncStatus());
    window.addEventListener(SYNC_CHANGE, refresh);
    window.addEventListener(STATUS_EVENT, update);
    return () => { window.removeEventListener(SYNC_CHANGE, refresh); window.removeEventListener(STATUS_EVENT, update); };
  }, []);

  const open = (id: string) => {
    const p = listProjects().find((x) => x.id === id);
    if (p) setProject(normalizeProject(p));
    onClose();
  };

  const remove = (id: string, name: string) => {
    if (id === project.id) return;
    if (!window.confirm(`"${name}" 프로젝트를 삭제할까요? 되돌릴 수 없습니다.`)) return;
    deleteProject(id);
    setList(listProjects());
  };

  return (
    <Modal title="프로젝트" onClose={onClose} width={560}
      footer={<>
        <button type="button" className="btn" onClick={() => { setProject({ ...project, id: newId(), name: `${project.name} 복사본`, updatedAt: Date.now() }); onClose(); }}>
          <Icon name="copy" size={14} /> 현재 프로젝트 복제
        </button>
        <button type="button" className="btn primary" onClick={() => { setProject(defaultProject()); onNew(); onClose(); }}>
          <Icon name="plus" size={14} /> 새 프로젝트
        </button>
      </>}>
      <div className="sched-head">
        <button type="button" className="btn" onClick={() => { if (flushProject()) void enableProjectSync(); }}>{syncEnabled() ? '지금 동기화' : '내 프로젝트 동기화 켜기'}</button>
        {syncEnabled() && <button type="button" className="btn ghost" onClick={disableProjectSync}>자동 동기화 끄기</button>}
      </div>
      <p className="hint" role="status">{sync || (syncEnabled() ? '본인 프로젝트 자동 동기화' : '기기 내 저장')}</p>
      <ul className="project-list">
        {list.length === 0 && <li className="empty">저장된 프로젝트가 없습니다</li>}
        {list.map((p) => (
          <li key={p.id} className={p.id === project.id ? 'current' : ''}>
            <button type="button" className="project-open" onClick={() => open(p.id)}>
              <strong>{p.name}</strong>
              <span className="mono">{summary(p)} · {new Date(p.updatedAt).toLocaleString('ko-KR')}</span>
            </button>
            {p.id === project.id
              ? <span className="tag">열려 있음</span>
              : <button type="button" className="icon-btn danger" title="삭제" onClick={() => remove(p.id, p.name)}><Icon name="trash" size={15} /></button>}
          </li>
        ))}
      </ul>
      <p className="hint">프로젝트는 이 브라우저에 자동 저장됩니다. 브라우저 데이터를 지우면 사라지므로 중요한 프로젝트는 "파일 저장"으로 보관하세요.</p>
    </Modal>
  );
}
