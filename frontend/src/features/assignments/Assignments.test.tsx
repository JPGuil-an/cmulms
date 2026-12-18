import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Assignment } from '@/api/types';
import { CategoryEditor } from '@/features/grades/CategoryEditor';
import AssignmentPage from './AssignmentPage';

const get = vi.fn();
const submit = vi.fn();
const saveCategories = vi.fn();
vi.mock('@/api/assignments', () => ({
  assignmentApi: { get: (...a: unknown[]) => get(...a), submit: (...a: unknown[]) => submit(...a), submissions: vi.fn() },
  gradesApi: { saveCategories: (...a: unknown[]) => saveCategories(...a), categories: vi.fn().mockResolvedValue([]) },
  fileHref: (u: string) => u,
}));

const base: Assignment = {
  id: 2, course_id: 1, title: 'Lab 2', instructions: 'Normalize it.', due_at: new Date(Date.now() + 86_400_000).toISOString(), closes_at: null,
  late_policy: { accept_late: true, penalty_per_day: 10, max_late_days: 3 }, max_points: 50, allow_resubmit: true, max_files: 2,
  grade_category_id: null, is_published: true, published_at: null, is_open: true, is_past_due: false,
  accepted_extensions: ['pdf', 'txt'], max_file_mb: 1, can: { manage: false, submit: true }, my_submission: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/courses/1/assignments/2']}>
    <Routes><Route path="/courses/:courseId/assignments/:assignmentId" element={<AssignmentPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>);
}

describe('Assignment submission', () => {
  beforeEach(() => { get.mockReset(); submit.mockReset(); });

  it('blocks wrong file types and oversized files before upload', async () => {
    get.mockResolvedValue(base);
    renderPage();
    const input = await screen.findByLabelText(/Files \(up to 2/);
    await userEvent.upload(input, [new File(['x'], 'virus.exe', { type: 'application/octet-stream' })], { applyAccept: false });
    expect(screen.getByText(/file type not accepted/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();

    await userEvent.upload(input, [new File([new Uint8Array(2 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' })]);
    expect(screen.getByText(/too large/)).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  it('submits files and warns when the due time has passed', async () => {
    get.mockResolvedValue({ ...base, due_at: new Date(Date.now() - 3_600_000).toISOString(), is_past_due: true });
    submit.mockResolvedValue({});
    renderPage();
    expect(await screen.findByText(/recorded as late \(1 day\), with about 10% off/)).toBeInTheDocument();
    const file = new File(['answer'], 'lab2.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByLabelText(/Files \(up to 2/), file);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith(2, [file], '', expect.any(Function)));
  });

  it('shows the grade and feedback and hides the form once graded', async () => {
    get.mockResolvedValue({ ...base, my_submission: { id: 1, assignment_id: 2, user_id: 3, submitted_at: new Date().toISOString(), is_late: true, late_days: 1,
      penalty_percent: 10, text: null, version: 1, score: 40, final_score: 36, feedback: 'Good work', graded_at: new Date().toISOString(), files: [] } });
    renderPage();
    expect(await screen.findByText('Score: 36 / 50 (40 − 10% late)')).toBeInTheDocument();
    expect(screen.getByText('Good work')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Submit/ })).not.toBeInTheDocument();
  });
});

describe('Grade categories', () => {
  it('only saves when the weights add up to 100', async () => {
    saveCategories.mockResolvedValue([]);
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><CategoryEditor courseId={1} open onClose={() => {}} categories={[{ id: 1, name: 'Quizzes', weight: 40, includes_attendance: false }]} /></QueryClientProvider>);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByText('Total: 40%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add category' }));
    await userEvent.type(screen.getByLabelText('Category 2 name'), 'Labs');
    const w = screen.getByLabelText('Category 2 weight');
    await userEvent.clear(w);
    await userEvent.type(w, '60');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(saveCategories).toHaveBeenCalledWith(1, [
      { id: 1, name: 'Quizzes', weight: 40, includes_attendance: false },
      { id: undefined, name: 'Labs', weight: 60, includes_attendance: false },
    ]));
  });
});
