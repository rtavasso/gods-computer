// Perchance's typefaces, vendored with their licence (SIL Open Font License
// 1.1, fonts/OFL-Barlow.txt): Barlow Condensed (Jeremy Tribby, the Barlow
// Project, github.com/jpt/barlow) at 600, 800 and 800 italic for odds, money
// and the wordmark; Barlow at 500 and 700 for body text. Latin subsets as
// packaged by Fontsource. Loaded with the FontFace API before the first draw.

import { FONT_P_DISPLAY, FONT_P_TEXT } from './theme.ts';

let loading: Promise<boolean> | null = null;

function url(name: string): string {
  return new URL(`./fonts/${name}`, import.meta.url).href;
}

/** Load Perchance's faces into document.fonts. Resolves true when ready (false if fonts can't load here). */
export function loadPerchanceFonts(): Promise<boolean> {
  if (loading) return loading;
  const g = globalThis as unknown as { FontFace?: typeof FontFace; document?: Document };
  if (typeof g.FontFace !== 'function' || !g.document?.fonts) {
    loading = Promise.resolve(false);
    return loading;
  }
  const F = g.FontFace;
  const faces = [
    new F(FONT_P_DISPLAY, `url(${url('barlow-condensed-latin-600-normal.woff2')}) format('woff2')`, { weight: '600', style: 'normal' }),
    new F(FONT_P_DISPLAY, `url(${url('barlow-condensed-latin-800-normal.woff2')}) format('woff2')`, { weight: '800', style: 'normal' }),
    new F(FONT_P_DISPLAY, `url(${url('barlow-condensed-latin-800-italic.woff2')}) format('woff2')`, { weight: '800', style: 'italic' }),
    new F(FONT_P_TEXT, `url(${url('barlow-latin-500-normal.woff2')}) format('woff2')`, { weight: '500', style: 'normal' }),
    new F(FONT_P_TEXT, `url(${url('barlow-latin-700-normal.woff2')}) format('woff2')`, { weight: '700', style: 'normal' }),
  ];
  const doc = g.document;
  loading = Promise.all(
    faces.map((f) =>
      f.load().then((loaded) => {
        doc.fonts.add(loaded);
      }),
    ),
  ).then(
    () => true,
    () => false,
  );
  return loading;
}
