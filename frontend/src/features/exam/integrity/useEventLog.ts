import { useCallback, useEffect, useRef } from 'react';
import { ApiError } from '@/api/client';
import { attemptApi, type EventsResult, flushEventsOnExit } from '@/api/quizzes';
import { examQueue, newId, type QueuedEvent } from '@/lib/examQueue';

export type LogEvent = (type: string, extra?: { duration_ms?: number; meta?: Record<string, unknown>; at?: number }) => void;

const FLUSH_MS = 5000;
const URGENT = new Set(['tab_hidden', 'blur', 'fullscreen_exit']); // may trigger the violation policy

/**
 * Batches integrity events: queued in localStorage, sent every few seconds (sooner for events
 * that can trigger the violation policy) and on page hide with a keepalive request. Each event
 * has an id, so a batch sent twice is stored once. The server stamps its own receipt time.
 */
export function useEventLog(attemptId: number, onResult: (r: EventsResult) => void, active = true) {
  const sending = useRef(false);
  const closed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const cb = useRef(onResult);
  cb.current = onResult;

  const flush = useCallback(async () => {
    if (sending.current || closed.current) return;
    const batch = examQueue.events(attemptId);
    if (!batch.length) return;
    sending.current = true;
    try {
      const r = await attemptApi.events(attemptId, batch);
      examQueue.ackEvents(attemptId, batch.map((e) => e.id));
      cb.current(r);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 403 || e.status === 422)) {
        // The attempt is closed (or the batch is invalid): these events can never be stored.
        examQueue.ackEvents(attemptId, batch.map((x) => x.id));
        if (e.status === 409) closed.current = true;
      }
      // Network errors: keep them queued; the next tick retries.
    } finally {
      sending.current = false;
    }
  }, [attemptId]);

  const log: LogEvent = useCallback((type, extra = {}) => {
    if (!active) return;
    const ev: QueuedEvent = { id: newId(), type, client_at: new Date(extra.at ?? Date.now()).toISOString() };
    if (extra.duration_ms !== undefined) ev.duration_ms = Math.max(0, Math.round(extra.duration_ms));
    if (extra.meta) ev.meta = extra.meta;
    examQueue.pushEvents(attemptId, [ev]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), URGENT.has(type) ? 300 : 1500);
  }, [attemptId, flush, active]);

  useEffect(() => {
    if (!active) return;
    void flush(); // anything left from before a reload
    const tick = setInterval(() => void flush(), FLUSH_MS);
    const onOnline = () => void flush();
    const onHide = () => {
      const batch = examQueue.events(attemptId);
      if (batch.length) flushEventsOnExit(attemptId, batch);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(tick);
      clearTimeout(timer.current);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onHide);
    };
  }, [attemptId, flush, active]);

  return { log, flush };
}
