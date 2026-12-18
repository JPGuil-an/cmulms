import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/api/client';
import { renderApp } from '@/test/render';

const me = vi.fn();
const login = vi.fn();
vi.mock('@/api/auth', () => ({
  authApi: { me: () => me(), login: (...a: unknown[]) => login(...a), logout: vi.fn(), changePassword: vi.fn() },
}));
vi.mock('@/api/courses', () => ({
  coursesApi: { list: vi.fn().mockResolvedValue({ data: [], meta: {}, links: {} }) },
  lookupApi: {},
}));

vi.mock('@/api/activities', () => ({
  activitiesApi: {
    dashboard: vi.fn().mockResolvedValue({
      role: 'student', server_now: new Date().toISOString(), due_soon_hours: 72,
      groups: { overdue: [], due_soon: [], upcoming: [], completed: [] },
      counts: { overdue: 0, due_soon: 0, upcoming: 0, completed: 0 },
    }),
  },
}));
vi.mock('@/api/notifications', () => ({
  notificationsApi: { list: vi.fn().mockResolvedValue({ data: [], meta: { unread_count: 0 } }) },
}));

const user = (over = {}) => ({ id: 1, id_number: '2026-00001', first_name: 'Juan', last_name: 'Dela Cruz', full_name: 'Juan Dela Cruz', role: 'student', ...over });

beforeEach(() => {
  me.mockReset().mockRejectedValue(new ApiError(401, 'Unauthenticated.'));
  login.mockReset();
});

async function submit(id = '2026-00001', pw = 'secret') {
  await userEvent.type(await screen.findByLabelText('ID number'), id);
  await userEvent.type(screen.getByLabelText('Password'), pw);
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('LoginPage', () => {
  it('validates required fields', async () => {
    renderApp('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your ID number.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('shows remaining attempts after a failure', async () => {
    login.mockRejectedValue(new ApiError(422, 'Invalid ID number or password.', {}, { attempts_remaining: 1 }));
    renderApp('/login');
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('1 attempt remaining');
  });

  it('shows the lockout message', async () => {
    login.mockRejectedValue(new ApiError(423, 'Too many failed attempts.', {}, { locked_until: '2027-01-15T10:15:00Z' }));
    renderApp('/login');
    await submit();
    expect(await screen.findByText(/Too many failed attempts/)).toBeInTheDocument();
  });

  it('sends users with a default password to the change-password screen', async () => {
    login.mockResolvedValue({ user: user({ must_change_password: true }), server_now: new Date().toISOString() });
    const { router } = renderApp('/login');
    await submit();
    await waitFor(() => expect(router.state.location.pathname).toBe('/change-password'));
    expect(await screen.findByText(/set a new password before continuing/)).toBeInTheDocument();
  });

  it('logs in to the dashboard', async () => {
    login.mockResolvedValue({ user: user(), server_now: new Date().toISOString() });
    const { router } = renderApp('/login');
    await submit();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByText('Welcome, Juan')).toBeInTheDocument();
  });
});

describe('route guards', () => {
  it('redirects anonymous users to login', async () => {
    const { router } = renderApp('/courses');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('forces a password change before anything else', async () => {
    me.mockResolvedValue({ user: user({ must_change_password: true }), server_now: new Date().toISOString() });
    const { router } = renderApp('/courses');
    await waitFor(() => expect(router.state.location.pathname).toBe('/change-password'));
  });

  it('keeps students out of admin pages', async () => {
    me.mockResolvedValue({ user: user(), server_now: new Date().toISOString() });
    const { router } = renderApp('/admin/users');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
