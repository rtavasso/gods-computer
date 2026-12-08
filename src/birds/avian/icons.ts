// Avian's icon set, drawn in code on a 24-unit grid: rounded strokes, a few
// filled states. Plus small filled illustrations of the five seeds.

import type { SeedId } from '../species.ts';
import { rng } from './content.ts';

export type Ctx = CanvasRenderingContext2D;

export type IconName =
  | 'home' | 'shop' | 'deals' | 'heart' | 'comment' | 'send' | 'star' | 'check' | 'lock' | 'clock'
  | 'back' | 'chevron' | 'close' | 'trash' | 'camera' | 'eye' | 'hand' | 'wings' | 'sparkle' | 'motion'
  | 'arrowUp' | 'grid' | 'book' | 'feather' | 'leaf' | 'flight' | 'duo' | 'photo' | 'seed' | 'bag'
  | 'gloves' | 'stabilizer' | 'silent' | 'tube' | 'brace' | 'burst' | 'lens' | 'pinecone' | 'bath'
  | 'birdhouse' | 'fast' | 'plus' | 'coin' | 'bell'
  | 'watch' | 'can' | 'filter' | 'quote' | 'frame' | 'moon' | 'megaphone' | 'tag';

export interface IconOpts {
  /** Filled variant where one exists (active tab, liked heart). */
  fill?: boolean;
  /** Stroke width on the 24 grid. */
  weight?: number;
  /** Colour of cut-outs in filled variants. */
  knock?: string;
}

/** Draw icon `name` in a size×size box at (x, y). */
export function icon(ctx: Ctx, name: IconName, x: number, y: number, size: number, color: string, opts: IconOpts = {}): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = opts.weight ?? 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const fill = !!opts.fill;
  const knock = opts.knock ?? '#fffcf6';
  const P = DRAW[name];
  P(ctx, fill, knock, color);
  ctx.restore();
}

type Draw = (c: Ctx, fill: boolean, knock: string, color: string) => void;

function circle(c: Ctx, x: number, y: number, r: number): void {
  c.moveTo(x + r, y);
  c.arc(x, y, r, 0, Math.PI * 2);
}

function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function stroke(c: Ctx, f: () => void): void {
  c.beginPath();
  f();
  c.stroke();
}

function fillOr(c: Ctx, fill: boolean, f: () => void): void {
  c.beginPath();
  f();
  if (fill) c.fill();
  c.stroke();
}

function heartPath(c: Ctx): void {
  c.moveTo(12, 20.3);
  c.bezierCurveTo(12, 20.3, 3, 15, 3, 8.9);
  c.bezierCurveTo(3, 5.9, 5.2, 3.9, 7.8, 3.9);
  c.bezierCurveTo(9.6, 3.9, 11.1, 4.9, 12, 6.4);
  c.bezierCurveTo(12.9, 4.9, 14.4, 3.9, 16.2, 3.9);
  c.bezierCurveTo(18.8, 3.9, 21, 5.9, 21, 8.9);
  c.bezierCurveTo(21, 15, 12, 20.3, 12, 20.3);
  c.closePath();
}

