// Perchance's look: a satirical sportsbook on the in-game phone. Dark and
// confident where Avian is cream and soft: near-black with a green cast,
// acid lime for money and odds, a hot red live dot, and a condensed display
// face (Barlow Condensed) for big numbers. Same screen size as Avian, so the
// phone's home screen can hand the one canvas between them.

export { W, H, STATUS_H } from '../avian/theme.ts';

export const P = {
  bg: '#0d1110',
  bgDeep: '#090c0b',
  bar: '#121816',
  card: '#161d1a',
  card2: '#1c2521',
  card3: '#24302b',
  line: 'rgba(214, 240, 220, 0.08)',
  lineStrong: 'rgba(214, 240, 220, 0.16)',
  ink: '#eef3ec',
  ink2: '#a3afa6',
  ink3: '#69766e',
  ink4: '#46514b',
  lime: '#c9f23f',
  limeDeep: '#a5d11c',
  limeSoft: 'rgba(201, 242, 63, 0.14)',
  limeInk: '#121807',
  live: '#ff4b3a',
  liveSoft: 'rgba(255, 75, 58, 0.16)',
  win: '#45dd86',
  winSoft: 'rgba(69, 221, 134, 0.14)',
  lose: '#ff6a58',
  loseSoft: 'rgba(255, 106, 88, 0.13)',
  gold: '#f4c443',
  goldSoft: 'rgba(244, 196, 67, 0.15)',
  scrim: 'rgba(3, 5, 4, 0.62)',
} as const;

/** Family names given to FontFace (fonts.ts). */
export const FONT_P_TEXT = 'Perchance Text';
export const FONT_P_DISPLAY = 'Perchance Display';

/** Body text (Barlow 500 / 700). */
export function pt(weight: number, size: number): string {
  return `${weight >= 650 ? 700 : 500} ${size}px "${FONT_P_TEXT}", "${FONT_P_DISPLAY}", sans-serif`;
}
/** Condensed display (Barlow Condensed 600 / 800). */
export function pd(weight: number, size: number): string {
  return `${weight >= 700 ? 800 : 600} ${size}px "${FONT_P_DISPLAY}", sans-serif`;
}
/** Condensed display, italic 800: the wordmark and the loud headings. */
export function pi(size: number): string {
  return `italic 800 ${size}px "${FONT_P_DISPLAY}", sans-serif`;
}

// Fixed chrome (logical px).
export const P_HEADER_H = 56;
export const P_TABBAR_H = 84;
export const P_PAD = 16;
