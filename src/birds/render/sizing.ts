// Sizing rules for the sketch renderer, kept pure so they can be tested in node.

/** Is this a phone-sized window (short side under 600 CSS px)? */
export function isPhoneSized(cssW: number, cssH: number): boolean {
  return Math.min(cssW, cssH) < 600;
}

/**
 * The device pixel ratio the renderer draws at: the window's own, capped at
 * about 2 on desktop and 1.5 on phones (a phone's 3x screen would cost four
 * times the fill for strokes nobody can see), and never below 1 unless the
 * cap itself is (a test's quick, rough draw).
 */
export function cappedDpr(dpr: number, cssW: number, cssH: number, maxDesktop = 2, maxPhone = 1.5): number {
  const cap = isPhoneSized(cssW, cssH) ? maxPhone : maxDesktop;
  if (!Number.isFinite(dpr) || dpr <= 0) return 1;
  return Math.min(cap, Math.max(1, dpr));
}

/** Device pixels for a CSS size at a ratio, at least 1 each way. */
export function devicePixels(cssW: number, cssH: number, dpr: number): { w: number; h: number } {
  return { w: Math.max(1, Math.round(cssW * dpr)), h: Math.max(1, Math.round(cssH * dpr)) };
}

/**
 * How many device pixels stand for one CSS pixel of pencil, for stroke
 * spacing and widths. Strokes get a little finer (relative to CSS pixels) on
 * dense screens, as a sharper pencil would, but not fully: the look is the
 * same drawing on every screen.
 */
export function strokePixelScale(dpr: number): number {
  return Math.pow(Math.max(1, dpr), 0.75);
}

/**
 * The size of the paper's grain on screen: one texel of the 512 tooth tile
 * spans this many device pixels (about one CSS pixel; a little finer on dense
 * screens so the tooth stays crisp).
 */
export function paperTexelPixels(dpr: number): number {
  return Math.max(1, Math.pow(Math.max(1, dpr), 0.85));
}

/** A small key for a cache of per-size targets. */
export function sizeKey(w: number, h: number): string {
  return `${w}x${h}`;
}

/** Keep at most `max` entries in an insertion-ordered map, evicting the oldest; returns what was evicted. */
export function evictOldest<K, V>(map: Map<K, V>, max: number): V[] {
  const out: V[] = [];
  while (map.size > max) {
    const first = map.keys().next();
    if (first.done) break;
    out.push(map.get(first.value)!);
    map.delete(first.value);
  }
  return out;
}
