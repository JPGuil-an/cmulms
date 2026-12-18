import { useEffect, useRef, useState } from 'react';
import { quizApi } from '@/api/quizzes';
import type { Disclosure } from '@/api/types';
import { cx } from '@/components/ui';
import { isMobileDevice } from '@/lib/fingerprint';
import { fullscreenSupported } from './integrity/useFullscreen';

type Status = 'checking' | 'pass' | 'fail' | 'warn';
interface Check { key: string; label: string; status: Status; detail: string }

/**
 * Before starting: browser support, connection, and (only if the quiz needs it) camera
 * permission with a preview the student can see. The preview stream is stopped before the exam
 * opens its own.
 */
export function SystemCheck({ quizId, settings, onReady }: { quizId: number; settings: Disclosure['quiz']; onReady: (ok: boolean) => void }) {
  const [checks, setChecks] = useState<Check[]>([]);
  const [run, setRun] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    const set = (c: Check) => !cancelled && setChecks((all) => [...all.filter((x) => x.key !== c.key), c]);

    const support: string[] = [];
    if (typeof fetch === 'undefined' || typeof localStorage === 'undefined') support.push('saving answers');
    if (settings.camera_required && !navigator.mediaDevices?.getUserMedia) support.push('camera access');
    if (settings.fullscreen_required && !fullscreenSupported()) support.push('full screen');
    set({ key: 'browser', label: 'Browser', status: support.length ? 'fail' : 'pass',
      detail: support.length ? `This browser does not support ${support.join(', ')}. Use a recent Chrome, Edge or Firefox on a computer.` : 'Supported.' });

    if (settings.desktop_only) {
      const mobile = isMobileDevice();
      set({ key: 'device', label: 'Device', status: mobile ? 'fail' : 'pass',
        detail: mobile ? 'This quiz must be taken on a desktop or laptop computer.' : 'Desktop or laptop.' });
    }

    set({ key: 'network', label: 'Connection', status: 'checking', detail: 'Contacting the server…' });
    const t0 = performance.now();
    quizApi.disclosure(quizId).then(() => {
      const ms = Math.round(performance.now() - t0);
      set({ key: 'network', label: 'Connection', status: ms > 3000 ? 'warn' : 'pass',
        detail: ms > 3000 ? `Slow (${ms} ms). Answers are kept on this device if the connection drops.` : `OK (${ms} ms).` });
    }).catch(() => set({ key: 'network', label: 'Connection', status: 'fail', detail: 'Cannot reach the server. Check your connection and try again.' }));

    if (settings.camera_required && navigator.mediaDevices?.getUserMedia) {
      set({ key: 'camera', label: 'Camera', status: 'checking', detail: 'Allow camera access when your browser asks.' });
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }).then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        if (videoRef.current) { videoRef.current.srcObject = s; void videoRef.current.play().catch(() => undefined); }
        set({ key: 'camera', label: 'Camera', status: 'pass', detail: 'Working. Check that your face is visible in the preview.' });
      }).catch((e: unknown) => {
        const denied = e instanceof DOMException && e.name === 'NotAllowedError';
        set({ key: 'camera', label: 'Camera', status: 'fail', detail: denied
          ? 'Camera access was blocked. Allow it in your browser settings (camera icon in the address bar), then check again.'
          : 'No camera found, or another app is using it.' });
      });
    }
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [quizId, settings, run]);

  const order = ['browser', 'device', 'network', 'camera'];
  const sorted = [...checks].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const ok = sorted.length > 0 && sorted.every((c) => c.status === 'pass' || c.status === 'warn');
  useEffect(() => ready.current(ok), [ok]);

  return (
    <section aria-labelledby="syscheck" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="syscheck" className="font-semibold">System check</h2>
        <button type="button" className="text-sm text-brand-700 underline" onClick={() => { setChecks([]); setRun((n) => n + 1); }}>Check again</button>
      </div>
      <ul className="space-y-2" aria-live="polite">
        {sorted.map((c) => (
          <li key={c.key} className="flex items-start gap-2 text-sm">
            <span aria-hidden="true" className={cx('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white',
              c.status === 'pass' ? 'bg-green-600' : c.status === 'fail' ? 'bg-red-600' : c.status === 'warn' ? 'bg-amber-500' : 'bg-slate-400')}>
              {c.status === 'pass' ? '✓' : c.status === 'fail' ? '!' : c.status === 'warn' ? '!' : '…'}
            </span>
            <span><span className="font-medium">{c.label}:</span> <span className="sr-only">{c.status}. </span>{c.detail}</span>
          </li>
        ))}
      </ul>
      {settings.camera_required && (
        <video ref={videoRef} autoPlay playsInline muted aria-label="Camera preview, shown only to you"
          className="aspect-[4/3] w-48 -scale-x-100 rounded-md bg-slate-800 object-cover" />
      )}
    </section>
  );
}
