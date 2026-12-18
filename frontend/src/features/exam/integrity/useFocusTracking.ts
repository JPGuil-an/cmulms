import { useEffect, useRef, useState } from 'react';
import type { LogEvent } from './useEventLog';

/**
 * Records leaving the exam: the tab being hidden, the window losing focus, and the pointer
 * leaving the window. One departure often fires both blur and visibilitychange; both are
 * logged for the timeline and the server counts them as one episode. On return, one event
 * carries how long the student was away.
 */
export function useFocusTracking(log: LogEvent, active = true) {
  const awaySince = useRef<number | null>(null);
  const wasHidden = useRef(false);
  const lastMouse = useRef(0);
  const [away, setAway] = useState(false);

  useEffect(() => {
    if (!active) return;
    const leave = (type: 'blur' | 'tab_hidden') => {
      log(type);
      if (type === 'tab_hidden') wasHidden.current = true;
      if (awaySince.current === null) {
        awaySince.current = Date.now();
        setAway(true);
      }
    };
    const maybeBack = () => {
      if (awaySince.current === null || document.visibilityState === 'hidden' || !document.hasFocus()) return;
      log(wasHidden.current ? 'tab_visible' : 'focus', { duration_ms: Date.now() - awaySince.current });
      awaySince.current = null;
      wasHidden.current = false;
      setAway(false);
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? leave('tab_hidden') : maybeBack());
    const onBlur = () => leave('blur');
    const onMouseLeave = () => {
      if (Date.now() - lastMouse.current < 10_000) return; // the pointer often brushes the edge
      lastMouse.current = Date.now();
      log('mouse_leave');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', maybeBack);
    document.documentElement.addEventListener('mouseleave', onMouseLeave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', maybeBack);
      document.documentElement.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [log, active]);

  return { away };
}
