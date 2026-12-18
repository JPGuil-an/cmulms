import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { attendanceApi } from '@/api/attendance';
import { ApiError } from '@/api/client';
import type { AttendanceRecord, AttendanceSession } from '@/api/types';
import { Alert, Button } from '@/components/ui';
import { useServerClock } from '@/hooks/useServerClock';
import { formatRemaining } from '@/lib/time';
import type { CaptureGrant } from './CodeGate';

const MAX_SIDE = 1280;

type CamState = 'starting' | 'live' | 'error';

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was blocked. Allow camera access for this site in your browser settings, then press Try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device.';
  if (name === 'NotReadableError') return 'Your camera is being used by another app. Close it, then press Try again.';
  return 'The camera could not be started.';
}

/**
 * Step 2 of check-in: a live front-camera preview. Pressing "Take photo" copies one frame to a
 * canvas; only that single still is uploaded, and only when the student presses Submit.
 * There is deliberately no file input: gallery uploads are not accepted.
 */
export function LiveCapture({ session, grant, onDone, onExpired }: {
  session: AttendanceSession; grant: CaptureGrant; onDone: (r: AttendanceRecord) => void; onExpired: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<CamState>('starting');
  const [camError, setCamError] = useState('');
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const now = useServerClock(1000);
  const left = new Date(grant.expires_at).getTime() - now;

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    setCam('starting');
    stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCam('error');
      setCamError('This browser cannot use the camera here. Use an up-to-date Chrome, Edge, Firefox or Safari, on a secure (https) connection.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await Promise.resolve(videoRef.current.play()).catch(() => undefined);
      }
      setCam('live');
    } catch (e) {
      setCam('error');
      setCamError(cameraError(e));
    }
  }, [stop]);

  useEffect(() => {
    void start();
    return stop; // the camera is switched off as soon as this screen goes away
  }, [start, stop]);

  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const take = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext('2d')!;
    // Mirror, so the photo looks exactly like the preview the student saw.
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && setShot({ blob, url: URL.createObjectURL(blob) }), 'image/jpeg', 0.85);
  };

  const submit = useMutation({
    mutationFn: () => attendanceApi.submit(session.id, grant.token, shot!.blob),
    onSuccess: (r) => {
      stop();
      onDone(r);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.errors.token) onExpired();
    },
  });
  const submitError = submit.error instanceof ApiError ? (submit.error.errors.photo?.[0] ?? submit.error.message) : submit.error ? 'Upload failed. Check your connection and try again.' : null;

  if (left <= 0 && !submit.isPending) {
    return (
      <Alert tone="warning" title="Time ran out">
        <p>For security, a check-in must be finished within a few minutes of entering the code.</p>
        <Button className="mt-3" onClick={onExpired}>Start again</Button>
      </Alert>
    );
  }

  return (
    <div className="max-w-xl space-y-4">
      <div className="relative overflow-hidden rounded-lg bg-slate-900" style={{ aspectRatio: '4 / 3' }}>
        <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview"
          className={shot ? 'hidden' : 'h-full w-full -scale-x-100 object-cover'} />
        {shot && <img src={shot.url} alt="The photo you took" className="h-full w-full object-cover" />}
        {cam === 'live' && !shot && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
            <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" /> Camera on
          </span>
        )}
        {cam === 'starting' && <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">Starting camera…</p>}
      </div>

      {cam === 'error' && (
        <Alert title="Camera problem">
          <p>{camError}</p>
          <p className="mt-1">If your camera does not work, tell your teacher. They can mark your attendance.</p>
          <Button className="mt-3" variant="secondary" onClick={() => void start()}>Try again</Button>
        </Alert>
      )}
      {submitError && <Alert>{submitError}</Alert>}

      <div className="flex flex-wrap items-center gap-3">
        {!shot ? (
          <Button onClick={take} disabled={cam !== 'live'}>Take photo</Button>
        ) : (
          <>
            <Button onClick={() => submit.mutate()} loading={submit.isPending}>Submit check-in</Button>
            <Button variant="secondary" onClick={() => setShot(null)} disabled={submit.isPending}>Retake</Button>
          </>
        )}
        <span className="text-sm tabular-nums text-slate-600">Finish within {formatRemaining(Math.max(0, left))}</span>
      </div>

      <p className="text-xs text-slate-500">
        Your camera is used only on this screen, and switches off when you leave it. Nothing is sent until you press
        Submit: then only this one photo is sent, for your teacher to confirm your attendance. Your check-in time is taken
        from the server clock. Photos are deleted automatically at the end of the semester.
      </p>
    </div>
  );
}
