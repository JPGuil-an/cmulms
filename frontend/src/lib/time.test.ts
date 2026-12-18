import { formatDateTime, formatRemaining, relativeTime } from './time';

describe('time helpers', () => {
  it('formats in Asia/Manila regardless of device timezone', () => {
    // 2027-01-15 16:30 UTC = 2027-01-16 00:30 in Manila
    expect(formatDateTime('2027-01-15T16:30:00Z')).toMatch(/Jan 16, 2027/);
  });

  it('formats countdowns', () => {
    expect(formatRemaining(0)).toBe('0s');
    expect(formatRemaining(65_000)).toBe('1m 05s');
    expect(formatRemaining(3 * 3600_000 + 12 * 60_000)).toBe('3h 12m');
    expect(formatRemaining(2 * 86400_000 + 4 * 3600_000)).toBe('2d 4h');
  });

  it('describes relative times against a given now', () => {
    const now = Date.parse('2027-01-15T10:00:00Z');
    expect(relativeTime(null, now)).toBe('never');
    expect(relativeTime('2027-01-15T09:57:00Z', now)).toBe('3 minutes ago');
    expect(relativeTime('2027-01-17T10:00:00Z', now)).toBe('in 2 days');
  });
});
