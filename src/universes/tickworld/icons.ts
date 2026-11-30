// Little pictures for the islanders' UI: every item (16 × 16), every skill
// and every tab, drawn in code with the same palette and ink outline as the
// world. Painted once each and cached.
import { ITEMS } from './data.sim.ts';
import { Pix, c32, hash2, sprite, type AnyCanvas, type PalKey, type Sprite } from './px.ts';

const k = (key: PalKey): number => c32(key);

type Metal = [PalKey, PalKey, PalKey];
function metal(id: string): Metal {
  if (id.startsWith('bronze')) return ['bronze0', 'bronze1', 'bronze2'];
  if (id.startsWith('steel')) return ['steel0', 'steel1', 'steel2'];
  return ['iron0', 'iron1', 'iron2'];
}

function thick(p: Pix, x0: number, y0: number, x1: number, y1: number, cols: PalKey[]): void {
  cols.forEach((c, i) => p.line(x0, y0 + i, x1, y1 + i, k(c)));
}

function logs(p: Pix, bark: [PalKey, PalKey], end: [PalKey, PalKey]): void {
  for (const [ox, oy] of [
    [0, 3],
    [2, -1],
  ] as const) {
    thick(p, 2 + ox, 11 + oy, 11 + ox, 6 + oy, [bark[0], bark[1], bark[1]]);
    p.ellipse(12.5 + ox, 7 + oy, 2, 2, k(end[0]));
    p.set(12 + ox, 7 + oy, k(end[1]));
  }
}

function fish(p: Pix, body: [PalKey, PalKey, PalKey], spines = false, spots: PalKey | null = null): void {
  p.ellipse(9, 8, 5.5, 3, (x, y, u, v) => k(v < -0.3 ? body[0] : v < 0.4 ? body[1] : body[2]));
  p.poly(
    [
      [1, 4],
      [5, 8],
      [1, 12],
    ],
    k(body[1]),
  );
  p.set(12, 7, k('ink'));
  if (spines) for (let x = 6; x <= 12; x += 2) p.vline(x, 3, 4, k('drift0'));
  if (spots) for (const [x, y] of [
    [7, 7],
    [9, 9],
    [10, 6],
  ]) p.set(x!, y!, k(spots));
}

function ore(p: Pix, vein: [PalKey, PalKey], dark = false): void {
  p.ellipse(8, 9, 6, 5, (x, y, u, v) => {
    const l = u * 0.6 + v;
    const t: PalKey[] = dark ? ['coal0', 'coal0', 'coal1'] : ['rock0', 'rock1', 'rock2'];
    return k(l < -0.5 ? t[0]! : l < 0.5 ? t[1]! : t[2]!);
  });
  for (const [x, y] of [
    [6, 7],
    [9, 10],
    [10, 6],
  ] as const) {
    p.set(x, y, k(vein[0]));
    p.set(x + 1, y, k(vein[1]));
  }
}

function bar(p: Pix, m: Metal): void {
  p.poly(
    [
      [2, 9],
      [8, 6],
      [14, 9],
      [8, 12],
    ],
    k(m[0]),
  );
  p.poly(
    [
      [2, 9],
      [8, 12],
      [8, 14],
      [2, 11],
    ],
    k(m[1]),
  );
  p.poly(
    [
      [8, 12],
      [14, 9],
      [14, 11],
      [8, 14],
    ],
    k(m[2]),
  );
  p.set(6, 8, k('white0'));
}

function hafted(p: Pix, head: (p: Pix) => void): void {
  thick(p, 3, 13, 11, 4, ['bark0', 'bark1']);
  head(p);
}

