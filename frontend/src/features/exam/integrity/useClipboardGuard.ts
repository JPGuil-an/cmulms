import { useEffect, useRef } from 'react';
import type { LogEvent } from './useEventLog';

const SHORTCUT_KEYS: Record<string, 'copy' | 'cut' | 'paste' | 'shortcut'> = {
  c: 'copy', x: 'cut', v: 'paste', p: 'shortcut', s: 'shortcut', u: 'shortcut', a: 'shortcut',
};

/**
 * Deterrent only: blocks copy, cut, paste, right-click, text selection and dragging inside the
 * exam, intercepts common shortcuts (Ctrl+C/V/X/P/S/U/A, F12, Ctrl+Shift+I/J/C) and records each
 * attempt. A web page cannot stop operating-system screenshots or a phone camera; PrintScreen
 * can only be noticed (and not always), never blocked. Keyboard navigation is left alone.
 */
export function useClipboardGuard(log: LogEvent, active = true) {
  const last = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!active) return;
    const record = (type: string, meta?: Record<string, unknown>) => {
      const now = Date.now();
      if (now - (last.current[type] ?? 0) < 500) return; // one key press can fire several events
      last.current[type] = now;
      log(type, meta ? { meta } : undefined);
    };
    const block = (type: 'copy' | 'cut' | 'paste' | 'contextmenu') => (e: Event) => {
      e.preventDefault();
      record(type);
    };
    const silent = (e: Event) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const label = `${e.ctrlKey ? 'Ctrl+' : ''}${e.metaKey ? 'Meta+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key.length === 1 ? e.key.toUpperCase() : e.key}`;
      if (e.key === 'PrintScreen') {
        record('printscreen');
      } else if (e.key === 'F12' || (mod && e.shiftKey && ['i', 'j', 'c'].includes(key))) {
        e.preventDefault();
        record('shortcut', { key: label });
      } else if (mod && !e.shiftKey && SHORTCUT_KEYS[key]) {
        e.preventDefault();
        record(SHORTCUT_KEYS[key], { key: label });
      }
    };
    // Windows delivers PrintScreen on key up only.
    const onKeyUp = (e: KeyboardEvent) => e.key === 'PrintScreen' && record('printscreen');

    const handlers: [string, EventListener][] = [
      ['copy', block('copy')], ['cut', block('cut')], ['paste', block('paste')], ['contextmenu', block('contextmenu')],
      ['selectstart', silent], ['dragstart', silent],
    ];
    handlers.forEach(([t, h]) => document.addEventListener(t, h));
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);
    return () => {
      handlers.forEach(([t, h]) => document.removeEventListener(t, h));
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('keyup', onKeyUp, true);
    };
  }, [log, active]);
}
