/**
 * Guard (SPEC Part B, Phase 5): the exam feature must contain no code path that records, captures
 * or uploads camera frames. The camera picture may only go to a <video> element. This reads the
 * source of every exam file, so a new file cannot slip past it.
 */
const sources = import.meta.glob(['/src/features/exam/**/*.{ts,tsx}', '!/src/features/exam/**/*.test.{ts,tsx}'],
  { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const FORBIDDEN: [RegExp, string][] = [
  [/MediaRecorder/, 'MediaRecorder (recording)'],
  [/ImageCapture/, 'ImageCapture (photo capture)'],
  [/\.toBlob\s*\(/, 'canvas.toBlob (frame export)'],
  [/\.toDataURL\s*\(/, 'canvas.toDataURL (frame export)'],
  [/captureStream\s*\(/, 'captureStream'],
  [/getImageData\s*\(/, 'getImageData (reading pixels)'],
  [/<canvas|createElement\(\s*['"]canvas|OffscreenCanvas/, 'a canvas'],
  [/new\s+Blob\s*\(|FormData/, 'building a file upload'],
  [/getDisplayMedia/, 'screen capture'],
];

describe('exam feature: no recording or upload of camera frames', () => {
  it('covers the exam source files', () => {
    const names = Object.keys(sources);
    expect(names.length).toBeGreaterThan(8);
    expect(names.some((n) => n.endsWith('useCameraFaceEvents.ts'))).toBe(true);
    expect(names.some((n) => n.endsWith('CameraTile.tsx'))).toBe(true);
  });

  it.each(FORBIDDEN)('never uses %s', (pattern, what) => {
    const offenders = Object.entries(sources).filter(([, src]) => pattern.test(src)).map(([file]) => file);
    expect(offenders, `${what} found in the exam feature`).toEqual([]);
  });

  it('only gives the camera stream to a <video> element', () => {
    const camera = Object.entries(sources).filter(([, src]) => /getUserMedia/.test(src));
    for (const [, src] of camera) {
      const uses = [...src.matchAll(/(\w+(?:\.\w+)*)\.srcObject\s*=/g)].map((m) => m[1]);
      expect(uses.every((u) => /video/i.test(u))).toBe(true);
    }
  });
});
