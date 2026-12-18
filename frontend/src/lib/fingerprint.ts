/**
 * A device fingerprint: a hash of ordinary browser settings (user agent, languages, screen,
 * time zone, CPU count). Used only to notice that an attempt moved to a different device. It is
 * not a tracking identifier: it is never stored outside the attempt, uses no canvas or audio
 * tricks, and two identical school PCs will produce the same value.
 */
let cached: Promise<string> | null = null;

export function deviceFingerprint(): Promise<string> {
  cached ??= compute();
  return cached;
}

async function compute(): Promise<string> {
  const n = navigator as Navigator & { deviceMemory?: number };
  const parts = JSON.stringify([
    n.userAgent, n.languages?.join(',') ?? n.language, n.platform, n.hardwareConcurrency ?? null, n.deviceMemory ?? null,
    n.maxTouchPoints ?? 0, screen.width, screen.height, screen.colorDepth, window.devicePixelRatio,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ]);
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts));
    return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // crypto.subtle needs HTTPS; fall back to FNV-1a so the check still works on plain HTTP.
    let h = 0x811c9dc5;
    for (let i = 0; i < parts.length; i++) h = Math.imul(h ^ parts.charCodeAt(i), 0x01000193) >>> 0;
    return `fnv-${h.toString(16)}`;
  }
}

/** Same rule as the server's desktop-only check. Spoofable; a convenience, not a guarantee. */
export const isMobileDevice = () => /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