const DRAW: Record<string, (p: Pix, id: string) => void> = {
  coins: (p) => {
    for (const y of [12, 10, 8]) {
      p.ellipse(7, y, 5, 2, k('gold1'));
      p.ellipse(7, y - 1, 5, 2, k('gold0'));
    }
    p.ellipse(12, 9, 2.5, 4, k('gold1'));
    p.vline(12, 7, 11, k('gold0'));
  },
  net: (p) => {
    p.line(2, 14, 7, 8, k('bark0'));
    p.ellipse(10, 6, 4.5, 4.5, (x, y) => ((x + y) % 2 ? k('drift0') : 0));
    p.ellipse(10, 6, 4.5, 4.5, (x, y, u, v) => (u * u + v * v > 0.6 ? k('drift2') : p.get(x, y)));
  },
  rod: (p) => {
    p.line(2, 14, 13, 2, k('bark0'));
    p.line(3, 14, 14, 2, k('bark1'));
    p.rect(4, 10, 3, 3, k('iron1'));
    p.vline(14, 3, 9, k('white1'));
  },
  spear: (p) => {
    p.line(2, 14, 12, 4, k('iron2'));
    p.poly(
      [
        [11, 3],
        [15, 1],
        [13, 5],
      ],
      k('iron0'),
    );
    p.set(11, 6, k('iron0'));
  },
  tinderbox: (p) => {
    p.rect(3, 7, 9, 6, k('drift1'));
    p.hline(3, 11, 7, k('drift0'));
    p.rect(3, 6, 9, 1, k('drift2'));
    p.set(13, 4, k('fire1'));
    p.set(14, 3, k('fire0'));
    p.set(12, 3, k('fire2'));
  },
  hammer: (p) => hafted(p, (q) => q.rect(9, 2, 5, 4, k('iron1'))),
  pine_log: (p) => logs(p, ['bark0', 'bark1'], ['sand0', 'sand2']),
  oak_log: (p) => logs(p, ['bark1', 'bark2'], ['board0', 'board2']),
  ash_log: (p) => logs(p, ['ashbark0', 'ashbark1'], ['paper0', 'paper2']),
  raw_silverfin: (p) => fish(p, ['tin0', 'tin1', 'iron1']),
  raw_char: (p) => fish(p, ['skin0', 'red0', 'red1'], false, 'paper0'),
  raw_spinefish: (p) => fish(p, ['glass1', 'teal0', 'teal1'], true),
  silverfin: (p) => fish(p, ['sand0', 'sand1', 'sand3']),
  char: (p) => fish(p, ['board0', 'board1', 'board2'], false, 'board3'),
  spinefish: (p) => fish(p, ['path0', 'path1', 'earth1'], true),
  burnt_fish: (p) => fish(p, ['ink3', 'ink2', 'ink']),
  copper_ore: (p) => ore(p, ['cu0', 'cuv']),
  tin_ore: (p) => ore(p, ['tin0', 'tin1']),
  iron_ore: (p) => ore(p, ['fe0', 'fe1']),
  coal: (p) => ore(p, ['rock2', 'coal0'], true),
  thornback_hide: (p) => {
    p.poly(
      [
        [2, 5],
        [13, 4],
        [14, 12],
        [3, 13],
      ],
      (x, y) => k(hash2(x, y, 3) < 0.2 ? 'brown1' : 'brown0'),
    );
    for (let x = 4; x < 13; x += 2) p.vline(x, 3, 4, k('drift0'));
  },
  moss_heart: (p) => {
    p.ellipse(6, 7, 3.5, 3.5, k('grass1'));
    p.ellipse(10, 7, 3.5, 3.5, k('grass1'));
    p.poly(
      [
        [3, 8],
        [13, 8],
        [8, 14],
      ],
      k('grass2'),
    );
    p.set(6, 6, k('glass0'));
    p.set(7, 6, k('glass0'));
  },
  wyrm_scale: (p) => {
    p.ellipse(8, 8, 5, 6, (x, y, u, v) => k(u + v < -0.4 ? 'glass2' : u + v < 0.6 ? 'sea3' : 'sea1'));
    p.line(8, 3, 8, 12, k('sea1'));
  },
  brine_pearl: (p) => {
    p.ellipse(8, 8, 5, 5, (x, y, u, v) => k(u + v < -0.6 ? 'white0' : u + v < 0.5 ? 'foam' : 'foam2'));
    p.set(6, 6, k('white0'));
    p.set(10, 11, k('glass0'));
  },
  bronze_bracket: (p) => {
    p.ellipse(8, 8, 6, 4, k('bronze1'));
    p.ellipse(8, 8, 3.5, 2, 0);
    p.ellipse(8, 7, 6, 3.5, (x, y) => (p.get(x, y) ? k('bronze0') : 0));
    p.ellipse(8, 8, 3.5, 2, 0);
  },
};

