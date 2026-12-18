import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AttemptView } from '@/api/types';
import { useServerClockStore } from '@/lib/serverClock';
import AttemptPage from '../AttemptPage';

const api = vi.hoisted(() => ({ get: vi.fn(), saveAnswer: vi.fn(), submit: vi.fn(), events: vi.fn() }));
vi.mock('@/api/quizzes', () => ({ attemptApi: api, quizApi: {}, bankApi: {}, flushEventsOnExit: vi.fn() }));
vi.mock('@/lib/fingerprint', () => ({ deviceFingerprint: () => Promise.resolve('fp-test'), isMobileDevice: () => false }));
const faces = vi.hoisted(() => ({ seq: [] as number[], closed: 0 }));
vi.mock('./faceDetector', () => ({
  loadFaceCounter: () => Promise.resolve({ count: () => faces.seq.shift() ?? 1, close: () => { faces.closed++; } }),
}));

const NOW = Date.now();
const attempt = (quiz: Partial<AttemptView['quiz']> = {}): AttemptView => ({
  id: 9, quiz: { id: 4, course_id: 7, title: 'Quiz 1', instructions: null, time_limit_minutes: 30, camera_required: false,
    fullscreen_required: false, violation_policy: 'warn', violation_threshold: null, ...quiz },
  attempt_no: 1, status: 'in_progress', started_at: new Date(NOW).toISOString(), ends_at: new Date(NOW + 20 * 60_000).toISOString(),
  submitted_at: null, submit_type: null, max_score: '1.00', extra_time_seconds: 0, violation_count: 0, remaining_seconds: 1200,
  server_now: new Date(NOW).toISOString(), score: null,
  questions: [{ id: 1, position: 1, type: 'single', body: 'Q?', points: '1.00', options: [{ id: 11, body: 'A1' }, { id: 12, body: 'A2' }],
    answer: null, result: null, explanation: null, change_count: null }],
});
const result = (over = {}) => ({ stored: 1, violation_count: 1, violation_policy: 'warn', violation_threshold: null, warn: true,
  status: 'in_progress', submit_type: null, server_now: new Date().toISOString(), ...over });

/** Every event type sent to the server, in order. */
const sent = () => api.events.mock.calls.flatMap((c) => (c[1] as { type: string }[]).map((e) => e.type));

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

const track = { stop: vi.fn(), onended: null as null | (() => void) };
const getUserMedia = vi.fn();

describe('exam integrity', () => {
  beforeEach(() => {
    useServerClockStore.setState({ offsetMs: 0 });
    Object.values(api).forEach((f) => f.mockReset());
    api.events.mockResolvedValue(result({ warn: false, violation_count: 0 }));
    localStorage.clear();
    faces.seq = [];
    track.stop.mockReset();
    track.onended = null;
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('records leaving the window and shows the server\'s warning', async () => {
    api.get.mockResolvedValue(attempt());
    api.events.mockResolvedValue(result());
    renderPage();
    await screen.findByText('Q?');

    fireEvent.blur(window);
    await waitFor(() => expect(sent()).toContain('blur'));
    expect(await screen.findByText('Recorded so far: 1 time.')).toBeInTheDocument();
    // Only event names, times and durations are sent.
    const ev = api.events.mock.calls[0][1][0];
    expect(Object.keys(ev).every((k) => ['id', 'type', 'client_at', 'duration_ms', 'meta'].includes(k))).toBe(true);
    expect(screen.queryByLabelText('Your camera')).not.toBeInTheDocument(); // no camera when the quiz does not require it
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('ends the exam when the server applies the auto-submit policy', async () => {
    api.get.mockResolvedValueOnce(attempt({ violation_policy: 'auto_submit', violation_threshold: 1 }))
      .mockResolvedValue({ ...attempt(), status: 'graded', submit_type: 'auto_violation', submitted_at: new Date().toISOString(),
        review: { score_visible: false, answers_visible: false, show_score: 'never', show_answers: 'never' } });
    api.events.mockResolvedValue(result({ status: 'graded', submit_type: 'auto_violation', violation_policy: 'auto_submit', violation_threshold: 1 }));
    renderPage();
    await screen.findByText('Q?');
    fireEvent(document, new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    fireEvent(document, new Event('visibilitychange'));
    expect(await screen.findByText('Your attempt was submitted')).toBeInTheDocument();
    expect(await screen.findByText(/Auto-submitted \(violations\)/, {}, { timeout: 5000 })).toBeInTheDocument();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('blocks copy, paste, right-click and shortcuts, and records each attempt', async () => {
    api.get.mockResolvedValue(attempt());
    renderPage();
    await screen.findByText('Q?');

    const copy = new Event('copy', { cancelable: true, bubbles: true });
    document.dispatchEvent(copy);
    const menu = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    document.dispatchEvent(menu);
    const keys = new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, cancelable: true, bubbles: true });
    document.dispatchEvent(keys);
    const devtools = new KeyboardEvent('keydown', { key: 'F12', cancelable: true, bubbles: true });
    document.dispatchEvent(devtools);
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true });
    document.dispatchEvent(tab);

    expect([copy, menu, keys, devtools].every((e) => e.defaultPrevented)).toBe(true);
    expect(tab.defaultPrevented).toBe(false); // keyboard navigation still works
    await waitFor(() => expect(sent()).toEqual(expect.arrayContaining(['copy', 'contextmenu', 'paste', 'shortcut'])), { timeout: 3000 });
    expect(screen.getByText(/This is a deterrent only/)).toBeInTheDocument();
  });

  it('shows the camera to the student, sends only face events, and blocks the exam when the camera stops', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    faces.seq = [1, 0, 0, 0, 0, 0, 1];
    api.get.mockResolvedValue(attempt({ camera_required: true }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();

    const tile = await screen.findByLabelText('Your camera');
    expect(tile).toHaveTextContent('Video stays on this device and is not recorded.');
    const video = screen.getByLabelText(/Live camera preview/) as HTMLVideoElement;
    await waitFor(() => expect(video.srcObject).not.toBeNull());

    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    await waitFor(() => expect(sent()).toContain('face_missing'));
    const missing = api.events.mock.calls.flatMap((c) => c[1]).find((e: { type: string }) => e.type === 'face_missing');
    expect(missing.duration_ms).toBeGreaterThanOrEqual(4000);

    act(() => track.onended?.());
    expect(await screen.findByText('Camera required to continue')).toBeInTheDocument();
    expect(screen.getByText('The timer keeps running.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn camera back on' }));
    await waitFor(() => expect(screen.queryByText('Camera required to continue')).not.toBeInTheDocument());
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await waitFor(() => expect(sent()).toEqual(expect.arrayContaining(['camera_off', 'camera_restored'])));
  });

  it('asks the student to return to full screen when the quiz requires it', async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', { value: request, configurable: true });
    api.get.mockResolvedValue(attempt({ fullscreen_required: true }));
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Full screen required')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Return to full screen' }));
    expect(request).toHaveBeenCalled();
    delete (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen;
  });
});
