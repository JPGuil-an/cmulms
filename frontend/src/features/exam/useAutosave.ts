import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { attemptApi } from '@/api/quizzes';
import type { AttemptView } from '@/api/types';

export type SaveState = 'saving' | 'saved' | 'retrying' | 'rejected';

const DEBOUNCE_MS = 500;
const backoff = (n: number) => Math.min(30_000, 1000 * 2 ** n);

/**
 * Debounced, idempotent autosave. Each question has its own sequence number (continued from the
 * server's last stored value), so retries and out-of-order deliveries cannot overwrite a newer
 * choice. Failed network saves retry with exponential backoff until they succeed.
 */
export function useAutosave(attempt: AttemptView, handlers: { onTimeUp: () => void; onSynced?: (endsAt: string | null) => void }) {
  const [answers, setAnswers] = useState<Record<number, number | null>>(() =>
    Object.fromEntries(attempt.questions.map((q) => [q.id, q.answer?.option_id ?? null])));
  const [state, setState] = useState<Record<number, SaveState>>({});
  const seqs = useRef(new Map(attempt.questions.map((q) => [q.id, q.answer?.client_seq ?? 0])));
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Map<number, Promise<void>>());
  const latest = useRef(answers);
  const h = useRef(handlers);
  h.current = handlers;
  latest.current = answers;

  const send = useCallback((qid: number, seq: number, attemptNo = 0): Promise<void> => {
    const option = latest.current[qid] ?? null;
    const p = attemptApi.saveAnswer(attempt.id, qid, option, seq)
      .then((r) => {
        if (seqs.current.get(qid) === seq) setState((s) => ({ ...s, [qid]: 'saved' }));
        h.current.onSynced?.(r.ends_at);
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 409) {
          h.current.onTimeUp();
          return;
        }
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 419) {
          setState((s) => ({ ...s, [qid]: 'rejected' }));
          return;
        }
        // Network error, 5xx or rate limit: keep trying while this is still the newest choice.
        if (seqs.current.get(qid) !== seq) return;
        setState((s) => ({ ...s, [qid]: 'retrying' }));
        timers.current.set(qid, setTimeout(() => void send(qid, seq, attemptNo + 1), backoff(attemptNo)));
      });
    inflight.current.set(qid, p);
    return p;
  }, [attempt.id]);

  const choose = useCallback((qid: number, optionId: number | null) => {
    const seq = (seqs.current.get(qid) ?? 0) + 1;
    seqs.current.set(qid, seq);
    latest.current = { ...latest.current, [qid]: optionId };
    setAnswers(latest.current);
    setState((s) => ({ ...s, [qid]: 'saving' }));
    clearTimeout(timers.current.get(qid));
    timers.current.set(qid, setTimeout(() => void send(qid, seq), DEBOUNCE_MS));
  }, [send]);

  /** Send everything still waiting (before submitting). Resolves when all sends have settled. */
  const flush = useCallback(async () => {
    const waiting = Object.entries(state).filter(([, s]) => s === 'saving' || s === 'retrying').map(([k]) => Number(k));
    for (const qid of waiting) {
      clearTimeout(timers.current.get(qid));
      void send(qid, seqs.current.get(qid)!);
    }
    await Promise.allSettled([...inflight.current.values()]);
  }, [state, send]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const pending = Object.values(state).some((s) => s === 'saving' || s === 'retrying');
  const offline = Object.values(state).some((s) => s === 'retrying');

  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  return { answers, state, choose, flush, pending, offline };
}
