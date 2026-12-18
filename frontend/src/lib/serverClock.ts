import { create } from 'zustand';

/**
 * The server clock is the only time source. We keep the offset between the server and
 * this device, so countdowns use serverNow() = Date.now() + offset.
 */
interface ClockState { offsetMs: number; sync: (serverNowIso: string, requestStartedMs?: number) => void }

export const useServerClockStore = create<ClockState>((set) => ({
  offsetMs: 0,
  sync: (serverNowIso, requestStartedMs) => {
    const now = Date.now();
    // Assume the server stamped the response halfway through the round trip.
    const local = requestStartedMs ? (requestStartedMs + now) / 2 : now;
    set({ offsetMs: new Date(serverNowIso).getTime() - local });
  },
}));

export const serverNow = () => Date.now() + useServerClockStore.getState().offsetMs;
