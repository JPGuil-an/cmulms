// Downloads MediaPipe's BlazeFace short-range model (about 230 kB) into public/mediapipe so the
// exam serves it from its own origin. Run once: npm run fetch-face-model
import { mkdir, writeFile } from 'node:fs/promises';

const url = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
const dest = new URL('../public/mediapipe/blaze_face_short_range.tflite', import.meta.url);

const res = await fetch(url);
if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
const bytes = new Uint8Array(await res.arrayBuffer());
await mkdir(new URL('.', dest), { recursive: true });
await writeFile(dest, bytes);
console.log(`Saved ${bytes.length} bytes to public/mediapipe/blaze_face_short_range.tflite`);
