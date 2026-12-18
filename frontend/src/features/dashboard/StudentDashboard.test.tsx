import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { DashboardItem, StudentDashboard as Data } from '@/api/types';
import { useServerClockStore } from '@/lib/serverClock';
import { StudentDashboard } from './StudentDashboard';

const setProgress = vi.fn();
vi.mock('@/api/activities', () => ({ activitiesApi: { setProgress: (...a: unknown[]) => setProgress(...a) } }));

const SERVER_NOW = new Date('2027-02-01T02:00:00Z').getTime(); // 10:00 Manila

const item = (over: Partial<DashboardItem>): DashboardItem => ({
  id: 1, type: 'reading', title: 'Chapter 1', course: { id: 7, code: 'IT 221', title: 'DBMS' },
  opens_at: null, due_at: null, time_limit_minutes: null, points: null, status: 'not_started',
  completed_at: null, seconds_remaining: null, ref: { type: 'post', id: 3 }, ...over,
});

function data(): Data {
  const groups = {
    overdue: [item({ id: 1, title: 'Syllabus', due_at: new Date(SERVER_NOW - 3_600_000).toISOString(), status: 'missed' })],
    due_soon: [item({ id: 2, title: 'Chapter 1', due_at: new Date(SERVER_NOW + 90 * 60_000).toISOString() })],
    upcoming: [item({ id: 3, title: 'Quiz 1', type: 'quiz', time_limit_minutes: 30, due_at: new Date(SERVER_NOW + 5 * 86_400_000).toISOString(), ref: null })],
    completed: [],
  };
  return { role: 'student', server_now: new Date(SERVER_NOW).toISOString(), due_soon_hours: 72, groups,
    counts: { overdue: 1, due_soon: 1, upcoming: 1, completed: 0 } };
}

function renderDash() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><StudentDashboard data={data()} /></MemoryRouter></QueryClientProvider>);
}

describe('StudentDashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // The device clock is 10 minutes fast; countdowns must follow the server, not the device.
    vi.setSystemTime(SERVER_NOW + 10 * 60_000);
    useServerClockStore.setState({ offsetMs: -10 * 60_000 });
    setProgress.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('renders the four groups with counts', () => {
    renderDash();
    for (const name of ['Overdue', 'Due soon', 'Upcoming', 'Completed']) {
      expect(screen.getByRole('heading', { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    expect(screen.getByText('Nothing completed yet.')).toBeInTheDocument();
    expect(screen.getByText(/3 to-dos/)).toBeInTheDocument();
  });

  it('computes countdowns from the server clock offset', () => {
    renderDash();
    const soon = screen.getByRole('heading', { name: /^Due soon/ }).closest('section')!;
    expect(within(soon).getByText('1h 30m left')).toBeInTheDocument();
    const upcoming = screen.getByRole('heading', { name: /^Upcoming/ }).closest('section')!;
    expect(within(upcoming).getByText('5d 0h left')).toBeInTheDocument();
    expect(within(upcoming).getByText(/Time limit 30 min/)).toBeInTheDocument();
    const overdue = screen.getByRole('heading', { name: /^Overdue/ }).closest('section')!;
    expect(within(overdue).getByText('Missed')).toBeInTheDocument();
  });

  it('ticks down as time passes', () => {
    renderDash();
    act(() => { vi.advanceTimersByTime(31 * 60_000); });
    expect(screen.getByText(/^59m \d\ds left$/)).toBeInTheDocument();
  });

  it('only offers "Mark done" on readings and sends it to the server', async () => {
    setProgress.mockResolvedValue({ activity_id: 2, status: 'done', completed_at: null, server_now: new Date(SERVER_NOW).toISOString() });
    renderDash();
    const quizRow = screen.getByText('Quiz 1').closest('li')!;
    expect(within(quizRow).queryByRole('button', { name: 'Mark done' })).not.toBeInTheDocument();

    const row = screen.getByText('Chapter 1').closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Mark done' }));
    expect(setProgress).toHaveBeenCalledWith(2, 'done');
  });

  it('links readings to their post in the course stream', () => {
    renderDash();
    expect(screen.getByRole('link', { name: 'Chapter 1' })).toHaveAttribute('href', '/courses/7#post-3');
  });
});
