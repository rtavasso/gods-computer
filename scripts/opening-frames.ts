// Still frames of the opening's field samples, drawn by the game's own painter
// and HUD with no browser, for a quick look at a change to the field's look.
//
//   npm run opening-frames                      every field sample at 1366x820
//   npm run opening-frames -- --size=390x844    at a phone's size
//   npm run opening-frames -- --only=universe   one sample
//
// Writes reports/out/opening/<size>/<sample>.png at the window's CSS size.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createPainter, createView, paintField } from '../src/opening/render.ts';
import { OPENING_SAMPLES } from '../src/opening/samples.ts';
import { drawCursor, drawHud, type UiState } from '../src/opening/ui.ts';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const [w, h] = (arg('size') ?? '1366x820').split('x').map(Number) as [number, number];
const only = arg('only');
const T = 12.5;

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function png(width: number, height: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const view = createView(w, h);
const dir = join('reports', 'out', 'opening', `${w}x${h}`);
mkdirSync(dir, { recursive: true });
for (const sample of OPENING_SAMPLES) {
  if (only && sample.id !== only) continue;
  const b = sample.build();
  if (b.mode !== 'field') continue;
  const p = createPainter(view);
  const ui: UiState = {
    placing: b.placing,
    menu: b.menu,
    cursor: b.cursor
      ? { x: b.cursor.x - view.ox, y: b.cursor.y - view.oy, visible: true, down: b.cursor.down }
      : { x: 0, y: 0, visible: false, down: false },
    tips: [],
  };
  paintField(p, b.sim, { t: T, selected: b.menu });
  drawHud(p.buf, b.sim, view, ui, T);
  drawCursor(p.buf, ui, T, ui.cursor.down);
  // scale up nearest-neighbour to the window's CSS size
  const W = view.bw * view.scale;
  const H = view.bh * view.scale;
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const si = (Math.floor(y / view.scale) * view.bw + Math.floor(x / view.scale)) * 4;
      const di = (y * W + x) * 4;
      out[di] = p.buf.data[si] ?? 0;
      out[di + 1] = p.buf.data[si + 1] ?? 0;
      out[di + 2] = p.buf.data[si + 2] ?? 0;
      out[di + 3] = 255;
    }
  writeFileSync(join(dir, `${sample.id}.png`), png(W, H, out));
  console.log(`${sample.id}: ${W}x${H} (${view.bw}x${view.bh} cells at ${view.scale} px)`);
}