function gearIcon(p: Pix, id: string): void {
  const m = metal(id);
  const kind = id.split('_')[1];
  switch (kind) {
    case 'bar':
      return bar(p, m);
    case 'axe':
      return hafted(p, (q) => {
        q.poly(
          [
            [9, 2],
            [14, 4],
            [12, 8],
            [9, 6],
          ],
          k(m[0]),
        );
        q.line(12, 4, 13, 7, k(m[1]));
      });
    case 'pick':
      return hafted(p, (q) => {
        q.line(5, 3, 14, 6, k(m[0]));
        q.line(6, 2, 13, 5, k(m[1]));
        q.set(14, 7, k(m[2]));
        q.set(4, 3, k(m[2]));
      });
    case 'sword':
      thick(p, 4, 11, 13, 2, [m[0], m[1]]);
      p.line(2, 10, 6, 14, k('bronze2'));
      p.line(2, 14, 4, 12, k('board2'));
      return;
    case 'helm':
      p.ellipse(8, 8, 6, 5.5, (x, y, u, v) => (v > 0.45 ? 0 : k(u < -0.3 ? m[0] : u < 0.4 ? m[1] : m[2])));
      p.rect(2, 10, 12, 2, k(m[2]));
      p.vline(8, 10, 13, k(m[1]));
      p.hline(4, 7, 8, k('ink'));
      p.hline(9, 12, 8, k('ink'));
      return;
    case 'shield':
      p.ellipse(8, 8, 6, 6.5, (x, y, u, v) => k(u + v < -0.5 ? m[0] : u + v < 0.6 ? m[1] : m[2]));
      p.ellipse(8, 8, 1.5, 1.5, k(m[0]));
      return;
    case 'body':
      p.poly(
        [
          [3, 3],
          [13, 3],
          [15, 7],
          [12, 8],
          [12, 14],
          [4, 14],
          [4, 8],
          [1, 7],
        ],
        (x) => k(x < 6 ? m[0] : x < 11 ? m[1] : m[2]),
      );
      p.ellipse(8, 3, 2, 1.5, 0);
      p.hline(5, 11, 10, k(m[2]));
      return;
  }
}

const icons = new Map<string, AnyCanvas>();
const pixes = new Map<string, Pix>();
function itemPix(id: string): Pix {
  let p = pixes.get(id);
  if (p) return p;
  p = new Pix(16, 16);
  const draw = DRAW[id];
  if (draw) draw(p, id);
  else if (ITEMS[id]) gearIcon(p, id);
  p.outline(k('ink'));
  pixes.set(id, p);
  return p;
}
/** An item's 16 × 16 icon. */
export function itemIcon(id: string): AnyCanvas {
  let cv = icons.get(id);
  if (cv) return cv;
  cv = itemPix(id).canvas();
  icons.set(id, cv);
  return cv;
}
const piles = new Map<string, Sprite>();
/** An item lying on the ground (its icon, standing on the tile's centre, with a shadow). */
export function pileSprite(id: string): Sprite {
  let s = piles.get(id);
  if (s) return s;
  const p = new Pix(18, 18);
  p.ellipse(9, 15, 6, 2, c32('#000000', 70));
  p.blit(itemPix(id), 1, 0);
  s = sprite(p, 9, 14);
  piles.set(id, s);
  return s;
}