function starPath(c: Ctx, cx = 12, cy = 12.6, R = 9.6, r = 4.3): void {
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? R : r;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

function housePath(c: Ctx): void {
  c.moveTo(5.2, 9.6);
  c.lineTo(5.2, 19.2);
  c.arcTo(5.2, 21, 7, 21, 1.8);
  c.lineTo(17, 21);
  c.arcTo(18.8, 21, 18.8, 19.2, 1.8);
  c.lineTo(18.8, 9.6);
}

const DRAW: Record<IconName, Draw> = {
  home(c, fill, knock) {
    if (fill) {
      c.beginPath();
      c.moveTo(5.2, 10);
      c.lineTo(12, 4.6);
      c.lineTo(18.8, 10);
      housePath(c);
      c.lineTo(18.8, 9.6);
      c.closePath();
      c.fill();
    }
    stroke(c, () => {
      c.moveTo(2.6, 11.2);
      c.lineTo(12, 3.4);
      c.lineTo(21.4, 11.2);
    });
    stroke(c, () => housePath(c));
    c.beginPath();
    circle(c, 12, 13.4, 2.5);
    if (fill) {
      c.fillStyle = knock;
      c.fill();
    } else c.stroke();
    c.beginPath();
    circle(c, 12, 17.9, 0.9);
    c.fillStyle = fill ? knock : (c.strokeStyle as string);
    c.fill();
  },
  shop(c, fill, knock) {
    const bag = (): void => {
      c.moveTo(9.2, 7.4);
      c.bezierCurveTo(5.6, 10, 4.4, 14, 4.8, 17.6);
      c.bezierCurveTo(5.1, 20, 6.8, 21, 9, 21);
      c.lineTo(15, 21);
      c.bezierCurveTo(17.2, 21, 18.9, 20, 19.2, 17.6);
      c.bezierCurveTo(19.6, 14, 18.4, 10, 14.8, 7.4);
      c.closePath();
    };
    fillOr(c, fill, bag);
    stroke(c, () => {
      c.moveTo(9.2, 7.4);
      c.lineTo(8, 3.6);
      c.lineTo(10.4, 4.8);
      c.lineTo(12, 3.2);
      c.lineTo(13.6, 4.8);
      c.lineTo(16, 3.6);
      c.lineTo(14.8, 7.4);
    });
    // A seed on the sack.
    c.beginPath();
    c.ellipse(12, 15, 1.7, 2.8, 0.5, 0, Math.PI * 2);
    if (fill) {
      c.fillStyle = knock;
      c.fill();
    } else c.stroke();
  },
  deals(c, fill, knock) {
    fillOr(c, fill, () => {
      c.moveTo(12.6, 3.2);
      c.lineTo(19.6, 3.2);
      c.arcTo(20.8, 3.2, 20.8, 4.4, 1.2);
      c.lineTo(20.8, 11.4);
      c.lineTo(12.2, 20.2);
      c.arcTo(11, 21.4, 9.8, 20.2, 1.6);
      c.lineTo(3.8, 14.2);
      c.arcTo(2.6, 13, 3.8, 11.8, 1.6);
      c.closePath();
    });
    c.beginPath();
    circle(c, 16.4, 7.6, 1.6);
    if (fill) {
      c.fillStyle = knock;
      c.fill();
    } else c.stroke();
  },
  heart(c, fill) {
    fillOr(c, fill, () => heartPath(c));
  },
  comment(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(7.6, 18.6);
      c.bezierCurveTo(4.8, 17.2, 3, 14.6, 3, 11.6);
      c.bezierCurveTo(3, 7, 7, 3.6, 12, 3.6);
      c.bezierCurveTo(17, 3.6, 21, 7, 21, 11.6);
      c.bezierCurveTo(21, 16.2, 17, 19.6, 12, 19.6);
      c.bezierCurveTo(10.8, 19.6, 9.7, 19.4, 8.7, 19.1);
      c.lineTo(4.2, 20.8);
      c.closePath();
    });
  },
  send(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(21, 3);
      c.lineTo(3, 10.4);
      c.lineTo(10.2, 13.8);
      c.lineTo(13.6, 21);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(21, 3);
      c.lineTo(10.2, 13.8);
    });
  },
  star(c, fill) {
    fillOr(c, fill, () => starPath(c));
  },
  check(c) {
    stroke(c, () => {
      c.moveTo(5, 12.6);
      c.lineTo(9.8, 17.4);
      c.lineTo(19.2, 7);
    });
  },
  lock(c, fill, knock) {
    fillOr(c, fill, () => rrect(c, 5, 10.4, 14, 10.6, 2.6));
    stroke(c, () => {
      c.moveTo(8.2, 10.4);
      c.lineTo(8.2, 7.8);
      c.arc(12, 7.8, 3.8, Math.PI, 0);
      c.lineTo(15.8, 10.4);
    });
    c.beginPath();
    circle(c, 12, 15.4, 1.4);
    c.fillStyle = fill ? knock : (c.strokeStyle as string);
    c.fill();
  },
  clock(c) {
    stroke(c, () => circle(c, 12, 12, 8.6));
    stroke(c, () => {
      c.moveTo(12, 7.2);
      c.lineTo(12, 12);
      c.lineTo(15.2, 14);
    });
  },
  back(c) {
    stroke(c, () => {
      c.moveTo(15, 4.6);
      c.lineTo(7.6, 12);
      c.lineTo(15, 19.4);
    });
  },
  chevron(c) {
    stroke(c, () => {
      c.moveTo(9, 4.6);
      c.lineTo(16.4, 12);
      c.lineTo(9, 19.4);
    });
  },
  close(c) {
    stroke(c, () => {
      c.moveTo(6, 6);
      c.lineTo(18, 18);
      c.moveTo(18, 6);
      c.lineTo(6, 18);
    });
  },
  trash(c) {
    stroke(c, () => {
      c.moveTo(3.8, 6.6);
      c.lineTo(20.2, 6.6);
      c.moveTo(9.4, 6.6);
      c.lineTo(9.4, 4.4);
      c.lineTo(14.6, 4.4);
      c.lineTo(14.6, 6.6);
      c.moveTo(6, 6.6);
      c.lineTo(7, 19.4);
      c.arcTo(7.2, 20.8, 8.6, 20.8, 1.4);
      c.lineTo(15.4, 20.8);
      c.arcTo(16.8, 20.8, 17, 19.4, 1.4);
      c.lineTo(18, 6.6);
      c.moveTo(10, 10.4);
      c.lineTo(10, 16.6);
      c.moveTo(14, 10.4);
      c.lineTo(14, 16.6);
    });
  },
  camera(c, fill, knock) {
    fillOr(c, fill, () => {
      c.moveTo(3, 9.6);
      c.arcTo(3, 7, 5.6, 7, 2.6);
      c.lineTo(8.2, 7);
      c.lineTo(9.8, 4.6);
      c.lineTo(14.2, 4.6);
      c.lineTo(15.8, 7);
      c.lineTo(18.4, 7);
      c.arcTo(21, 7, 21, 9.6, 2.6);
      c.lineTo(21, 17.6);
      c.arcTo(21, 20.2, 18.4, 20.2, 2.6);
      c.lineTo(5.6, 20.2);
      c.arcTo(3, 20.2, 3, 17.6, 2.6);
      c.closePath();
    });
    c.beginPath();
    circle(c, 12, 13.4, 3.7);
    if (fill) {
      c.fillStyle = knock;
      c.fill();
    } else c.stroke();
  },
  eye(c, fill, knock) {
    fillOr(c, fill, () => {
      c.moveTo(2.4, 12);
      c.bezierCurveTo(4.9, 7.2, 8.3, 5, 12, 5);
      c.bezierCurveTo(15.7, 5, 19.1, 7.2, 21.6, 12);
      c.bezierCurveTo(19.1, 16.8, 15.7, 19, 12, 19);
      c.bezierCurveTo(8.3, 19, 4.9, 16.8, 2.4, 12);
      c.closePath();
    });
    c.beginPath();
    circle(c, 12, 12, 3.2);
    if (fill) {
      c.fillStyle = knock;
      c.fill();
    } else c.stroke();
  },
  hand(c, fill) {
    // A cupped palm with seed above it.
    fillOr(c, fill, () => {
      c.moveTo(3.2, 11.6);
      c.bezierCurveTo(4, 17.4, 7.6, 20.2, 12, 20.2);
      c.bezierCurveTo(16.4, 20.2, 19.6, 17.6, 20.6, 12.6);
      c.lineTo(21.6, 10.2);
      c.moveTo(3.2, 11.6);
      c.bezierCurveTo(8, 13.6, 15, 13.8, 20.4, 12.4);
    });
    c.beginPath();
    circle(c, 8.8, 8.6, 1.3);
    circle(c, 12.2, 7, 1.3);
    circle(c, 15.4, 8.8, 1.3);
    c.fill();
  },
  wings(c, fill) {
    const wing = (s: number): void => {
      c.moveTo(12, 14.2);
      c.bezierCurveTo(12 - s * 2.6, 8.6, 12 - s * 6.4, 5.4, 12 - s * 10, 5.8);
      c.bezierCurveTo(12 - s * 8.8, 8.6, 12 - s * 8.6, 11, 12 - s * 6.8, 13.2);
      c.bezierCurveTo(12 - s * 5, 15, 12 - s * 2.6, 15.4, 12, 14.2);
    };
    fillOr(c, fill, () => {
      wing(1);
      wing(-1);
    });
    if (!fill) {
      stroke(c, () => {
        c.moveTo(8.6, 12.8);
        c.lineTo(5.4, 9.6);
        c.moveTo(15.4, 12.8);
        c.lineTo(18.6, 9.6);
      });
    }
    c.beginPath();
    circle(c, 12, 17.4, 1.5);
    c.fill();
  },
  sparkle(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(11, 3);
      c.bezierCurveTo(11.7, 8.4, 13.8, 10.6, 19, 11.4);
      c.bezierCurveTo(13.8, 12.2, 11.7, 14.4, 11, 19.8);
      c.bezierCurveTo(10.3, 14.4, 8.2, 12.2, 3, 11.4);
      c.bezierCurveTo(8.2, 10.6, 10.3, 8.4, 11, 3);
      c.closePath();
    });
    c.beginPath();
    c.moveTo(18.6, 15.4);
    c.lineTo(18.6, 20.6);
    c.moveTo(16, 18);
    c.lineTo(21.2, 18);
    c.stroke();
  },
  motion(c, fill, knock) {
    fillOr(c, fill, () => rrect(c, 4, 4.4, 12.6, 16, 2.6));
    c.beginPath();
    circle(c, 10.3, 10.4, 2.8);
    if (fill) {
      c.fillStyle = knock;
      c.fill();
    } else c.stroke();
    c.beginPath();
    circle(c, 10.3, 16.4, 1);
    c.fillStyle = fill ? knock : (c.strokeStyle as string);
    c.fill();
    stroke(c, () => {
      c.moveTo(19, 8.4);
      c.quadraticCurveTo(20.6, 12.4, 19, 16.4);
      c.moveTo(21.6, 6.4);
      c.quadraticCurveTo(24, 12.4, 21.6, 18.4);
    });
  },
  arrowUp(c) {
    stroke(c, () => {
      c.moveTo(12, 19.5);
      c.lineTo(12, 5);
      c.moveTo(6, 11);
      c.lineTo(12, 5);
      c.lineTo(18, 11);
    });
  },
  grid(c, fill) {
    fillOr(c, fill, () => {
      rrect(c, 3.6, 3.6, 7, 7, 1.6);
      rrect(c, 13.4, 3.6, 7, 7, 1.6);
      rrect(c, 3.6, 13.4, 7, 7, 1.6);
      rrect(c, 13.4, 13.4, 7, 7, 1.6);
    });
  },
  book(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(12, 6.2);
      c.bezierCurveTo(9.4, 4.6, 6, 4.3, 3, 5.1);
      c.lineTo(3, 19);
      c.bezierCurveTo(6, 18.2, 9.4, 18.5, 12, 20);
      c.bezierCurveTo(14.6, 18.5, 18, 18.2, 21, 19);
      c.lineTo(21, 5.1);
      c.bezierCurveTo(18, 4.3, 14.6, 4.6, 12, 6.2);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(12, 6.2);
      c.lineTo(12, 20);
    });
  },
  feather(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(20, 3.6);
      c.bezierCurveTo(13.6, 3.8, 8.2, 8.8, 7.2, 16.4);
      c.lineTo(7.6, 17.4);
      c.bezierCurveTo(14.8, 16.8, 19.6, 11.4, 20, 3.6);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(4.2, 20.6);
      c.lineTo(15.4, 8.6);
    });
  },
  leaf(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(4.6, 19.4);
      c.bezierCurveTo(3.6, 11.2, 9, 4.8, 20.2, 3.8);
      c.bezierCurveTo(20.4, 14, 14.2, 19.8, 4.6, 19.4);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(4.6, 19.4);
      c.bezierCurveTo(8.6, 14.6, 12.6, 10.8, 16.8, 7.6);
    });
  },
  flight(c) {
    stroke(c, () => {
      c.moveTo(2.6, 10.4);
      c.bezierCurveTo(5.8, 7.4, 9.2, 8.2, 12, 12.6);
      c.bezierCurveTo(14.8, 8.2, 18.2, 7.4, 21.4, 10.4);
    });
    stroke(c, () => {
      c.moveTo(8.2, 17);
      c.bezierCurveTo(9.6, 15.8, 10.9, 16.2, 12, 17.8);
      c.bezierCurveTo(13.1, 16.2, 14.4, 15.8, 15.8, 17);
    });
  },
  duo(c, fill) {
    fillOr(c, fill, () => {
      circle(c, 8.6, 12.4, 5.2);
    });
    fillOr(c, fill, () => {
      circle(c, 15.4, 12.4, 5.2);
    });
  },
  photo(c, fill, knock) {
    fillOr(c, fill, () => rrect(c, 3, 4, 18, 16, 3));
    const col = fill ? knock : (c.strokeStyle as string);
    c.strokeStyle = col;
    stroke(c, () => {
      c.moveTo(3.6, 17.6);
      c.lineTo(9, 11.6);
      c.lineTo(13, 15.4);
      c.lineTo(15.6, 12.8);
      c.lineTo(20.4, 17.4);
    });
    c.beginPath();
    circle(c, 15.6, 8.6, 1.7);
    c.fillStyle = col;
    c.fill();
  },
  seed(c, fill) {
    fillOr(c, fill, () => {
      c.ellipse(12, 12, 4.6, 8, 0.5, 0, Math.PI * 2);
    });
  },
  bag(c, fill, knock, color) {
    DRAW.shop(c, fill, knock, color);
  },
  gloves(c) {
    stroke(c, () => rrect(c, 6, 9, 12.4, 9.4, 3));
    c.lineWidth = 2.6;
    stroke(c, () => {
      for (const x of [8.2, 11, 13.8, 16.4]) {
        c.moveTo(x, 9);
        c.lineTo(x, 6.2);
      }
      c.moveTo(6, 13.4);
      c.lineTo(3.4, 10.8);
    });
    c.lineWidth = 1.9;
    stroke(c, () => {
      c.moveTo(6.6, 18.4);
      c.lineTo(6.6, 21);
      c.lineTo(17.8, 21);
      c.lineTo(17.8, 18.4);
      c.moveTo(6.6, 19.7);
      c.lineTo(17.8, 19.7);
    });
  },
  stabilizer(c) {
    stroke(c, () => rrect(c, 9, 2.8, 6.6, 11, 1.6));
    stroke(c, () => {
      c.moveTo(5.6, 7.4);
      c.bezierCurveTo(5.6, 13.6, 18.8, 13.6, 18.8, 7.4);
      c.moveTo(12.3, 13.8);
      c.lineTo(12.3, 16.2);
    });
    stroke(c, () => rrect(c, 10, 16.2, 4.6, 5.4, 1.4));
  },
  silent(c) {
    stroke(c, () => circle(c, 10, 12, 6.8));
    c.beginPath();
    circle(c, 10, 12, 3.6);
    c.fill();
    stroke(c, () => {
      c.moveTo(18.4, 9);
      c.quadraticCurveTo(19.8, 12, 18.4, 15);
      c.moveTo(16.2, 4.2);
      c.lineTo(22, 19.8);
    });
  },
  tube(c) {
    stroke(c, () => {
      c.moveTo(12, 1.6);
      c.lineTo(12, 3.6);
    });
    stroke(c, () => {
      c.ellipse(12, 4.8, 4.6, 1.6, 0, 0, Math.PI * 2);
    });
    stroke(c, () => rrect(c, 8.4, 4.8, 7.2, 15.6, 1.6));
    stroke(c, () => {
      c.moveTo(4.6, 15.6);
      c.lineTo(19.4, 15.6);
      c.moveTo(8.4, 20.4);
      c.lineTo(15.6, 20.4);
    });
    c.beginPath();
    circle(c, 12, 9.6, 1.1);
    circle(c, 12, 13.2, 1.1);
    c.fill();
  },
  brace(c) {
    stroke(c, () => rrect(c, 3.6, 7.4, 16.8, 9.8, 3.2));
    c.lineWidth = 2.4;
    stroke(c, () => {
      c.moveTo(9, 7.4);
      c.lineTo(9, 17.2);
      c.moveTo(15, 7.4);
      c.lineTo(15, 17.2);
    });
    c.lineWidth = 1.9;
    stroke(c, () => {
      c.moveTo(5.6, 20.4);
      c.lineTo(18.4, 20.4);
      c.moveTo(5.6, 4.2);
      c.lineTo(18.4, 4.2);
    });
  },
  burst(c) {
    stroke(c, () => rrect(c, 9, 4, 12, 12, 2));
    stroke(c, () => {
      c.moveTo(6.4, 7.4);
      c.lineTo(6.4, 17.4);
      c.arcTo(6.4, 18.8, 7.8, 18.8, 1.4);
      c.lineTo(17.6, 18.8);
      c.moveTo(3.4, 10.4);
      c.lineTo(3.4, 20.2);
      c.arcTo(3.4, 21.6, 4.8, 21.6, 1.4);
      c.lineTo(14.6, 21.6);
    });
  },
  lens(c) {
    stroke(c, () => circle(c, 13.4, 12, 7.6));
    stroke(c, () => circle(c, 13.4, 12, 4));
    stroke(c, () => {
      c.arc(13.4, 12, 5.8, -2.6, -1.8);
    });
    stroke(c, () => rrect(c, 2.6, 9.4, 3.2, 5.2, 1));
  },
  pinecone(c) {
    stroke(c, () => {
      c.moveTo(12, 1.6);
      c.lineTo(12, 4.6);
    });
    stroke(c, () => c.ellipse(12, 13.2, 5.8, 8.2, 0, 0, Math.PI * 2));
    stroke(c, () => {
      for (const y of [9, 12.6, 16.2]) {
        c.moveTo(7.6, y - 1.6);
        c.lineTo(12, y + 0.6);
        c.lineTo(16.4, y - 1.6);
      }
    });
  },
  bath(c) {
    stroke(c, () => {
      c.moveTo(3.2, 9.4);
      c.lineTo(20.8, 9.4);
      c.bezierCurveTo(20.8, 13.2, 16.8, 15.2, 12, 15.2);
      c.bezierCurveTo(7.2, 15.2, 3.2, 13.2, 3.2, 9.4);
      c.closePath();
      c.moveTo(10.4, 15.2);
      c.lineTo(9.6, 20.4);
      c.moveTo(13.6, 15.2);
      c.lineTo(14.4, 20.4);
      c.moveTo(6.8, 20.6);
      c.lineTo(17.2, 20.6);
      c.moveTo(8, 11.6);
      c.bezierCurveTo(10, 12.4, 14, 12.4, 16, 11.6);
    });
    c.beginPath();
    c.ellipse(16.6, 5.4, 1.2, 1.9, 0.2, 0, Math.PI * 2);
    c.fill();
  },
  birdhouse(c) {
    stroke(c, () => {
      c.moveTo(3, 9.8);
      c.lineTo(12, 3);
      c.lineTo(21, 9.8);
      c.moveTo(5.6, 8.4);
      c.lineTo(5.6, 16.6);
      c.lineTo(18.4, 16.6);
      c.lineTo(18.4, 8.4);
      c.moveTo(12, 16.6);
      c.lineTo(12, 22);
    });
    stroke(c, () => circle(c, 12, 11.4, 2.2));
  },
  fast(c) {
    stroke(c, () => circle(c, 14, 12, 7.6));
    stroke(c, () => {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + 0.3;
        c.moveTo(14 + Math.cos(a) * 2.6, 12 + Math.sin(a) * 2.6);
        c.lineTo(14 + Math.cos(a + 1.1) * 7.4, 12 + Math.sin(a + 1.1) * 7.4);
      }
      c.moveTo(1.6, 8.6);
      c.lineTo(4.6, 8.6);
      c.moveTo(1, 12);
      c.lineTo(4.2, 12);
      c.moveTo(1.6, 15.4);
      c.lineTo(4.6, 15.4);
    });
  },
  plus(c) {
    stroke(c, () => {
      c.moveTo(12, 5);
      c.lineTo(12, 19);
      c.moveTo(5, 12);
      c.lineTo(19, 12);
    });
  },
  coin(c, fill) {
    fillOr(c, fill, () => circle(c, 12, 12, 8.6));
    stroke(c, () => circle(c, 12, 12, 5.6));
  },
  watch(c, fill, knock) {
    // A chunky smartwatch: strap above and below, a squarish face.
    stroke(c, () => {
      c.moveTo(8.6, 6.4);
      c.lineTo(9.4, 2.6);
      c.lineTo(14.6, 2.6);
      c.lineTo(15.4, 6.4);
      c.moveTo(8.6, 17.6);
      c.lineTo(9.4, 21.4);
      c.lineTo(14.6, 21.4);
      c.lineTo(15.4, 17.6);
    });
    fillOr(c, fill, () => rrect(c, 5.6, 6, 12.8, 12, 3.4));
    const col = fill ? knock : (c.strokeStyle as string);
    c.strokeStyle = col;
    stroke(c, () => {
      c.moveTo(12, 9);
      c.lineTo(12, 12.2);
      c.lineTo(14.4, 13.6);
    });
    c.strokeStyle = fill ? (c.fillStyle as string) : col;
    stroke(c, () => {
      c.moveTo(18.4, 10.4);
      c.lineTo(19.8, 10.4);
    });
  },
  can(c, fill, knock) {
    // A tall drink can with a bolt.
    fillOr(c, fill, () => {
      c.moveTo(7.4, 5.2);
      c.lineTo(8.4, 3.4);
      c.lineTo(15.6, 3.4);
      c.lineTo(16.6, 5.2);
      c.lineTo(16.6, 19.6);
      c.lineTo(15.6, 21);
      c.lineTo(8.4, 21);
      c.lineTo(7.4, 19.6);
      c.closePath();
    });
    c.beginPath();
    c.moveTo(12.9, 7.6);
    c.lineTo(9.9, 12.6);
    c.lineTo(12.2, 12.6);
    c.lineTo(11.1, 16.8);
    c.lineTo(14.2, 11.4);
    c.lineTo(11.9, 11.4);
    c.closePath();
    c.fillStyle = fill ? knock : (c.strokeStyle as string);
    c.fill();
  },
  filter(c, fill, knock) {
    // Three overlapping circles: the filter picker.
    c.save();
    if (fill) c.globalAlpha = 0.55;
    for (const [x, y] of [[9, 9.4], [15, 9.4], [12, 14.6]] as const) {
      c.beginPath();
      circle(c, x, y, 5.4);
      if (fill) c.fill();
    }
    c.restore();
    for (const [x, y] of [[9, 9.4], [15, 9.4], [12, 14.6]] as const) stroke(c, () => circle(c, x, y, 5.4));
    void knock;
  },
  quote(c, fill, knock) {
    // A speech bubble with quote marks: a caption you were told to write.
    fillOr(c, fill, () => {
      c.moveTo(4, 5);
      c.lineTo(20, 5);
      c.arcTo(21.4, 5, 21.4, 6.4, 1.4);
      c.lineTo(21.4, 15.6);
      c.arcTo(21.4, 17, 20, 17, 1.4);
      c.lineTo(10, 17);
      c.lineTo(6, 20.6);
      c.lineTo(6, 17);
      c.lineTo(4, 17);
      c.arcTo(2.6, 17, 2.6, 15.6, 1.4);
      c.lineTo(2.6, 6.4);
      c.arcTo(2.6, 5, 4, 5, 1.4);
      c.closePath();
    });
    c.fillStyle = fill ? knock : (c.strokeStyle as string);
    for (const x of [8.6, 13.6]) {
      c.beginPath();
      c.arc(x, 10.2, 1.5, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(x + 1.5, 10.2);
      c.quadraticCurveTo(x + 1.4, 12.8, x - 0.6, 13.6);
      c.lineWidth = 1.4;
      c.strokeStyle = c.fillStyle;
      c.stroke();
    }
  },
  frame(c, fill) {
    // Viewfinder corners around a product box.
    stroke(c, () => {
      c.moveTo(3, 8);
      c.lineTo(3, 3);
      c.lineTo(8, 3);
      c.moveTo(16, 3);
      c.lineTo(21, 3);
      c.lineTo(21, 8);
      c.moveTo(21, 16);
      c.lineTo(21, 21);
      c.lineTo(16, 21);
      c.moveTo(8, 21);
      c.lineTo(3, 21);
      c.lineTo(3, 16);
    });
    fillOr(c, fill, () => rrect(c, 8.6, 7.6, 6.8, 9.4, 1.4));
  },
  moon(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(15.4, 3.6);
      c.bezierCurveTo(10.2, 4.4, 7.4, 9.6, 9.4, 14.4);
      c.bezierCurveTo(11.2, 18.6, 16, 20.6, 20.4, 18.4);
      c.bezierCurveTo(18.8, 20.6, 15.8, 21.8, 12.8, 21.6);
      c.bezierCurveTo(7.4, 21.2, 3.4, 16.8, 3.6, 11.6);
      c.bezierCurveTo(3.8, 7.2, 7.4, 3.6, 12, 3.4);
      c.bezierCurveTo(13.2, 3.3, 14.4, 3.4, 15.4, 3.6);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(18, 5.2);
      c.lineTo(18, 8.6);
      c.moveTo(16.3, 6.9);
      c.lineTo(19.7, 6.9);
    });
  },
  megaphone(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(4, 9.4);
      c.lineTo(9, 9.4);
      c.lineTo(18.6, 4.4);
      c.lineTo(18.6, 19.6);
      c.lineTo(9, 14.6);
      c.lineTo(4, 14.6);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(7.4, 14.8);
      c.lineTo(8.8, 20);
      c.lineTo(11.4, 20);
      c.lineTo(10.6, 15.6);
      c.moveTo(21.4, 10);
      c.lineTo(21.4, 14);
    });
  },
  tag(c, fill, knock) {
    // A name tag on a string.
    fillOr(c, fill, () => {
      c.moveTo(3.4, 9);
      c.lineTo(8.6, 4.4);
      c.lineTo(20.6, 4.4);
      c.arcTo(21.6, 4.4, 21.6, 5.4, 1);
      c.lineTo(21.6, 18.6);
      c.arcTo(21.6, 19.6, 20.6, 19.6, 1);
      c.lineTo(8.6, 19.6);
      c.lineTo(3.4, 15);
      c.closePath();
    });
    c.beginPath();
    circle(c, 8.4, 12, 1.6);
    c.fillStyle = fill ? knock : (c.strokeStyle as string);
    if (fill) c.fill();
    else c.stroke();
    c.strokeStyle = fill ? knock : (c.strokeStyle as string);
    stroke(c, () => {
      c.moveTo(12.4, 10.2);
      c.lineTo(18.4, 10.2);
      c.moveTo(12.4, 13.8);
      c.lineTo(16.6, 13.8);
    });
  },
  bell(c, fill) {
    fillOr(c, fill, () => {
      c.moveTo(5, 17);
      c.bezierCurveTo(6.4, 15.4, 6.4, 13.4, 6.4, 10.6);
      c.bezierCurveTo(6.4, 7, 8.8, 4.4, 12, 4.4);
      c.bezierCurveTo(15.2, 4.4, 17.6, 7, 17.6, 10.6);
      c.bezierCurveTo(17.6, 13.4, 17.6, 15.4, 19, 17);
      c.closePath();
    });
    stroke(c, () => {
      c.moveTo(10, 20);
      c.quadraticCurveTo(12, 21.6, 14, 20);
    });
  },
};

