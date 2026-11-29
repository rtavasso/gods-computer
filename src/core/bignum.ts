// Big numbers for every currency and total. Idle numbers outgrow a JS double
// (1.8e308), so all economy values are break_eternity Decimals. Values that
// stay small by design (levels, positions inside a line, constants) stay plain
// numbers for speed.
import Decimal, { type DecimalSource } from 'break_eternity.js';

export { Decimal };
export type { DecimalSource };

export const ZERO = (): Decimal => new Decimal(0);
export const big = (v: DecimalSource): Decimal => new Decimal(v);

/** Save-safe string form. Round-trips exactly through `fromSaved`. */
export function toSaved(d: Decimal): string {
  return d.toString();
}

export function fromSaved(s: unknown): Decimal {
  if (typeof s === 'number' || typeof s === 'string') {
    const d = new Decimal(s);
    if (Number.isNaN(d.sign) || Number.isNaN(d.layer) || Number.isNaN(d.mag)) return new Decimal(0);
    return d;
  }
  return new Decimal(0);
}

/** Never let a currency go below zero (floating error or a bad action). */
export function clampNonNegative(d: Decimal): Decimal {
  return d.lt(0) ? new Decimal(0) : d;
}

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

export interface FormatOptions {
  /** Significant digits for abbreviated numbers. Default 3. */
  digits?: number;
  /** Show decimals for small numbers (rates). Default false. */
  fraction?: boolean;
}

/**
 * Player-facing number format.
 *  0 – 999,999      grouped integers ("12,345"), or one decimal with `fraction`
 *  1e6 – 1e36       suffixes ("1.23M", "45.6Qa")
 *  1e36 – 1e1e9     scientific ("1.23e45", "1e1,000,000")
 *  beyond           tower notation ("e10B" = 1e(1e10), "ee10B")
 */
export function format(value: DecimalSource, opts: FormatOptions = {}): string {
  const digits = opts.digits ?? 3;
  const d = new Decimal(value);
  if (Number.isNaN(d.mag)) return 'NaN';
  if (d.lt(0)) return '-' + format(d.neg(), opts);
  if (d.layer === 0 || d.lt('1e15')) {
    const n = d.toNumber();
    if (n < 1e6) {
      if (opts.fraction && n < 1000 && n !== Math.floor(n)) {
        return n < 10 ? trimZeros(n.toFixed(2)) : trimZeros(n.toFixed(1));
      }
      return Math.floor(n).toLocaleString('en-US');
    }
  }
  // Nudge up by a hair so 1.5e400 (stored as 1.4999…) shows as 1.5, then
  // renormalise in case the nudge (or log10 rounding) crossed a power of ten.
  let e = d.log10().floor().toNumber();
  if (e < 1e9) {
    let mantissa = d.div(Decimal.pow(10, e)).toNumber() * (1 + 1e-12);
    if (mantissa >= 10) {
      mantissa /= 10;
      e += 1;
    } else if (mantissa < 1) {
      mantissa *= 10;
      e -= 1;
    }
    if (e < 36) {
      const tier = Math.floor(e / 3);
      return toSig(mantissa * 10 ** (e - tier * 3), digits) + SUFFIXES[tier];
    }
    return toSig(mantissa, digits) + 'e' + e.toLocaleString('en-US');
  }
  // Tower: the exponent itself is huge, so show e<exponent>: "e10B", "ee1.2M".
  return 'e' + format(d.log10(), { digits });
}

function toSig(n: number, digits: number): string {
  // 1.23, 12.3, 123: keep `digits` significant figures, never round up into 1000.
  const intDigits = n >= 100 ? 3 : n >= 10 ? 2 : 1;
  const decimals = Math.max(0, digits - intDigits);
  const factor = 10 ** decimals;
  const floored = Math.floor(n * factor) / factor;
  return trimZeros(floored.toFixed(decimals));
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** Seconds as "45s", "3m 20s", "2h 5m", "3d 4h". */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '∞';
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}
