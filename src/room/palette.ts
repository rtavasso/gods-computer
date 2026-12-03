// The cutscene's palette: 64 colours, sRGB. Everything in the room ends up
// in these after the ordered dither, and the web page, dialogue box and title
// are drawn in them directly. Night purples for the room, monitor teals,
// skin and wood browns, flannel reds and neon magentas, and Mom's golds.
// blender/preview.py reads this file to dither its stills the same way.
export const PALETTE: readonly string[] = [
  '#07060d', '#141025', '#221a3a', '#33284f', '#4a3b6b', '#65558a', '#8a7cab', '#b8afd0', '#ece8f4',
  '#0f2340', '#1d4470', '#2f74a0', '#4fb3c8', '#a6ecf0',
  '#1b3a2c', '#3e7a4a', '#8fcf6a',
  '#2e1a14', '#54301f', '#82502e', '#b8794a', '#e0a878', '#f6d6a8',
  '#4a1424', '#8c2030', '#d03a3a', '#e0408f', '#ff8ad0',
  '#7a5a12', '#c8961e', '#f2d04a', '#fff6c2',
  // the art pass (Riley, 3 Dec): finer steps for a finer picture. Dusk sky
  // blues and cloud greys, warm dusk roses and peaches, pastels, and the
  // in-between greens, woods, teals and violets the room was missing.
  '#0c1430', '#16203f', '#1a237a', '#2a3cb8', '#3f5fe0', '#6f86f0', '#a3b4f7', '#d6dcfb',
  '#4b4e5e', '#7a7d8c', '#a9abb6', '#d4d4da',
  '#5a2d55', '#9c4a6e', '#e0718a', '#f4a48a', '#ffc9a0', '#ff9a5a',
  '#c7a3e8', '#f3c6e8', '#bfe8d8', '#fff0d8',
  '#2c5a3c', '#5aa05a', '#b6e08c',
  '#6a3e26', '#9a6a45', '#1f5f6a', '#3c8f9a',
  '#57467a', '#7a6aa0', '#9e93c0',
];

/** Named entries, for drawing. */
export const C = {
  black: '#07060d',
  night: '#141025',
  plum: '#221a3a',
  violet: '#33284f',
  dusk: '#4a3b6b',
  lilac: '#65558a',
  haze: '#8a7cab',
  mist: '#b8afd0',
  white: '#ece8f4',
  navy: '#0f2340',
  deep: '#1d4470',
  sea: '#2f74a0',
  teal: '#4fb3c8',
  ice: '#a6ecf0',
  moss: '#1b3a2c',
  leaf: '#3e7a4a',
  lime: '#8fcf6a',
  soot: '#2e1a14',
  bark: '#54301f',
  wood: '#82502e',
  tan: '#b8794a',
  skin: '#e0a878',
  cream: '#f6d6a8',
  wine: '#4a1424',
  crimson: '#8c2030',
  red: '#d03a3a',
  magenta: '#e0408f',
  pink: '#ff8ad0',
  ochre: '#7a5a12',
  gold: '#c8961e',
  yellow: '#f2d04a',
  light: '#fff6c2',
} as const;

export type Rgb = readonly [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
