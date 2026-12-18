import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { attemptApi } from '@/api/quizzes';
import type { AttemptView } from '@/api/types';
import { examQueue } from '@/lib/examQueue';

export type SaveState = 'saving' | 'saved' | 'retrying' | 'rejected';

const DEBOUNCE_MS = 500;
const backoff = (n: number) => Math.min(30_000, 1000 * 2 ** n);

/**
 * Debounced, idempotent autosave with an offline buffer. Each question has its own sequence
 * number (continued from the server's last stored value), so retries and out-of-order deliveries
 * cannot overwrite a newer choice. Unsent choices are kept in localStorage, survive a reload or a
 * closed tab, and are sent again when the connection returns. The server still decides whether
 * an answer arrived in time.
 */
export function useAutosave(attempt: AttemptView, handlers: { onTimeUp: () => void; onSynced?: (endsAt: string | null) => void }) {
  // Choices made while offline in an earlier visit win over what the server has, if newer.
  const [restored] = useState(() => {
    const queued = examQueue.answers(attempt.id);
    return attempt.questions.filter((q) => queued[q.id] && queued[q.id].seq > (q.answer?.client_seq ?? 0))
      .map((q) => ({ qid: q.id, ...queued[q.id] }));
  });
  const [answers, setAnswers] = useState<Record<number, number | null>>(() => ({
    ...Object.fromEntries(attempt.questions.map((q) => [q.id, q.answer?.option_id ?? null])),
    ...Object.fromEntries(restored.map((r) => [r.qid, r.option_id])),
  }));
  const [state, setState] = useState<Record<number, SaveState>>(() => Object.fromEntries(restored.map((r) => [r.qid, 'saving' as SaveState])));
  const [online, setOnline] = useState(() => navigator.onLine);
  const seqs = useRef(new Map(attempt.questions.map((q) => [q.id, Math.max(q.answer?.client_seq ?? 0, restored.find((r) => r.qid === q.id)?.seq ?? 0)])));
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const tries = useRef(new Map<number, number>());
  const inflight = useRef(new Map<number, Promise<void>>());
  const latest = useRef(answers);
  const h = useRef(handlers);
  h.current = handlers;
  latest.current = answers;

  const send = useCallback((qid: number, seq: number): Promise<void> => {
    const option = latest.current[qid] ?? null;
    const p = attemptApi.saveAnswer(attempt.id, qid, option, seq)
      .then((r) => {
        tries.current.delete(qid);
        examQueue.ackAnswer(attempt.id, qid, r.client_seq);
        if (seqs.current.get(qid) === seq) setState((s) => ({ ...s, [qid]: 'saved' }));
        h.current.onSynced?.(r.ends_at);
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 409) {
          examQueue.ackAnswer(attempt.id, qid, seq);
          h.current.onTimeUp();
          return;
        }
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 419) {
          examQueue.ackAnswer(attempt.id, qid, seq);
          setState((s) => ({ ...s, [qid]: 'rejected' }));
          return;
        }
        // Network error, 5xx or rate limit: keep trying while this is still the newest choice.
        if (seqs.current.get(qid) !== seq) return;
        const n = tries.current.get(qid) ?? 0;
        tries.current.set(qid, n + 1);
        setState((s) => ({ ...s, [qid]: 'retrying' }));
        timers.current.set(qid, setTimeout(() => void send(qid, seq), backoff(n)));
      });
    inflight.current.set(qid, p);
    return p;
  }, [attempt.id]);

  const choose = useCallback((qid: number, optionId: number | null) => {
    const seq = (seqs.current.get(qid) ?? 0) + 1;
    seqs.current.set(qid, seq);
    latest.current = { ...latest.current, [qid]: optionId };
    examQueue.putAnswer(attempt.id, qid, optionId, seq);
    setAnswers(latest.current);
    setState((s) => ({ ...s, [qid]: 'saving' }));
    clearTimeout(timers.current.get(qid));
    tries.current.delete(qid);
    timers.current.set(qid, setTimeout(() => void send(qid, seq), DEBOUNCE_MS));
  }, [send, attempt.id]);

  /** Send every unsaved choice now, skipping any backoff wait. */
  const resendAll = useCallback(() => {
    const queued = examQueue.answers(attempt.id);
    for (const [k, v] of Object.entries(queued)) {
      const qid = Number(k);
      if (seqs.current.get(qid) !== v.seq) continue;
      clearTimeout(timers.current.get(qid));
      tries.current.delete(qid);
      void send(qid, v.seq);
    }
  }, [attempt.id, send]);

  /** Before submitting: send everything still waiting and wait for the results. */
  const flush = useCallback(async () => {
    resendAll();
    await Promise.allSettled([...inflight.current.values()]);
  }, [resendAll]);

  useEffect(() => {
    restored.forEach((r) => void send(r.qid, r.seq)); // left over from an earlier visit
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, [restored, send]);

  useEffect(() => {
    const up = () => { setOnline(true); resendAll(); };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, [resendAll]);

  const pending = Object.values(state).some((s) => s === 'saving' || s === 'retrying');
  const offline = !online || Object.values(state).some((s) => s === 'retrying');

  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  return { answers, state, choose, flush, pending, offline, online };
}
