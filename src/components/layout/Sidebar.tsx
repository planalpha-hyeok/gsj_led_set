import { useEffect, useRef } from 'react';
import { useProject } from '../../store/ProjectContext';
import { DeviceSettings } from '../devices/DeviceSettings';
import { PowerSettings } from '../power/PowerSettings';
import { ScreenSettings } from '../screen/ScreenSettings';

/** 왼쪽 설정 패널 */
export function Sidebar({ open }: { open: boolean }) {
  const { project } = useProject();
  const ref = useRef<HTMLElement>(null);
  // 다른 프로젝트를 열면 맨 위(화면 설정)부터 보이게
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [project.id]);
  return (
    <aside ref={ref} className={`sidebar ${open ? 'open' : ''}`} aria-hidden={!open}>
      <ScreenSettings />
      <DeviceSettings />
      <PowerSettings />
    </aside>
  );
}
