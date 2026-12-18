import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { loadFaceCounter, type FaceCounter } from './faceDetector';
import type { LogEvent } from './useEventLog';

export type CameraState = 'off' | 'starting' | 'on' | 'lost' | 'denied' | 'unsupported';
export type FaceState = 'checking' | 'ok' | 'none' | 'multiple' | 'unavailable';

const CHECK_MS = 1000;
const MISSING_AFTER_MS = 3000; // a glance away is not an event
const MULTIPLE_AFTER_MS = 2000;

/**
 * The exam camera. The stream goes to a visible <video> element only. Every second the local
 * face detector counts faces in the current frame; a stretch with no face (or with several)
 * becomes ONE event with its start time and duration. No frame, image or recording is made or
 * sent anywhere: the only output of this hook is event names, times and durations.
 */
export function useCameraFaceEvents(enabled: boolean, videoRef: RefObject<HTMLVideoElement | null>, log: LogEvent,
  load: () => Promise<FaceCounter> = loadFaceCounter) {
  const [camera, setCamera] = useState<CameraState>('off');
  const [face, setFace] = useState<FaceState>('checking');
  const stream = useRef<MediaStream | null>(null);
  const lostAt = useRef<number | null>(null);
  const episode = useRef<{ kind: 'face_missing' | 'multiple_faces'; since: number; reported: boolean } | null>(null);
  const logRef = useRef(log);
  logRef.current = log;

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [videoRef]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setCamera('unsupported'); return; }
    setCamera('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      stop();
      stream.current = s;
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play().catch(() => undefined);
      }
      s.getVideoTracks().forEach((t) => {
        t.onended = () => { // unplugged, turned off, or permission revoked
          lostAt.current = Date.now();
          setCamera('lost');
          logRef.current('camera_off');
        };
      });
      if (lostAt.current !== null) {
        logRef.current('camera_restored', { duration_ms: Date.now() - lostAt.current });
        lostAt.current = null;
      }
      setCamera('on');
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      if (lostAt.current === null) {
        lostAt.current = Date.now();
        logRef.current('camera_off', { meta: { reason: denied ? 'permission' : 'unavailable' } });
      }
      setCamera(denied ? 'denied' : 'lost');
    }
  }, [stop, videoRef]);

  // Camera on for the whole exam when required; off when the exam screen goes away.
  useEffect(() => {
    if (!enabled) return;
    void start();
    return () => {
      stop();
      if (lostAt.current !== null) {
        logRef.current('camera_restored', { duration_ms: Date.now() - lostAt.current, meta: { reason: 'exam_ended' } });
        lostAt.current = null;
      }
    };
  }, [enabled, start, stop]);

  // Local face counting while the camera is on.
  useEffect(() => {
    if (!enabled || camera !== 'on') return;
    let counter: FaceCounter | null = null;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const close = (now: number) => {
      const ep = episode.current;
      if (ep?.reported) logRef.current(ep.kind, { at: ep.since, duration_ms: now - ep.since });
      episode.current = null;
    };
    const check = () => {
      const v = videoRef.current;
      if (!counter || !v || v.readyState < 2) return;
      const now = Date.now();
      let n: number;
      try { n = counter.count(v, performance.now()); } catch { return; }
      const kind = n === 0 ? 'face_missing' : n > 1 ? 'multiple_faces' : null;
      if (kind !== episode.current?.kind) {
        close(now);
        if (kind) episode.current = { kind, since: now, reported: false };
      }
      const ep = episode.current;
      if (ep && !ep.reported && now - ep.since >= (ep.kind === 'face_missing' ? MISSING_AFTER_MS : MULTIPLE_AFTER_MS)) ep.reported = true;
      setFace(!ep || !ep.reported ? 'ok' : ep.kind === 'face_missing' ? 'none' : 'multiple');
    };

    load().then((c) => {
      if (cancelled) { c.close(); return; }
      counter = c;
      timer = setInterval(check, CHECK_MS);
    }).catch(() => !cancelled && setFace('unavailable'));

    return () => {
      cancelled = true;
      clearInterval(timer);
      close(Date.now());
      counter?.close();
    };
  }, [enabled, camera, load, videoRef]);

  return { camera, face, retry: start };
}