/** The icon for a shop item, chosen from its id. */
export function shopIcon(id: string): IconName {
  const s = id.toLowerCase();
  if (s.includes('glove')) return 'gloves';
  if (s.includes('stabil') || s.includes('grip')) return 'stabilizer';
  if (s.includes('silent')) return 'silent';
  if (s.includes('fast')) return 'fast';
  if (s.includes('tube')) return 'tube';
  if (s.includes('brace')) return 'brace';
  if (s.includes('burst')) return 'burst';
  if (s.includes('lens') || s.includes('zoom')) return 'lens';
  if (s.includes('pine')) return 'pinecone';
  if (s.includes('bath')) return 'bath';
  if (s.includes('motion') || s.includes('cam')) return 'motion';
  if (s.includes('house') || s.includes('platform')) return 'birdhouse';
  return 'bag';
}

/** Icon for a photo tag. */
export function tagIcon(tag: string): IconName | null {
  switch (tag) {
    case 'HAND-FED': return 'hand';
    case 'WINGS OPEN': return 'wings';
    case 'LIFER': return 'sparkle';
    case 'MOTION CAM': return 'motion';
    case 'IN FLIGHT': return 'flight';
    case 'DUO': return 'duo';
    default: return null;
  }
}

// ---------------------------------------------------------------- seeds

