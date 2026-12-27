import { useCallback, useEffect, useState } from 'react';
import { groupEvents, siteName, type ScheduleGroup } from '../../core/scheduleParse';
import { planFromSchedule, type SitePlan } from '../../core/scheduleProject';
import { syncSchedule, getCalKey, setCalKey, type CalKey } from '../../store/scheduleApi';
import { saveProject, listProjects, normalizeProject } from '../../store/persistence';
import { useProject } from '../../store/ProjectContext';
import { Segmented } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';

type Source = 'server' | 'paste';
type Load = { state: 'idle' | 'loading' } | { state: 'error'; message: string } | { state: 'done'; groups: ScheduleGroup[] };

const md = (s: string) => (s ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : '');
const period = (g: ScheduleGroup) => (g.from ? `${md(g.from)}${g.to !== g.from ? `~${md(g.to)}` : ''}` : '');

/** 키 직접 입력 (연동 링크를 받지 못한 경우) */
function KeyForm({ onSaved }: { onSaved: (k: CalKey) => void }) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const ok = name.trim() !== '' && /^[0-9a-f]{32}$/.test(key.trim());
  return (
    <div className="sched-keyform">
      <p className="hint">관리자에게 받은 <b>일정 연동 링크</b>를 이 기기에서 한 번 열면 자동으로 저장됩니다. LED 프레임 계산기에서 연동했다면 여기서도 그대로 쓸 수 있습니다. 링크 대신 직접 입력할 수도 있습니다.</p>
      <label className="sched-field"><span>이름</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 홍길동" /></label>
      <label className="sched-field"><span>연동 키</span><input value={key} onChange={(e) => setKey(e.target.value)} placeholder="영문·숫자 32자리" spellCheck={false} autoCapitalize="off" /></label>
      <button type="button" className="btn primary" disabled={!ok} onClick={() => {
        const k = { name: name.trim(), key: key.trim() };
        setCalKey(k);
        onSaved(k);
      }}>저장</button>
    </div>
  );
}

