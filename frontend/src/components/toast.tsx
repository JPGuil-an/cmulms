import { create } from 'zustand';

interface Toast { id: number; tone: 'success' | 'error' | 'info'; text: string }
interface ToastState { toasts: Toast[]; push: (tone: Toast['tone'], text: string) => void; dismiss: (id: number) => void }

let seq = 0;
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (tone, text) => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts, { id, tone, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 5000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (t: string) => useToasts.getState().push('success', t),
  error: (t: string) => useToasts.getState().push('error', t),
  info: (t: string) => useToasts.getState().push('info', t),
};

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  const tone = { success: 'bg-green-700', error: 'bg-red-700', info: 'bg-slate-800' };
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={`pointer-events-auto flex items-start justify-between gap-3 rounded-md px-4 py-3 text-sm text-white shadow-lg ${tone[t.tone]}`}>
          <span>{t.text}</span>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="opacity-75 hover:opacity-100">✕</button>
        </div>
      ))}
    </div>
  );
}