/** Colours of each seed, for chips and piles. */
export const SEED_TINT: Record<SeedId, { bg: string; ink: string }> = {
  millet: { bg: '#f4ead2', ink: '#9b7a3e' },
  sunflower: { bg: '#efe8dc', ink: '#6f6252' },
  nyjer: { bg: '#e6e4dc', ink: '#2c2a26' },
  mealworm: { bg: '#f3e3c8', ink: '#9c6a2a' },
  golden: { bg: '#f8e8bc', ink: '#b07a10' },
};

/** A small pile of seed in a size×size box at (x, y). Same seed, same pile. */
export function seedPile(ctx: Ctx, seed: SeedId, x: number, y: number, size: number): void {
  const r = rng(seed.length * 977 + seed.charCodeAt(0));
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  const s = size / 48;
  ctx.scale(s, s);
  // Soft shadow under the pile.
  ctx.fillStyle = 'rgba(70, 50, 20, 0.12)';
  ctx.beginPath();
  ctx.ellipse(0, 13, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  const n = seed === 'nyjer' ? 46 : seed === 'mealworm' ? 9 : seed === 'golden' ? 26 : seed === 'sunflower' ? 18 : 40;
  const spots: { px: number; py: number; k: number; a: number }[] = [];
  for (let i = 0; i < n; i++) {
    // Mound: wider at the bottom.
    const t = r();
    const py = 12 - t * t * 20;
    const half = 17 * (1 - ((12 - py) / 22) ** 1.6);
    spots.push({ px: (r() * 2 - 1) * half, py: py + (r() - 0.5) * 2, k: r(), a: r() * Math.PI });
  }
  spots.sort((a, b) => a.py - b.py);
  for (const p of spots) {
    ctx.save();
    ctx.translate(p.px, p.py);
    ctx.rotate(p.a);
    switch (seed) {
      case 'millet': {
        const col = p.k < 0.55 ? '#efe0b4' : p.k < 0.8 ? '#d9b26a' : '#b5653a';
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,60,20,0.35)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
        break;
      }
      case 'sunflower': {
        ctx.fillStyle = p.k < 0.5 ? '#e6dccb' : '#d4c6ae';
        ctx.beginPath();
        ctx.ellipse(0, 0, 2.8, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(80,65,45,0.45)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        break;
      }
      case 'nyjer': {
        ctx.fillStyle = p.k < 0.7 ? '#26231f' : '#4a4038';
        ctx.beginPath();
        ctx.ellipse(0, 0, 1, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'mealworm': {
        ctx.strokeStyle = '#b97f35';
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-7, 0);
        ctx.bezierCurveTo(-3, -4, 3, 4, 7, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(120,70,20,0.55)';
        ctx.lineWidth = 0.7;
        for (let i = -5; i <= 5; i += 2) {
          ctx.beginPath();
          ctx.moveTo(i, -2);
          ctx.lineTo(i + 0.4, 2);
          ctx.stroke();
        }
        break;
      }
      case 'golden': {
        if (p.k < 0.35) {
          ctx.fillStyle = '#f1e6c6';
          ctx.beginPath();
          ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.k < 0.6) {
          ctx.fillStyle = '#c98a3c';
          ctx.beginPath();
          ctx.ellipse(0, 0, 3.4, 4.4, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.k < 0.8) {
          ctx.fillStyle = '#c2412e';
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.6, 3.4, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#e8b52c';
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.2, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }
    ctx.restore();
  }
  if (seed === 'golden') {
    ctx.fillStyle = '#e7a823';
    ctx.beginPath();
    starPath(ctx as Ctx, 15, -12, 5.4, 2);
    ctx.fill();
  }
  ctx.restore();
}
