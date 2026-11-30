// Cooldown's interface art, all drawn here as SVG: the chamfered frames every
// panel and button wears, the ability keycaps, the logotype and the hero
// plates. Blue is cold, orange is heat; the frames cut their top-left and
// bottom-right corners hard, like a machined plate.
import { glyphPath } from './glyph.ts';
import type { HeroId } from './data.sim.ts';

const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

interface FramePaint {
  fill: string;
  /** A second fill colour for a top-to-bottom gradient. */
  fill2?: string;
  stroke: string;
  accent: string;
  /** Hairline inside the frame. */
  inner?: string;
}

/** A 48 x 48 chamfered plate for `border-image`, sliced at 14. */
function plate(p: FramePaint): string {
  const fill = p.fill2 ? 'url(#f)' : p.fill;
  const grad = p.fill2 ? `<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.fill}"/><stop offset="1" stop-color="${p.fill2}"/></linearGradient></defs>` : '';
  const outline = 'M10 0.75H47.25V36L36 47.25H0.75V10Z';
  const inner = p.inner ? `<path d="M11.5 3.5H44.5V35L35 44.5H3.5V11.5Z" fill="none" stroke="${p.inner}" stroke-width="1"/>` : '';
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${grad}<path d="${outline}" fill="${fill}" stroke="${p.stroke}" stroke-width="1.5"/>${inner}<path d="M1.5 12.5V10.6L10.6 1.5H18" fill="none" stroke="${p.accent}" stroke-width="2.4" stroke-linecap="square"/><path d="M46.5 30V35.4L35.4 46.5H30" fill="none" stroke="${p.accent}" stroke-width="1.4" stroke-linecap="square" opacity="0.7"/></svg>`,
  );
}

export const FRAMES = {
  panel: plate({ fill: 'rgba(10,14,21,0.94)', stroke: '#22324a', accent: '#5f8fd8', inner: 'rgba(141,184,255,0.06)' }),
  btn: plate({ fill: '#121b2a', fill2: '#0c121c', stroke: '#2c4260', accent: '#6f9be0' }),
  btnHot: plate({ fill: '#172438', fill2: '#0f1828', stroke: '#4f79ad', accent: '#b9d4ff' }),
  primary: plate({ fill: '#3b7ff0', fill2: '#1c4ba8', stroke: '#a6c8ff', accent: '#f1f6ff' }),
  selected: plate({ fill: '#11203a', fill2: '#0b1526', stroke: '#8db8ff', accent: '#ffffff', inner: 'rgba(141,184,255,0.18)' }),
  heat: plate({ fill: '#22160c', fill2: '#130d07', stroke: '#e8892b', accent: '#ffc27a', inner: 'rgba(255,194,122,0.14)' }),
  gold: plate({ fill: '#1a150a', fill2: '#100d06', stroke: '#9c7a2a', accent: '#f2c14e' }),
  danger: plate({ fill: '#1d0f0c', fill2: '#120907', stroke: '#9b4a3b', accent: '#ff8f7a' }),
  card: plate({ fill: 'rgba(255,255,255,0.025)', stroke: '#1d2a3c', accent: '#2f4766' }),
  toast: plate({ fill: 'rgba(42,16,11,0.95)', stroke: '#9b4a3b', accent: '#ff8f7a' }),
};

/** A keycap for an ability, 64 x 64 with every corner cut, in the colour of its state. */
function keycap(rim: string, face: string, face2: string, glow = ''): string {
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${face}"/><stop offset="1" stop-color="${face2}"/></linearGradient></defs>${glow ? `<path d="M14 1H50L63 14V50L50 63H14L1 50V14Z" fill="none" stroke="${glow}" stroke-width="2" opacity="0.5"/>` : ''}<path d="M14 2.5H50L61.5 14V50L50 61.5H14L2.5 50V14Z" fill="#070a10" stroke="${rim}" stroke-width="2"/><path d="M16 7H48L57 16V48L48 57H16L7 48V16Z" fill="url(#g)"/><path d="M16 7H48L57 16" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/><path d="M57 48L48 57H16" fill="none" stroke="rgba(0,0,0,0.5)" stroke-width="1.2"/></svg>`,
  );
}

