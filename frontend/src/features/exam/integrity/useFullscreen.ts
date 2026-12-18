import { useCallback, useEffect, useState } from 'react';
import type { LogEvent } from './useEventLog';

export const fullscreenSupported = () => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

/** Tracks full screen and records leaving it when the quiz requires it. Entering needs a click. */
export function useFullscreen(required: boolean, log: LogEvent) {
  const [isFull, setFull] = useState(() => !!document.fullscreenElement);

  useEffect(() => {
    const onChange = () => {
      const full = !!document.fullscreenElement;
      setFull(full);
      if (!full && required) log('fullscreen_exit');
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [required, log]);

  const enter = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen?.();
    } catch { /* refused (for example no user gesture); the overlay stays */ }
  }, []);

  // Leave full screen when the exam ends.
  useEffect(() => () => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  }, []);

  return { isFull, enter, supported: fullscreenSupported() };
}
