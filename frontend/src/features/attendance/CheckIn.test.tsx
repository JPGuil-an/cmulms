import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { AttendanceSession } from '@/api/types';
import { useServerClockStore } from '@/lib/serverClock';
import AttendanceSessionPage from './AttendanceSessionPage';

const api = vi.hoisted(() => ({ get: vi.fn(), verifyCode: vi.fn(), submit: vi.fn() }));
vi.mock('@/api/attendance', () => ({ attendanceApi: api, photoSrc: (u: string) => u }));

const NOW = Date.now();
const session = (over: Partial<AttendanceSession> = {}): AttendanceSession => ({
  id: 5, course_id: 7, title: 'Lecture 3', opens_at: new Date(NOW - 60_000).toISOString(),
  closes_at: new Date(NOW + 3_600_000).toISOString(), late_after: null, requires_code: true, code_rotates_minutes: null,
  state: 'open', finalized: false, activity_id: 9, my_record: null, can: { manage: false, check_in: true }, ...over,
});

const stopTrack = vi.fn();
const getUserMedia = vi.fn();

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/courses/7/attendance/5']}>
        <Routes><Route path="/courses/:courseId/attendance/:sessionId" element={<AttendanceSessionPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const grant = () => ({ token: 'tok-123', expires_at: new Date(NOW + 5 * 60_000).toISOString(), server_now: new Date(NOW).toISOString() });

describe('attendance check-in', () => {
  beforeEach(() => {
    useServerClockStore.setState({ offsetMs: 0 });
    Object.values(api).forEach((f) => f.mockReset());
    stopTrack.mockReset();
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      { translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['jpeg'], { type: 'image/jpeg' })));
    URL.createObjectURL = vi.fn(() => 'blob:shot');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('does not show the camera until the server accepts the code', async () => {
    api.get.mockResolvedValue(session());
    api.verifyCode
      .mockRejectedValueOnce(new ApiError(422, 'Invalid', { code: ['That code is not correct.'] }))
      .mockResolvedValueOnce(grant());
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByLabelText('Access code');
    expect(screen.queryByLabelText('Live camera preview')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();

    await user.type(input, 'abc123');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('That code is not correct.')).toBeInTheDocument();
    expect(api.verifyCode).toHaveBeenLastCalledWith(5, 'ABC123');
    expect(screen.queryByLabelText('Live camera preview')).not.toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, 'XYZ789');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('Live camera preview')).toBeInTheDocument();
    expect(getUserMedia).toHaveBeenCalledWith({ video: expect.objectContaining({ facingMode: 'user' }), audio: false });
  });

  it('offers no file or gallery upload anywhere in the flow', async () => {
    api.get.mockResolvedValue(session({ requires_code: false }));
    api.verifyCode.mockResolvedValue(grant());
    const user = userEvent.setup();
    const { container } = renderPage();

    await user.click(await screen.findByRole('button', { name: 'Start check-in' }));
    await screen.findByLabelText('Live camera preview');
    expect(api.verifyCode).toHaveBeenCalledWith(5, undefined);
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it('uploads the single captured frame with the token, then turns the camera off', async () => {
    api.get.mockResolvedValue(session({ requires_code: false }));
    api.verifyCode.mockResolvedValue(grant());
    api.submit.mockResolvedValue({ id: 1, user_id: 3, status: 'present', submitted_at: new Date(NOW).toISOString(),
      photo_url: null, photo_purged: false, override: null });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Start check-in' }));
    await screen.findByText('Camera on');
    await user.click(screen.getByRole('button', { name: 'Take photo' }));
    expect(screen.getByAltText('The photo you took')).toBeInTheDocument();
    expect(api.submit).not.toHaveBeenCalled(); // nothing is sent before Submit

    await user.click(screen.getByRole('button', { name: 'Submit check-in' }));
    await waitFor(() => expect(api.submit).toHaveBeenCalledWith(5, 'tok-123', expect.any(Blob)));
    expect(await screen.findByText(/Checked in .* \(server time\)/)).toBeInTheDocument();
    expect(stopTrack).toHaveBeenCalled();
  });

  it('sends the student back to the code step when the token has expired', async () => {
    api.get.mockResolvedValue(session({ requires_code: false }));
    api.verifyCode.mockResolvedValue(grant());
    api.submit.mockRejectedValue(new ApiError(422, 'Expired', { token: ['Your check-in has expired.'] }));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Start check-in' }));
    await screen.findByText('Camera on');
    await user.click(screen.getByRole('button', { name: 'Take photo' }));
    await user.click(screen.getByRole('button', { name: 'Submit check-in' }));

    expect(await screen.findByText('Your check-in timed out. Please start again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start check-in' })).toBeInTheDocument();
    expect(stopTrack).toHaveBeenCalled();
  });

  it('explains a blocked camera and how to get marked anyway', async () => {
    api.get.mockResolvedValue(session({ requires_code: false }));
    api.verifyCode.mockResolvedValue(grant());
    getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Start check-in' }));
    expect(await screen.findByText(/Camera access was blocked/)).toBeInTheDocument();
    expect(screen.getByText(/They can mark your attendance/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeDisabled();
  });
});
