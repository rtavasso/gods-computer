// Avian's typefaces, vendored with their licences (SIL Open Font License 1.1):
//
// - Figtree (Erik Kennedy, github.com/erikdkennedy/figtree): the UI text.
//   figtree-latin-var.woff2, variable weight 400–800, Latin subset as served
//   by Google Fonts. Licence: fonts/OFL-Figtree.txt.
// - Fraunces (Undercase Type, github.com/undercasetype/Fraunces): headings
//   and big numbers. fraunces-soft-latin-var.woff2 is the upright at optical
//   size 28 with SOFT 100, variable weight 500–800; the wordmark uses
//   fraunces-italic-mark-latin.woff2, the italic at optical size 144, weight
//   700, SOFT 100, WONK 1. Both Latin subsets as served by Google Fonts.
//   Licence: fonts/OFL-Fraunces.txt.
//
// Loaded with the FontFace API before the first draw; the app waits for them.

import { FONT_DISPLAY, FONT_MARK, FONT_TEXT } from './theme.ts';

let loading: Promise<boolean> | null = null;

function url(name: string): string {
  return new URL(`./fonts/${name}`, import.meta.url).href;
}

/** Load the three faces into document.fonts. Resolves true when ready (false if fonts can't load here). */
export function loadAvianFonts(): Promise<boolean> {
  if (loading) return loading;
  const g = globalThis as unknown as { FontFace?: typeof FontFace; document?: Document };
  if (typeof g.FontFace !== 'function' || !g.document?.fonts) {
    loading = Promise.resolve(false);
    return loading;
  }
  const faces = [
    new g.FontFace(FONT_TEXT, `url(${url('figtree-latin-var.woff2')}) format('woff2')`, { weight: '400 800', style: 'normal' }),
    new g.FontFace(FONT_DISPLAY, `url(${url('fraunces-soft-latin-var.woff2')}) format('woff2')`, { weight: '500 800', style: 'normal' }),
    new g.FontFace(FONT_MARK, `url(${url('fraunces-italic-mark-latin.woff2')}) format('woff2')`, { weight: '700', style: 'italic' }),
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