// ---------------------------------------------------------------- skills and the UI

const SYM: Record<string, (p: Pix) => void> = {
  attack: (p) => {
    thick(p, 3, 10, 10, 3, ['steel0', 'steel1']);
    p.line(2, 9, 5, 12, k('bronze1'));
    p.set(2, 12, k('board2'));
  },
  strength: (p) => {
    p.rect(3, 5, 7, 6, k('skin1'));
    p.hline(3, 9, 5, k('skin0'));
    for (const x of [4, 6, 8]) p.vline(x, 5, 6, k('skin2'));
    p.rect(1, 6, 2, 4, k('skin1'));
    p.rect(4, 11, 5, 1, k('red0'));
  },
  defence: (p) => {
    p.ellipse(6, 6, 4.5, 5, (x, y, u, v) => k(u + v < -0.4 ? 'blue0' : u + v < 0.5 ? 'blue0' : 'blue1'));
    p.vline(6, 2, 10, k('gold1'));
  },
  hitpoints: (p) => {
    p.ellipse(4, 5, 2.5, 2.5, k('red0'));
    p.ellipse(8, 5, 2.5, 2.5, k('red0'));
    p.poly(
      [
        [1.5, 5.5],
        [10.5, 5.5],
        [6, 11],
      ],
      k('red0'),
    );
    p.set(3, 4, k('white0'));
  },
  woodcutting: (p) => {
    for (let r = 0; r < 8; r++) p.hline(6 - Math.floor(r / 2) - 1, 6 + Math.floor(r / 2), r + 1, k(r > 5 ? 'pine2' : r % 3 === 2 ? 'pine2' : 'pine1'));
    p.rect(5, 9, 2, 2, k('bark0'));
  },
  fishing: (p) => {
    p.ellipse(7, 6, 4, 2.5, k('tin0'));
    p.poly(
      [
        [0, 3],
        [3.5, 6],
        [0, 9],
      ],
      k('tin1'),
    );
    p.set(9, 5, k('ink'));
  },
  mining: (p) => {
    p.line(2, 11, 8, 4, k('bark0'));
    p.line(3, 3, 10, 6, k('iron0'));
    p.line(4, 2, 9, 5, k('iron1'));
  },
  firemaking: (p) => {
    p.ellipse(6, 8, 3.5, 3.5, k('fire2'));
    p.poly(
      [
        [3, 7],
        [6, 1],
        [9, 7],
      ],
      k('fire2'),
    );
    p.ellipse(6, 9, 2, 2, k('fire1'));
    p.set(6, 9, k('fire0'));
  },
  cooking: (p) => {
    p.ellipse(6, 8, 5, 3, k('iron2'));
    p.hline(1, 11, 6, k('iron1'));
    p.set(4, 3, k('mist0'));
    p.set(5, 2, k('mist1'));
    p.set(8, 3, k('mist0'));
  },
  smithing: (p) => {
    p.rect(2, 6, 8, 2, k('iron1'));
    p.poly(
      [
        [0, 6],
        [2, 6],
        [2, 7],
      ],
      k('iron1'),
    );
    p.rect(4, 8, 4, 2, k('iron2'));
    p.rect(3, 10, 6, 1, k('iron2'));
    p.line(8, 4, 11, 1, k('bark0'));
    p.rect(6, 3, 3, 2, k('iron0'));
  },
  // Tabs.
  pack: (p) => {
    p.rect(2, 4, 9, 7, k('board1'));
    p.rect(2, 4, 9, 3, k('board0'));
    p.hline(3, 9, 2, k('board2'));
    p.vline(3, 2, 3, k('board2'));
    p.vline(9, 2, 3, k('board2'));
    p.rect(5, 6, 3, 2, k('gold1'));
  },
  skills: (p) => {
    p.rect(2, 2, 8, 9, k('paper0'));
    p.hline(2, 9, 2, k('paper2'));
    p.hline(2, 9, 10, k('paper2'));
    for (const y of [4, 6, 8]) p.hline(4, 4 + ((y * 3) % 5) + 2, y, k('glass2'));
  },
  gear: (p) => {
    p.ellipse(6, 6, 5, 4.5, (x, y, u, v) => (v > 0.5 ? 0 : k(u < -0.2 ? 'iron0' : 'iron1')));
    p.rect(1, 7, 10, 2, k('iron2'));
    p.vline(6, 8, 11, k('iron1'));
  },
  quest: (p) => {
    p.rect(4, 5, 4, 6, k('rock1'));
    p.vline(7, 5, 10, k('rock2'));
    p.ellipse(6, 4, 3, 1.5, k('iron2'));
    p.set(5, 2, k('fire1'));
    p.set(6, 1, k('fire0'));
    p.set(7, 2, k('fire2'));
  },
  afk: (p) => {
    p.hline(2, 10, 1, k('board1'));
    p.hline(2, 10, 11, k('board1'));
    p.poly(
      [
        [3, 2],
        [9, 2],
        [6, 6],
      ],
      k('glass0'),
    );
    p.poly(
      [
        [6, 6],
        [9, 11],
        [3, 11],
      ],
      k('glass1'),
    );
    p.rect(5, 8, 3, 3, k('sand1'));
  },
  run: (p) => {
    p.rect(3, 3, 4, 6, k('board1'));
    p.rect(3, 8, 7, 3, k('board1'));
    p.hline(3, 9, 8, k('board0'));
    p.set(9, 10, k('board2'));
  },
  heart: (p) => SYM.hitpoints!(p),
  strike: (p) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      p.line(6, 6, Math.round(6 + Math.cos(a) * 5), Math.round(6 + Math.sin(a) * 5), k(i % 2 ? 'gold1' : 'gold0'));
    }
    p.ellipse(6, 6, 2, 2, k('white0'));
  },
  close: (p) => {
    p.line(2, 2, 9, 9, k('paper0'));
    p.line(3, 2, 10, 9, k('paper0'));
    p.line(9, 2, 2, 9, k('paper0'));
    p.line(10, 2, 3, 9, k('paper0'));
  },
  coin: (p) => {
    p.ellipse(6, 6, 4, 4, k('gold1'));
    p.ellipse(6, 5.5, 3, 3, k('gold0'));
  },
  plus: (p) => {
    p.rect(5, 2, 2, 8, k('paper0'));
    p.rect(2, 5, 8, 2, k('paper0'));
  },
  minus: (p) => p.rect(2, 5, 8, 2, k('paper0')),
  sound: (p) => {
    p.rect(1, 4, 3, 5, k('drift1'));
    for (let i = 0; i < 4; i++) p.rect(4 + i, 4 - i, 1, 5 + 2 * i, k('paper0'));
    p.rect(9, 5, 1, 3, k('gold0'));
    p.rect(11, 3, 1, 7, k('gold0'));
  },
  mute: (p) => {
    p.rect(1, 4, 3, 5, k('drift2'));
    for (let i = 0; i < 4; i++) p.rect(4 + i, 4 - i, 1, 5 + 2 * i, k('drift1'));
    p.line(9, 4, 12, 8, k('blood1'));
    p.line(9, 8, 12, 4, k('blood1'));
  },
};

/** A 12 × 12 symbol: a skill, a tab, or a UI mark. */
export function symbol(id: string): AnyCanvas {
  const key = `sym:${id}`;
  let cv = icons.get(key);
  if (cv) return cv;
  const p = new Pix(13, 13);
  SYM[id]?.(p);
  p.outline(k('ink'));
  cv = p.canvas();
  icons.set(key, cv);
  return cv;
}
