import type { RefObject } from 'react';
import { cx } from '@/components/ui';
import type { CameraState, FaceState } from './useCameraFaceEvents';

const STATUS: Record<string, [string, string]> = {
  ok: ['bg-green-500', 'Face visible'],
  none: ['bg-amber-500', 'No face visible'],
  multiple: ['bg-amber-500', 'More than one face'],
  checking: ['bg-slate-400', 'Starting face check…'],
  unavailable: ['bg-slate-400', 'Face check unavailable'],
  off: ['bg-red-500', 'Camera off'],
};

/**
 * Always visible while the exam runs and cannot be closed. The <video> element is the only place
 * the camera picture goes: it is not drawn to a canvas, captured, recorded or uploaded.
 */
export function CameraTile({ videoRef, camera, face }: { videoRef: RefObject<HTMLVideoElement>; camera: CameraState; face: FaceState }) {
  const key = camera === 'on' ? face : camera === 'starting' ? 'checking' : 'off';
  const [dot, text] = STATUS[key];
  return (
    <aside aria-label="Your camera" className="fixed bottom-4 right-4 z-50 w-44 overflow-hidden rounded-lg bg-slate-900 text-white shadow-xl ring-1 ring-black/20 sm:w-52">
      <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview, shown only to you"
        className="aspect-[4/3] w-full -scale-x-100 bg-slate-800 object-cover" />
      <div className="space-y-0.5 px-2.5 py-1.5 text-xs">
        <p className="flex items-center gap-1.5 font-medium" role="status" aria-live="polite">
          <span className={cx('h-2 w-2 shrink-0 rounded-full', dot)} aria-hidden="true" />{text}
        </p>
        <p className="text-slate-300">Camera on. Video stays on this device and is not recorded.</p>
      </div>
    </aside>
  );
}
