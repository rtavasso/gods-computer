// Numbers on the field: plain numbers (the field's values stay well inside
// float range), short enough to read at a glance on a phone.
const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

/** 3.4, 42, 1,250, 12.5K, 3.40M … */
export function fmt(n: number): string {
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '0';
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a < 0.05) return '0';
  if (a < 10) {
    const s = (Math.floor(a * 10) / 10).toFixed(1);
    return sign + (s.endsWith('.0') && a >= 1 ? s.slice(0, -2) : s);
  }
  if (a < 10_000) return sign + Math.floor(a).toLocaleString('en-US');
  const tier = Math.min(SUFFIXES.length - 1, Math.floor(Math.log10(a) / 3));
  const v = a / 1000 ** tier;
  const digits = v < 10 ? 2 : v < 100 ? 1 : 0;
  return sign + v.toFixed(digits) + SUFFIXES[tier];
}

/** "2.5/s" */
export function fmtRate(n: number): string {
  return `${fmt(n)}/s`;
}
