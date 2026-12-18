import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PostComposer } from './PostComposer';

const create = vi.fn();
const addLink = vi.fn();
vi.mock('@/api/posts', () => ({
  postsApi: {
    create: (...a: unknown[]) => create(...a),
    addLink: (...a: unknown[]) => addLink(...a),
    addFile: vi.fn(), update: vi.fn(), removeAttachment: vi.fn(),
  },
  attachmentHref: () => '#',
}));

function renderComposer() {
  const client = new QueryClient();
  const onClose = vi.fn();
  render(<QueryClientProvider client={client}><PostComposer open onClose={onClose} courseId={5} /></QueryClientProvider>);
  return { onClose };
}

describe('PostComposer', () => {
  beforeEach(() => { create.mockReset(); addLink.mockReset(); });

  it('requires a due date for "to read" materials', async () => {
    renderComposer();
    await userEvent.click(screen.getByLabelText('Material'));
    await userEvent.type(screen.getByLabelText('Title'), 'Chapter 1');
    await userEvent.click(screen.getByLabelText(/Students must read this/));
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByText('Choose a due date.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects non-http links before they reach the server', async () => {
    renderComposer();
    await userEvent.type(screen.getByLabelText('Link URL'), 'javascript:alert(1)');
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(screen.getByText('Enter a full http:// or https:// link.')).toBeInTheDocument();
  });

  it('sends Manila times as +08:00 and uploads links after creating the post', async () => {
    create.mockResolvedValue({ id: 9, is_scheduled: false });
    addLink.mockResolvedValue({});
    const { onClose } = renderComposer();
    await userEvent.click(screen.getByLabelText('Material'));
    await userEvent.type(screen.getByLabelText('Title'), 'Chapter 1');
    await userEvent.click(screen.getByLabelText(/Students must read this/));
    const due = screen.getByLabelText('Due (Philippine time)');
    await userEvent.type(due, '2027-02-03T17:00');
    await userEvent.type(screen.getByLabelText('Link URL'), 'https://example.com/ch1');
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(5, expect.objectContaining({
      type: 'material', title: 'Chapter 1', to_read: true, due_at: '2027-02-03T17:00:00+08:00',
    }));
    expect(addLink).toHaveBeenCalledWith(9, 'https://example.com/ch1', undefined);
  });
});
