import { serverNow, useServerClockStore } from './serverClock';

describe('server clock', () => {
  it('uses the server offset, not the device clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-15T10:00:00Z'));
    // Device clock is 5 minutes slow compared with the server.
    useServerClockStore.getState().sync('2027-01-15T10:05:00Z');
    expect(new Date(serverNow()).toISOString()).toBe('2027-01-15T10:05:00.000Z');
    vi.advanceTimersByTime(60_000);
    expect(new Date(serverNow()).toISOString()).toBe('2027-01-15T10:06:00.000Z');
    vi.useRealTimers();
  });
});
