/**
 * Offline buffer for an attempt, in localStorage (survives a reload or a closed tab). Holds the
 * latest unsent choice per question and integrity events not yet acknowledged by the server.
 * The server endpoints are idempotent (client_seq per answer, an id per event), so sending
 * something twice is harmless. The server still enforces the deadline when items arrive.
 */
export interface QueuedEvent {
  id: string;
  type: string;
  client_at: string;
  duration_ms?: number;
  meta?: Record<string, unknown>;
}

interface Stored {
  answers: Record<string, { option_id: number | null; seq: number }>;
  events: QueuedEvent[];
}

const MAX_EVENTS = 2000;
const key = (attemptId: number) => `lms.exam.${attemptId}`;

function read(attemptId: number): Stored {
  try {
    const raw = localStorage.getItem(key(attemptId));
    if (raw) return { answers: {}, events: [], ...(JSON.parse(raw) as Partial<Stored>) };
  } catch { /* corrupted or unavailable: start empty */ }
  return { answers: {}, events: [] };
}

function write(attemptId: number, s: Stored) {
  try {
    if (!Object.keys(s.answers).length && !s.events.length) localStorage.removeItem(key(attemptId));
    else localStorage.setItem(key(attemptId), JSON.stringify(s));
  } catch { /* storage full or blocked: the in-memory retry still works while the page is open */ }
}

export const examQueue = {
  putAnswer(attemptId: number, questionId: number, optionId: number | null, seq: number) {
    const s = read(attemptId);
    const cur = s.answers[questionId];
    if (!cur || cur.seq < seq) s.answers[questionId] = { option_id: optionId, seq };
    write(attemptId, s);
  },
  /** Remove a queued answer once the server has stored this sequence number (or a newer one). */
  ackAnswer(attemptId: number, questionId: number, seq: number) {
    const s = read(attemptId);
    if (s.answers[questionId] && s.answers[questionId].seq <= seq) delete s.answers[questionId];
    write(attemptId, s);
  },
  answers(attemptId: number) {
    return read(attemptId).answers;
  },
  pushEvents(attemptId: number, events: QueuedEvent[]) {
    const s = read(attemptId);
    s.events = [...s.events, ...events].slice(-MAX_EVENTS);
    write(attemptId, s);
  },
  events(attemptId: number, max = 100) {
    return read(attemptId).events.slice(0, max);
  },
  ackEvents(attemptId: number, ids: string[]) {
    const s = read(attemptId);
    const done = new Set(ids);
    s.events = s.events.filter((e) => !done.has(e.id));
    write(attemptId, s);
  },
  clear(attemptId: number) {
    localStorage.removeItem(key(attemptId));
  },
};

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
