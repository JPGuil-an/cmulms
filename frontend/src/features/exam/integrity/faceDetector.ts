/**
 * Local face counting with MediaPipe Face Detector. The model runs inside this browser on the
 * live <video> element; nothing about the picture leaves the device. Only the number of faces
 * is returned to the caller, which turns long stretches of 0 or 2+ faces into events.
 */
export interface FaceCounter {
  count(video: HTMLVideoElement, timestampMs: number): number;
  close(): void;
}

const WASM_BASE = '/mediapipe/wasm';
const MODEL_URL = import.meta.env.VITE_FACE_MODEL_URL ?? '/mediapipe/blaze_face_short_range.tflite';

export async function loadFaceCounter(): Promise<FaceCounter> {
  const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
  const detector = await FaceDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.5,
  });
  return {
    count: (video, ts) => detector.detectForVideo(video, ts).detections.length,
    close: () => detector.close(),
  };
}
