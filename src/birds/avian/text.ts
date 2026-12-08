// Text measurement and wrapping with caches, so laying out a long feed every
// time the model changes costs little. Works with anything that can measure
// text (a canvas context, or a stub in tests).

export interface Measurer {
  font: string;
  measureText(text: string): { width: number };
}

/** A run of text in one style, for rich lines (bold handle, coloured hashtags). */
export interface Run {
  text: string;
  font: string;
  color: string;
}

export interface PlacedRun {
  text: string;
  font: string;
  color: string;
  x: number;
}

export type RichLine = PlacedRun[];

const MAX_CACHE = 6000;

export class TextKit {
  private widths = new Map<string, number>();
  private wraps = new Map<string, string[]>();
  private rich = new Map<string, RichLine[]>();
  private m: Measurer;
  constructor(m: Measurer) {
    this.m = m;
  }

  /** Forget cached measurements (call after fonts load). */
  clear(): void {
    this.widths.clear();
    this.wraps.clear();
    this.rich.clear();
  }

  width(text: string, font: string): number {
    const key = font + '\u0001' + text;
    let w = this.widths.get(key);
    if (w === undefined) {
      if (this.widths.size > MAX_CACHE) this.widths.clear();
      if (this.m.font !== font) this.m.font = font;
      w = this.m.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  /** Cut text to fit maxW, ending in an ellipsis if it was cut. */
  ellipsize(text: string, font: string, maxW: number): string {
    if (this.width(text, font) <= maxW) return text;
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.width(text.slice(0, mid).trimEnd() + '…', font) <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, lo).trimEnd() + '…';
  }

  /** Word-wrap to lines no wider than maxW; at most maxLines (the last ellipsized). */
  wrap(text: string, font: string, maxW: number, maxLines = 99): string[] {
    const key = `${font}\u0001${maxW}\u0001${maxLines}\u0001${text}`;
    const hit = this.wraps.get(key);
    if (hit) return hit;
    const lines: string[] = [];
    for (const para of text.split('\n')) {
      const words = para.split(/\s+/).filter((w) => w.length > 0);
      let line = '';
      for (const word of words) {
        const tryLine = line ? line + ' ' + word : word;
        if (this.width(tryLine, font) <= maxW || !line) {
          line = tryLine;
          // A single word longer than the line: break it hard.
          while (this.width(line, font) > maxW && line.length > 1) {
            let cut = line.length - 1;
            while (cut > 1 && this.width(line.slice(0, cut), font) > maxW) cut--;
            lines.push(line.slice(0, cut));
            line = line.slice(cut);
          }
        } else {
          lines.push(line);
          line = word;
        }
      }
      lines.push(line);
    }
    let out = lines;
    if (lines.length > maxLines) {
      out = lines.slice(0, maxLines);
      const last = out[maxLines - 1] ?? '';
      out[maxLines - 1] = this.ellipsize(last + ' ' + (lines[maxLines] ?? ''), font, maxW);
      if (!out[maxLines - 1]?.endsWith('…')) out[maxLines - 1] = this.ellipsize(last + '……', font, maxW);
    }
    if (this.wraps.size > MAX_CACHE) this.wraps.clear();
    this.wraps.set(key, out);
    return out;
  }

  /** Wrap styled runs into lines of placed runs. Words keep their run's style. */
  wrapRich(runs: readonly Run[], maxW: number, maxLines = 99): RichLine[] {
    const key = `${maxW}\u0001${maxLines}\u0001` + runs.map((r) => `${r.font}\u0002${r.color}\u0002${r.text}`).join('\u0003');
    const hit = this.rich.get(key);
    if (hit) return hit;
    interface Tok { text: string; font: string; color: string; space: boolean }
    const toks: Tok[] = [];
    for (const r of runs) {
      const parts = r.text.split(/(\s+)/);
      for (const p of parts) {
        if (p.length === 0) continue;
        toks.push({ text: p, font: r.font, color: r.color, space: /^\s+$/.test(p) });
      }
    }
    const lines: RichLine[] = [];
    let line: PlacedRun[] = [];
    let x = 0;
    let pendingSpace = 0;
    let truncated = false;
    for (const t of toks) {
      if (t.space) {
        pendingSpace = this.width(' ', t.font);
        continue;
      }
      const w = this.width(t.text, t.font);
      const startX = line.length > 0 ? x + pendingSpace : 0;
      if (line.length > 0 && startX + w > maxW) {
        lines.push(line);
        if (lines.length >= maxLines) {
          truncated = true;
          break;
        }
        line = [];
        x = 0;
        line.push({ text: t.text, font: t.font, color: t.color, x: 0 });
        x = w;
      } else {
        line.push({ text: t.text, font: t.font, color: t.color, x: startX });
        x = startX + w;
      }
      pendingSpace = 0;
    }
    if (!truncated && line.length > 0) lines.push(line);
    if (truncated) {
      const last = lines[lines.length - 1];
      if (last) {
        const tail = last[last.length - 1];
        if (tail) {
          const avail = maxW - tail.x;
          tail.text = this.ellipsize(tail.text + '…', tail.font, Math.max(10, avail));
        }
      }
    }
    if (this.rich.size > MAX_CACHE) this.rich.clear();
    this.rich.set(key, lines);
    return lines;
  }
}
