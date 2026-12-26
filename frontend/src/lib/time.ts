export const TIMEZONE = 'Asia/Manila';

const dt = new Intl.DateTimeFormat('en-PH', {
  timeZone: TIMEZONE, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const d = new Intl.DateTimeFormat('en-PH', { timeZone: TIMEZONE, year: 'numeric', month: 'short', day: 'numeric' });

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dt.format(new Date(iso)) : '—';
}

const day = new Intl.DateTimeFormat('en-PH', { timeZone: TIMEZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const tm = new Intl.DateTimeFormat('en-PH', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false });

/** "Monday, 1 February 2027" in Manila time, for timeline date headings. */
export function formatDayHeading(iso: string): string {
  return day.format(new Date(iso));
}

/** "09:30" in Manila time. */
export function formatTime(iso: string): string {
  return tm.format(new Date(iso));
}

export function formatDate(iso: string | null | undefined): string {
  return iso ? d.format(new Date(iso)) : '—';
}

/** "3 minutes ago", "in 2 days". `nowMs` should come from the server clock. */
export function relativeTime(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return 'never';
  const diff = new Date(iso).getTime() - nowMs;
  const abs = Math.abs(diff);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400_000], ['hour', 3_600_000], ['minute', 60_000],
  ];
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, ms] of units) {
    if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return 'just now';
}

/** Countdown text from milliseconds remaining: "2d 4h", "3h 12m", "4m 05s". */
export function formatRemaining(ms: number): string {
  if (ms <= 0) return '0s';
  const s = Math.floor(ms / 1000);
  const days = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (days > 0) return `${days}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

/**
 * <input type="datetime-local"> values are wall-clock times without a zone. The LMS runs on
 * Philippine time (UTC+8, no DST), so we read and write them as Asia/Manila regardless of the
 * device's own timezone setting.
 */
export function manilaInputToIso(value: string): string | null {
  if (!value) return null;
  return `${value.length === 16 ? `${value}:00` : value}+08:00`;
}

export function isoToManilaInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** "2 days 4 hours left" style text for screen readers and labels. */
export function remainingLabel(ms: number): string {
  if (ms <= 0) return 'past due';
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (days > 0) return `${plural(days, 'day')} ${plural(hours, 'hour')} left`;
  if (hours > 0) return `${plural(hours, 'hour')} ${plural(mins, 'minute')} left`;
  return `${plural(Math.max(1, mins), 'minute')} left`;
}
