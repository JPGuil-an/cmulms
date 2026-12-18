import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { AttemptView } from '@/api/types';
import { useServerClockStore } from '@/lib/serverClock';
import AttemptPage from './AttemptPage';

const api = vi.hoisted(() => ({ get: vi.fn(), saveAnswer: vi.fn(), submit: vi.fn(), events: vi.fn() }));
vi.mock('@/api/quizzes', () => ({ attemptApi: api, quizApi: {}, bankApi: {}, flushEventsOnExit: vi.fn() }));
vi.mock('@/lib/fingerprint', () => ({ deviceFingerprint: () => Promise.resolve('fp-test'), isMobileDevice: () => false }));

const NOW = Date.now();
const q = (id: number, answer: number | null = null) => ({
  id, position: id, type: 'single' as const, body: `Question ${id}?`, points: '1.00',
  options: [{ id: id * 10 + 1, body: `Opt ${id}a` }, { id: id * 10 + 2, body: `Opt ${id}b` }],
  answer: answer ? { option_id: answer, client_seq: 3 } : null, result: null, explanation: null, change_count: null,
});
const attempt = (over: Partial<AttemptView> = {}): AttemptView => ({
  id: 9, quiz: { id: 4, course_id: 7, title: 'Quiz 1', instructions: null, time_limit_minutes: 30, camera_required: false,
    fullscreen_required: false, violation_policy: 'log_only', violation_threshold: null },
  attempt_no: 1, status: 'in_progress', started_at: new Date(NOW - 60_000).toISOString(), ends_at: new Date(NOW + 20 * 60_000).toISOString(),
  submitted_at: null, submit_type: null, max_score: '2.00', extra_time_seconds: 0, violation_count: 0, remaining_seconds: 1200,
  server_now: new Date(NOW).toISOString(), score: null, questions: [q(1, 12), q(2)],
  review: { score_visible: false, answers_visible: false, show_score: 'immediately', show_answers: 'after_close' }, ...over,
});
const saved = (qid: number, seq: number) => ({ question_id: qid, option_id: null, client_seq: seq, applied: true,
  ends_at: new Date(NOW + 20 * 60_000).toISOString(), remaining_seconds: 1200, server_now: new Date(NOW).toISOString() });

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/courses/7/attempts/9']}>
        <Routes><Route path="/courses/:courseId/attempts/:attemptId" element={<AttemptPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('exam page', () => {
  beforeEach(() => {
    useServerClockStore.setState({ offsetMs: 0 });
    Object.values(api).forEach((f) => f.mockReset());
    localStorage.clear();
  });

  it('restores saved answers on resume and autosaves with increasing sequence numbers', async () => {
    api.get.mockResolvedValue(attempt());
    api.saveAnswer.mockImplementation((_a, qid, _o, seq) => Promise.resolve(saved(qid, seq)));
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByLabelText(/Opt 1b/)).toBeChecked(); // restored from the server
    expect(screen.getByText('1 of 2 answered', { exact: false })).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Opt 2a/));
    await user.click(screen.getByLabelText(/Opt 2b/));
    // Debounced: only the latest choice is sent, with seq 2 (two changes since the stored 0).
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledTimes(1));
    expect(api.saveAnswer).toHaveBeenCalledWith(9, 2, 22, 2);
    expect(await screen.findByText('Saved')).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Opt 1a/));
    await waitFor(() => expect(api.saveAnswer).toHaveBeenLastCalledWith(9, 1, 11, 4)); // continues from the server's seq 3
  });

  it('keeps retrying a save that fails because of the network, and warns the student', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.get.mockResolvedValue(attempt());
    api.saveAnswer.mockRejectedValueOnce(new ApiError(0, 'Network error', {})).mockImplementation((_a, qid, _o, seq) => Promise.resolve(saved(qid, seq)));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();

    await user.click(await screen.findByLabelText(/Opt 2a/));
    expect(await screen.findByText('Connection problem')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledTimes(2));
    expect(api.saveAnswer).toHaveBeenLastCalledWith(9, 2, 21, 1); // same seq: idempotent retry
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.queryByText('Connection problem')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('requires the honesty statement before submitting, then shows the result allowed by review settings', async () => {
    api.get.mockResolvedValue(attempt());
    api.submit.mockResolvedValue(attempt({ status: 'graded', submit_type: 'manual', submitted_at: new Date(NOW).toISOString(), score: '1.00',
      remaining_seconds: null, review: { score_visible: true, answers_visible: false, show_score: 'immediately', show_answers: 'after_close' } }));
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole('button', { name: 'Submit' }))[0]);
    expect(screen.getByText('1 question is not answered.')).toBeInTheDocument();
    const confirm = screen.getAllByRole('button', { name: 'Submit' }).at(-1)!;
    expect(confirm).toBeDisabled();
    await user.click(screen.getByLabelText(/I confirm that I answered this quiz myself/));
    await user.click(confirm);

    expect(await screen.findByText('1')).toBeInTheDocument();
    expect(screen.getByText(/2 points/)).toBeInTheDocument();
    expect(screen.getByText('The correct answers are shown after the quiz closes.')).toBeInTheDocument();
    expect(api.submit).toHaveBeenCalledWith(9, 'fp-test');
  });

  it('never shows correct answers the server did not send', async () => {
    api.get.mockResolvedValue(attempt({ status: 'graded', submit_type: 'auto_timeout', submitted_at: new Date(NOW).toISOString(),
      score: null, review: { score_visible: false, answers_visible: false, show_score: 'after_close', show_answers: 'never' } }));
    renderPage();
    expect(await screen.findByText('Your score is shown after the quiz closes.')).toBeInTheDocument();
    expect(screen.getByText('The correct answers are not shown for this quiz.')).toBeInTheDocument();
    expect(screen.getByText(/Time ran out/)).toBeInTheDocument();
    expect(screen.queryByText(/\(correct\)/)).not.toBeInTheDocument();
  });

  it('keeps an unsent answer on this device and sends it after a reload', async () => {
    api.get.mockResolvedValue(attempt());
    api.saveAnswer.mockRejectedValue(new ApiError(0, 'Network error', {}));
    const user = userEvent.setup();
    const first = renderPage();
    await user.click(await screen.findByLabelText(/Opt 2b/));
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalled());
    expect(JSON.parse(localStorage.getItem('lms.exam.9')!).answers['2']).toEqual({ option_id: 22, seq: 1 });
    first.unmount();

    // Page reloaded (connection back): the server has nothing for question 2, the device does.
    api.saveAnswer.mockReset().mockImplementation((_a, qid, _o, seq) => Promise.resolve(saved(qid, seq)));
    renderPage();
    expect(await screen.findByLabelText(/Opt 2b/)).toBeChecked();
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledWith(9, 2, 22, 1));
    await waitFor(() => expect(localStorage.getItem('lms.exam.9')).toBeNull());
  });
});
