// Avian's look: colours, type and the screen's fixed geometry. The app is the
// one crisp, lit, digital thing in a colored-pencil world, so it is warm
// (cream paper, moss ink, ember accents) rather than stark white.

export const W = 390;
export const H = 844;

export const C = {
  bg: '#f4eee2',
  bgDeep: '#ece4d3',
  card: '#fffcf6',
  cardWarm: '#fdf6e8',
  line: '#e4dac7',
  lineSoft: '#ede5d6',
  ink: '#1e2a23',
  ink2: '#5d6158',
  ink3: '#979486',
  moss: '#2f6a4b',
  mossDeep: '#214d36',
  mossSoft: '#e1ecdf',
  ember: '#e0613a',
  emberDeep: '#c24a26',
  emberSoft: '#fbe3d8',
  gold: '#e7a823',
  goldSoft: '#fbf0d2',
  sky: '#3a72ad',
  skySoft: '#dfeaf4',
  plum: '#7a4f86',
  plumSoft: '#efe3f1',
  up: '#2c8a56',
  danger: '#c24430',
  white: '#ffffff',
  shadow: 'rgba(60, 45, 20, 0.10)',
  shadowDeep: 'rgba(40, 30, 10, 0.22)',
  scrim: 'rgba(24, 30, 24, 0.42)',
} as const;

export const RARITY_COLOR: Record<string, string> = {
  common: '#7c8471',
  uncommon: '#2f7d68',
  rare: '#3a6db0',
  epic: '#8a4fa0',
  legendary: '#c98712',
};

/** Family names given to FontFace (see fonts.ts). */
export const FONT_TEXT = 'Avian Text';
export const FONT_DISPLAY = 'Avian Display';
export const FONT_MARK = 'Avian Mark';

/** Canvas font string in the UI face. */
export function tf(weight: number, size: number): string {
  return `${weight} ${size}px "${FONT_TEXT}", sans-serif`;
}
/** Canvas font string in the display face (headings, brand names, big numbers). */
export function df(weight: number, size: number): string {
  return `${weight} ${size}px "${FONT_DISPLAY}", serif`;
}
/** Canvas font string in the wordmark face. */
export function mf(size: number): string {
  return `italic 700 ${size}px "${FONT_MARK}", serif`;
}

// Fixed chrome.
export const STATUS_H = 46;
export const HEADER_H = 54;
export const TABBAR_H = 86;
export const CONTENT_TOP = STATUS_H + HEADER_H;
export const CONTENT_BOTTOM = H - TABBAR_H;
export const PAD = 14;
