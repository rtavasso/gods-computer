// The paper pages' faces, both under the SIL Open Font License 1.1:
//
// - Caveat (The Caveat Project Authors, github.com/googlefonts/caveat): the
//   handwriting of the journal and every word you write. Variable weight
//   400–700, the Latin and Latin Extended subsets from the
//   @fontsource-variable/caveat package. Licence: fonts/OFL-Caveat.txt.
// - Fraunces (Undercase Type), Avian's display face, reused for the few
//   printed words of the field notebook (the preference card's labels).
//   Licence: ../avian/fonts/OFL-Fraunces.txt.

export const HAND = 'Birds Paper Hand';
export const PRINT = 'Birds Paper Print';

// Each address is a literal new URL(…, import.meta.url), the one form the
// bundler rewrites to the built file: a helper taking the path as an argument
// works in dev but points at a file that doesn't exist in the build.
const CAVEAT = new URL('./fonts/caveat-latin-wght-normal.woff2', import.meta.url).href;
const CAVEAT_EXT = new URL('./fonts/caveat-latin-ext-wght-normal.woff2', import.meta.url).href;
const FRAUNCES = new URL('../avian/fonts/fraunces-soft-latin-var.woff2', import.meta.url).href;

/** The @font-face rules (font-display: block, so no fallback face ever shows). */
export function fontFaceCss(): string {
  const latin =
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
  const ext =
    'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
  return `
@font-face{font-family:"${HAND}";src:url(${CAVEAT}) format("woff2");font-weight:400 700;font-style:normal;font-display:block;unicode-range:${latin}}
@font-face{font-family:"${HAND}";src:url(${CAVEAT_EXT}) format("woff2");font-weight:400 700;font-style:normal;font-display:block;unicode-range:${ext}}
@font-face{font-family:"${PRINT}";src:url(${FRAUNCES}) format("woff2");font-weight:500 800;font-style:normal;font-display:block}
`;
}

let ready: Promise<void> | null = null;

/** Resolves once both faces can draw (or straight away where fonts can't load, e.g. in tests). */
export function fontsReady(): Promise<void> {
  if (ready) return ready;
  const fonts = (globalThis as { document?: Document }).document?.fonts;
  if (!fonts || typeof fonts.load !== 'function') {
    ready = Promise.resolve();
    return ready;
  }
  ready = Promise.all([fonts.load(`500 24px "${HAND}"`), fonts.load(`700 24px "${HAND}"`), fonts.load(`600 14px "${PRINT}"`)]).then(
    () => undefined,
    () => undefined,
  );
  return ready;
}
