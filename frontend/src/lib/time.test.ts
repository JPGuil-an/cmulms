import { formatDateTime, formatRemaining, isoToManilaInput, manilaInputToIso, relativeTime, remainingLabel } from './time';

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

describe('Manila datetime inputs', () => {
  it('treats datetime-local values as Philippine time', () => {
    expect(manilaInputToIso('2027-02-01T08:30')).toBe('2027-02-01T08:30:00+08:00');
    expect(manilaInputToIso('')).toBeNull();
  });

  it('round-trips ISO values into Manila wall-clock time', () => {
    expect(isoToManilaInput('2027-02-01T00:30:00Z')).toBe('2027-02-01T08:30');
    expect(isoToManilaInput('2027-01-31T20:15:00Z')).toBe('2027-02-01T04:15');
    expect(isoToManilaInput(null)).toBe('');
    expect(isoToManilaInput(manilaInputToIso('2027-12-31T23:59'))).toBe('2027-12-31T23:59');
  });

  it('describes time remaining in words', () => {
    expect(remainingLabel(2 * 86_400_000 + 3_600_000)).toBe('2 days 1 hour left');
    expect(remainingLabel(90 * 60_000)).toBe('1 hour 30 minutes left');
    expect(remainingLabel(20_000)).toBe('1 minute left');
    expect(remainingLabel(-1)).toBe('past due');
  });
});
