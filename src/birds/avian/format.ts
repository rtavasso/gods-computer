// Number and time formatting for Avian. Social-app style: counts are
// truncated, never rounded up (1,299 followers reads 1.2k, not 1.3k).

function trimZero(s: string): string {
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}

function truncTo(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.floor(n * f + 1e-9) / f;
}

/** 999 → "999", 1234 → "1.2k", 34567 → "34.5k", 180000 → "180k", 1250000 → "1.2M". */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const neg = n < 0;
  const a = Math.floor(Math.abs(n));
  let s: string;
  if (a < 1000) s = String(a);
  else if (a < 100_000) s = trimZero(truncTo(a / 1000, 1).toFixed(1)) + 'k';
  else if (a < 1_000_000) s = String(Math.floor(a / 1000)) + 'k';
  else if (a < 100_000_000) s = trimZero(truncTo(a / 1_000_000, 1).toFixed(1)) + 'M';
  else if (a < 1_000_000_000) s = String(Math.floor(a / 1_000_000)) + 'M';
  else s = trimZero(truncTo(a / 1_000_000_000, 1).toFixed(1)) + 'B';
  return neg ? '−' + s : s;
}

/** 1250 → "1,250". */
export function grouped(n: number): string {
  const a = Math.floor(Math.abs(n));
  const s = String(a).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return n < 0 ? '−' + s : s;
}

/** 1250 → "$1,250"; a million and up shortens: "$1.2M". */
export function money(n: number): string {
  if (!Number.isFinite(n)) return '$0';
  const a = Math.abs(n);
  const body = a >= 1_000_000 ? compact(a) : grouped(a);
  return (n < 0 ? '−$' : '$') + body;
}

/** "+34", "+1.2k", "−3". */
export function signed(n: number): string {
  const a = Math.floor(Math.abs(n));
  return (n < 0 ? '−' : '+') + compact(a);
}

/** Seconds left as "4:05" (or "1:02:05"); never negative. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const rr = String(r).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${rr}`;
  return `${m}:${rr}`;
}

/** Age in seconds as "now", "12s", "4m", "2h", "3d", "5w". */
export function ago(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 10) return 'now';
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / (86400 * 7))}w`;
}

/** Seconds since midnight as a 12-hour clock, "7:42". */
export function clock12(secondsOfDay: number): string {
  const s = ((Math.floor(secondsOfDay) % 86400) + 86400) % 86400;
  const h24 = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${String(m).padStart(2, '0')}`;
}

/** Seconds since midnight as "7:42 AM". */
export function clockAmPm(secondsOfDay: number): string {
  const s = ((Math.floor(secondsOfDay) % 86400) + 86400) % 86400;
  return `${clock12(s)} ${s < 43200 ? 'AM' : 'PM'}`;
}

/** A day relative to today: "Today", "Yesterday", "3 days ago". */
export function dayLabel(today: number, day: number): string {
  const d = today - day;
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  return `${d} days ago`;
}

/**
 * How old something is, in the game's own days and hours when both ends have
 * them ("now", "3h", "Yesterday", "4d"); otherwise from sim seconds.
 */
export function gameAgo(now: { day?: number; timeOfDay?: number }, then: { day?: number; clock?: number }, fallbackSeconds: number): string {
  if (now.day === undefined || then.day === undefined) return ago(fallbackSeconds);
  const d = now.day - then.day;
  if (d <= 0) {
    if (now.timeOfDay === undefined || then.clock === undefined) return 'Today';
    return ago(Math.max(0, now.timeOfDay - then.clock));
  }
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d}d`;
  return `${Math.floor(d / 7)}w`;
}

/** When a photo was taken: "Today, 7:42 AM", "Yesterday, 6:10 PM", or "4m ago" without game time. */
export function takenLabel(now: { day?: number; timeOfDay?: number }, then: { day?: number; clock?: number }, fallbackSeconds: number): string {
  if (now.day === undefined || then.day === undefined || then.clock === undefined) {
    const a = ago(fallbackSeconds);
    return a === 'now' ? 'Just now' : `${a} ago`;
  }
  const d = now.day - then.day;
  const day = d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
  return `${day}, ${clockAmPm(then.clock)}`;
}

/** Plural helper: plural(1, 'photo') → "1 photo", plural(3, 'photo') → "3 photos". */
export function plural(n: number, word: string, many?: string): string {
  return `${grouped(n)} ${n === 1 ? word : (many ?? word + 's')}`;
}

/** Typographer's quotes for display: "like this" becomes “like this”. */
export function curlyQuotes(s: string): string {
  return s.replace(/"([^"]*)"/g, '\u201c$1\u201d').replace(/(\w)'(\w)/g, '$1\u2019$2');
}