/** 개소별 미리보기: 채운 값과 확인할 값 */
function PlanList({ plans }: { plans: SitePlan[] }) {
  return (
    <ul className="sched-plans">
      {plans.map((p) => (
        <li key={p.project.id}>
          <strong>{p.name}</strong>
          <span className="mono">캐비닛 {p.project.cabinets.length}개 · {p.project.cabinetTypes[0].name}</span>
          <ul className="sched-lines">
            {p.filled.slice(1).map((t) => <li key={t} className="ok"><Icon name="check" size={13} />{t}</li>)}
            {p.todo.map((t) => <li key={t} className="todo"><Icon name="alert" size={13} />{t}</li>)}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** 일정에서 가져오기: 일정을 고르면 개소마다 프로젝트를 만듦 */
export function ScheduleDialog({ onClose, onCreated, notice }: { onClose: () => void; onCreated: () => void; notice?: string }) {
  const { setProject, flushProject } = useProject();
  const [source, setSource] = useState<Source>('server');
  const [calKey, setKeyState] = useState<CalKey | null>(getCalKey);
  const [load, setLoad] = useState<Load>({ state: 'idle' });
  const [picked, setPicked] = useState<ScheduleGroup | null>(null);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteBody, setPasteBody] = useState('');

  const refresh = useCallback(async (k: CalKey, force = false) => {
    setLoad({ state: 'loading' });
    try {
      const events = await syncSchedule(k, force);
      const current = getCalKey();
      if (current?.name === k.name && current?.key === k.key) setLoad({ state: 'done', groups: groupEvents(events) });
    } catch (e) {
      setLoad({ state: 'error', message: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    if (source === 'server' && calKey && load.state === 'idle') void refresh(calKey);
  }, [source, calKey, load.state, refresh]);

  const plans = picked ? planFromSchedule(picked) : [];
  const existing = picked?.id ? listProjects().filter(p => p.scheduleSource?.eventId === picked.id) : [];
  const changed = existing.some(p => {
    const a = p.scheduleSource!, b = plans[a.screen]?.project.scheduleSource;
    return !b || a.from !== b.from || a.to !== b.to || a.width !== b.width || a.height !== b.height || a.pitch !== b.pitch;
  });

  const create = () => {
    if (!plans.length) return;
    if (!flushProject()) return;
    if (!plans.every((p) => saveProject(p.project))) { window.alert('작업표 저장 실패 · 기존 저장본 유지'); return; }
    setProject(plans[0].project);
    onCreated();
    onClose();
  };

  const unlink = () => {
    if (!window.confirm('이 기기에서 일정 연동을 해제할까요? LED 프레임 계산기의 연동도 함께 해제됩니다.')) return;
    setCalKey(null);
    setKeyState(null);
    setLoad({ state: 'idle' });
  };

  // ── 2단계: 미리보기 ──
  if (picked) {
    return (
      <Modal title={picked.site} onClose={onClose} width={560}
        footer={<>
          <button type="button" className="btn" onClick={() => setPicked(null)}>뒤로</button>
          <button type="button" className="btn primary" onClick={create}>
            <Icon name="plus" size={14} /> 프로젝트 {plans.length}개 만들기
          </button>
        </>}>
        {plans.length > 1 && <p className="hint pad">LED가 {plans.length}개소라 개소마다 프로젝트를 따로 만듭니다. 첫 번째를 열고, 나머지는 "프로젝트" 목록에 저장됩니다.</p>}
        {existing.length > 0 && <div className="hint pad">
          <strong>기존 작업표 (실측값 및 배선 유지)</strong>
          {changed && <p>일정 날짜 또는 규격이 변경되었습니다. 기존 실측값은 자동 변경하지 않습니다.</p>}
          {existing.map(p => <button type="button" key={p.id} className="btn" onClick={() => {
            const latest = listProjects().find(x => x.id === p.id);
            if (latest) setProject(normalizeProject(latest)); onClose();
          }}>{p.name} 열기</button>)}
          <p>아래 새 프로젝트 생성은 기존 저장본을 덮어쓰지 않습니다.</p>
        </div>}
        <PlanList plans={plans} />
        <p className="hint pad">표시된 확인 항목은 일정에 값이 없거나 추정한 값입니다. 만든 뒤 설정 패널에서 고치세요.</p>
      </Modal>
    );
  }

  // ── 1단계: 일정 고르기 ──
  return (
    <Modal title="일정에서 가져오기" onClose={onClose} width={560}>
      {notice && <p className="sched-notice"><Icon name="check" size={14} />{notice}</p>}
      <Segmented value={source} onChange={setSource}
        options={[{ value: 'server', label: '일정 서버' }, { value: 'paste', label: '본문 붙여넣기' }]} />

      {source === 'server' && !calKey && <KeyForm onSaved={(k) => { setKeyState(k); setLoad({ state: 'idle' }); }} />}

      {source === 'server' && calKey && (
        <>
          <div className="sched-head">
            <span>{calKey.name} 님 LED 일정 · 지난 30일 ~ 앞으로 90일</span>
            <button type="button" className="icon-btn" title="새로고침" onClick={() => refresh(calKey, true)} disabled={load.state === 'loading'}>
              <Icon name="redo" size={15} />
            </button>
          </div>
          {load.state === 'loading' && <p className="hint pad" role="status">불러오는 중…</p>}
          {load.state === 'error' && <p className="sched-error">{load.message}</p>}
          {load.state === 'done' && load.groups.length === 0 && <p className="hint pad">'LED'가 들어간 일정이 없습니다.</p>}
          {load.state === 'done' && load.groups.length > 0 && (
            <ul className="project-list">
              {load.groups.map((g, index) => {
                const n = planFromSchedule(g).length;
                return (
                  <li key={g.id ?? index}>
                    <button type="button" className="project-open" onClick={() => setPicked(g)}>
                      <strong>{g.site}</strong>
                      <span className="mono">{period(g)}{g.location ? ' · ' + g.location : ''}{n > 1 ? ` · ${n}개소` : ''}</span>
                    </button>
                    <Icon name="chevron" size={15} className="sched-go" />
                  </li>
                );
              })}
            </ul>
          )}
          <button type="button" className="btn ghost sched-unlink" onClick={unlink}>이 기기에서 일정 연동 해제</button>
        </>
      )}

      {source === 'paste' && (
        <div className="sched-keyform">
          <p className="hint">캘린더 일정의 제목과 본문을 복사해 붙여넣으세요. (서버 연동 없이 사용)</p>
          <label className="sched-field"><span>제목</span><input value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} placeholder="예: [부산] 카카오AI센터" /></label>
          <label className="sched-field"><span>본문</span>
            <textarea rows={8} value={pasteBody} onChange={(e) => setPasteBody(e.target.value)}
              placeholder={'LED사이즈 : 4480x2400\nLED피치 : P1.86\n케비넷사이즈 및 수량 : (640x480mm): 가로 7개 × 세로 5개\n프로세서 : Colorlight X4m'} />
          </label>
          <button type="button" className="btn primary" disabled={!pasteBody.trim()} onClick={() => {
            const title = pasteTitle.trim() || '일정에서 가져온 프로젝트';
            setPicked({ title, site: siteName(title), from: '', to: '', desc: pasteBody });
          }}>다음</button>
        </div>
      )}
    </Modal>
  );
}