export const KEYCAPS = {
  ready: keycap('#8db8ff', '#1f3456', '#111d31', '#8db8ff'),
  cooling: keycap('#38557c', '#18263d', '#0e1726'),
  nomana: keycap('#8f7cf0', '#231f45', '#141127'),
  locked: keycap('#2a3343', '#141920', '#0d1117'),
  aiming: keycap('#ffffff', '#2a4570', '#16253d', '#ffffff'),
};

/** The big touch attack button: a hexagon with crossed edges. */
export const ATTACK_PLATE = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3a52"/><stop offset="1" stop-color="#121a27"/></linearGradient></defs><path d="M40 2L73 21V59L40 78L7 59V21Z" fill="#06090e" stroke="#c9d6e8" stroke-width="2.2"/><path d="M40 9L67 24.5V55.5L40 71L13 55.5V24.5Z" fill="url(#g)"/><path d="M13 24.5L40 9L67 24.5" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1.4"/></svg>`,
);
export const FARM_PLATE = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M24 1.5L46.5 24L24 46.5L1.5 24Z" fill="#100d06" stroke="#f2c14e" stroke-width="2"/><path d="M24 7L41 24L24 41L7 24Z" fill="#1d1709"/></svg>`,
);
export const LEVEL_PLATE = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><path d="M18 1.5L32.3 9.75V26.25L18 34.5L3.7 26.25V9.75Z" fill="#1c4ba8" stroke="#f4f6fb" stroke-width="2"/></svg>`,
);
export const RANK_PLATE = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M14 1L27 14L14 27L1 14Z" fill="#f2c14e" stroke="#fff3c9" stroke-width="1.5"/><path d="M14 8V20M8 14H20" stroke="#1b1400" stroke-width="3" stroke-linecap="square"/></svg>`,
);
export const STICK_RING = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" fill="rgba(141,184,255,0.05)" stroke="rgba(141,184,255,0.35)" stroke-width="2"/><circle cx="60" cy="60" r="44" fill="none" stroke="rgba(141,184,255,0.12)" stroke-width="1" stroke-dasharray="3 6"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M60 3V12" stroke="rgba(200,220,255,0.6)" stroke-width="2.5" transform="rotate(${a} 60 60)"/>`).join('')}</svg>`,
);
export const STICK_KNOB = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 52 52"><path d="M16 2H36L50 16V36L36 50H16L2 36V16Z" fill="rgba(47,111,219,0.75)" stroke="#dbe8ff" stroke-width="2"/><path d="M19 12H33L40 19V33" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/></svg>`,
);
/** Faint diagonal hatching for full screens, over the dimmed lane. */
export const HATCH = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><path d="M-3 3L3 -3M0 12L12 0M9 15L15 9" stroke="rgba(141,184,255,0.045)" stroke-width="1.5"/></svg>`,
);

/**
 * The logotype: COOLDOWN in the game's lettering, its three O's drawn as
 * cooldown dials at three stages of coming back, cold blue fading to heat.
 */
export function logotype(height: number): string {
  const word = 'COOLDOWN';
  const track = 1.3;
  const sw = 1.05;
  const fills = [0.28, 0.66, 1];
  let x = 0;
  let o = 0;
  const parts: string[] = [];
  for (const ch of word) {
    if (ch === 'O') {
      const share = fills[o++] ?? 1;
      const cx = x + 2.2;
      const r = 2.55;
      const ang = share * Math.PI * 2;
      const ex = cx + r * Math.sin(ang);
      const ey = 3 - r * Math.cos(ang);
      parts.push(`<circle cx="${cx}" cy="3" r="${r}" fill="none" stroke="rgba(141,184,255,0.22)" stroke-width="${sw}"/>`);
      if (share >= 1) parts.push(`<circle cx="${cx}" cy="3" r="${r}" fill="none" stroke="url(#lg)" stroke-width="${sw}"/>`);
      else parts.push(`<path d="M${cx} ${3 - r}A${r} ${r} 0 ${share > 0.5 ? 1 : 0} 1 ${ex.toFixed(3)} ${ey.toFixed(3)}" fill="none" stroke="url(#lg)" stroke-width="${sw}" stroke-linecap="square"/>`);
      parts.push(`<path d="M${cx} 3V${3 - r * 0.55}" stroke="url(#lg)" stroke-width="${sw * 0.8}" stroke-linecap="square" transform="rotate(${(share * 360).toFixed(1)} ${cx} 3)"/>`);
      x += 4.4 + track;
      continue;
    }
    const { d, width } = glyphPath(ch);
    parts.push(`<path d="${d}" transform="translate(${x.toFixed(2)} 0)" fill="none" stroke="url(#lg)" stroke-width="${sw}" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="2"/>`);
    x += width + track;
  }
  const w = x - track;
  const pad = 0.8;
  const vw = w + pad * 2;
  const vh = 6 + pad * 2;
  const px = height / vh;
  return `<svg class="cd-logo" role="img" aria-label="Cooldown" viewBox="${-pad} ${-pad} ${vw.toFixed(2)} ${vh}" width="${(vw * px).toFixed(1)}" height="${height}"><title>Cooldown</title><defs><linearGradient id="lg" x1="0" y1="0" x2="${w.toFixed(1)}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#b9d6ff"/><stop offset="0.55" stop-color="#e9eef7"/><stop offset="1" stop-color="#ffb56a"/></linearGradient></defs>${parts.join('')}</svg>`;
}

/** A hero's plate for the select screen: a cut hexagon with the hero's sigil, the same shapes the lane draws. */
export function heroPlate(hero: HeroId, size = 72): string {
  const sigil =
    hero === 'aster'
      ? // Orbits around a star: a mage who works at range.
        `<ellipse cx="40" cy="40" rx="27" ry="10" fill="none" stroke="#8db8ff" stroke-width="1.6" transform="rotate(-28 40 40)" opacity="0.8"/><ellipse cx="40" cy="40" rx="27" ry="10" fill="none" stroke="#cdb2ff" stroke-width="1.2" transform="rotate(32 40 40)" opacity="0.6"/><path d="M40 22l4.3 9.4 10.2 1-7.6 6.9 2.2 10-9.1-5.2-9.1 5.2 2.2-10-7.6-6.9 10.2-1z" fill="#f4f6fb"/><circle cx="62" cy="27" r="2.2" fill="#cdb2ff"/><circle cx="19" cy="52" r="1.6" fill="#8db8ff"/>`
      : // A stone block with a crack: a bruiser who holds the lane.
        `<path d="M40 17L61 28V52L40 63L19 52V28Z" fill="#2b4a7d" stroke="#f4f6fb" stroke-width="2.4"/><path d="M19 28L40 39L61 28M40 39V63" fill="none" stroke="#8db8ff" stroke-width="1.6"/><path d="M46 31L43 37L47 41L44 47" fill="none" stroke="#f4f6fb" stroke-width="1.6" stroke-linecap="square"/>`;
  return `<svg class="em" viewBox="0 0 80 80" width="${size}" height="${size}" aria-hidden="true"><defs><radialGradient id="hp-${hero}" cx="0.5" cy="0.4" r="0.6"><stop offset="0" stop-color="#1e3b6b"/><stop offset="1" stop-color="#0a1220"/></radialGradient></defs><path d="M22 2H58L78 22V58L58 78H22L2 58V22Z" fill="url(#hp-${hero})" stroke="#3b5f93" stroke-width="2"/><path d="M3 23V21.5L21.5 3H33" fill="none" stroke="#b9d6ff" stroke-width="2.5"/>${sigil}</svg>`;
}
