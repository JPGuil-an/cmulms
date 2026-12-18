import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AikenImport } from './AikenImport';

const bank = vi.hoisted(() => ({ aikenPreview: vi.fn(), aikenImport: vi.fn() }));
vi.mock('@/api/quizzes', () => ({ bankApi: bank }));

function renderIt() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AikenImport open onClose={() => undefined} poolId={3} /></QueryClientProvider>);
}

describe('Aiken import', () => {
  beforeEach(() => Object.values(bank).forEach((f) => f.mockReset()));

  it('shows line-numbered errors with the offending line and offers no import until fixed', async () => {
    bank.aikenPreview.mockResolvedValueOnce({ questions: [], errors: [{ line: 3, message: 'Expected option B, found C.' }], can_import: false })
      .mockResolvedValueOnce({ questions: [{ line: 1, type: 'single', body: 'Q?', options: [{ body: 'x', is_correct: true }, { body: 'y', is_correct: false }] }], errors: [], can_import: true });
    bank.aikenImport.mockResolvedValue({ imported: 1 });
    const user = userEvent.setup();
    renderIt();

    const box = screen.getByLabelText('…or paste the questions');
    await user.type(box, 'Q?{enter}A. x{enter}C. y{enter}ANSWER: A');
    await user.click(screen.getByRole('button', { name: 'Check file' }));

    expect(await screen.findByText('Line 3:')).toBeInTheDocument();
    expect(screen.getByText('C. y', { selector: 'code' })).toBeInTheDocument();
    expect(screen.getByText(/Nothing will be imported/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Import/ })).not.toBeInTheDocument();

    await user.clear(box);
    await user.type(box, 'Q?{enter}A. x{enter}B. y{enter}ANSWER: A');
    await user.click(screen.getByRole('button', { name: 'Check file' }));
    await user.click(await screen.findByRole('button', { name: 'Import 1 question' }));
    expect(bank.aikenImport).toHaveBeenCalledWith(3, 'Q?\nA. x\nB. y\nANSWER: A', 1);
  });
});
