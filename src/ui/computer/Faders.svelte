<script lang="ts">
  // The shared constants as faders (brief: "Shared constants"). Moving one
  // changes the build on the faders, not the running one: it is compiled,
  // and paid for, when you jump back into a game. Beside each slot, a band
  // per game: where that game stays stable (D-025).
  import { tip } from './tip.ts';
  import { SHARED_CONSTANTS } from '../../core/build.ts';
  import { seven, sevenWidth } from '../px/art.ts';
  import { BODY, gameColor, P, shade, textWidth, type Px } from '../px/kit.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import { faders, fmtShared, pendingBuild, type Fader } from './view.ts';

  let { game }: { game: Game } = $props();

  const view = $derived.by(() => {
    void game.frame;
    // A fader nothing reads yet stays out of sight (D-034); one a universe reads but isn't installed shows sealed.
    return faders(game.state, pendingBuild(game.state, game.draft)).filter((f) => !f.locked || f.sealed === 'Install it');
  });

  const W = 80;
  const H = 100;
  const TOP = 9;
  const L = H - TOP - 5;
  const SLOT_X = 24;
  const BANDS_X = 42;

  const yOf = (t: number) => Math.round(TOP + (1 - t) * L);

  function drawTrack(p: Px, f: Fader): void {
    const t = (v: number) => (v - f.min) / (f.max - f.min);
    // Ticks and their numbers.
    for (const k of f.ticks) {
      const y = yOf(k.at);
      p.text(17 - textWidth(k.label, BODY), y - 3, k.label, P.ink2);
      p.hline(18, y, 3, P.ink2);
    }
    for (let i = 1; i < 8; i++) if (i % 4) p.px(19, yOf(i / 8), P.cream_dk);
    // The slot.
    p.rect(SLOT_X, TOP - 1, 4, L + 3, P.ink);
    p.rect(SLOT_X + 1, TOP, 2, L + 1, '#141210');
    // A band per game, its colour chip on top.
    f.bands.forEach((b, i) => {
      const x = BANDS_X + i * 6;
      const col = gameColor(b.id);
      p.rect(x, 1, 4, 4, col);
      p.frame(x - 1, 0, 6, 6, P.ink);
      p.rect(x - 1, TOP - 1, 6, L + 3, P.ink);
      p.rect(x, TOP, 4, L + 1, '#1a1612');
      const y0 = yOf(b.hi);
      const y1 = yOf(b.lo);
      if (b.open) p.dither(x, y0, 4, y1 - y0 + 1, shade(col, 0.15), 0.5);
      else {
        p.rect(x, y0, 4, y1 - y0 + 1, col);
        p.hline(x, y0, 4, shade(col, -0.4));
        p.hline(x, y1, 4, shade(col, 0.4));
      }
    });
    const right = BANDS_X + Math.max(1, f.bands.length) * 6;
    // Where the build is now, if the faders moved.
    if (f.value !== f.was) {
      const y = yOf(t(f.was));
      for (let x = 17; x < right + 1; x += 2) p.px(x, y, P.red);
    }
    // The line across the bands, and the knob.
    const y = yOf(t(f.value));
    p.hline(SLOT_X + 4, y, right - SLOT_X - 4, P.ink);
    p.rect(SLOT_X - 8, y - 3, 20, 7, P.ink);
    p.rect(SLOT_X - 7, y - 2, 18, 5, '#6a5f52');
    p.hline(SLOT_X - 7, y - 2, 18, '#9a8f80');
    p.hline(SLOT_X - 5, y, 14, P.cream_hi);
    p.hline(SLOT_X - 7, y + 2, 18, '#463d33');
  }

  function drawSealed(p: Px): void {
    p.rect(SLOT_X, TOP - 1, 4, L + 3, P.cream_dk);
    p.dither(BANDS_X - 1, TOP - 1, 20, L + 3, P.cream_lo, 0.5);
    p.rect(SLOT_X - 8, TOP + L - 3, 20, 7, P.cream_dk);
  }

  /** The fader being dragged. */
  let dragging: string | null = null;

  function snap(f: Fader, v: number): number {
    const c = Math.min(f.max, Math.max(f.min, v));
    return Number((f.min + Math.round((c - f.min) / f.step) * f.step).toFixed(6));
  }

  function key(e: KeyboardEvent, f: Fader): void {
    const steps: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 };
    let v: number | null = null;
    if (e.key in steps) v = f.value + steps[e.key]! * f.step;
    else if (e.key === 'Home') v = f.min;
    else if (e.key === 'End') v = f.max;
    if (v === null) return;
    e.preventDefault();
    set(f, snap(f, v));
  }

  function at(e: PointerEvent, f: Fader): number {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = r.height > 0 ? 1 - (e.clientY - r.top) / r.height : 0;
    return snap(f, f.min + Math.min(1, Math.max(0, t)) * (f.max - f.min));
  }

  function grab(e: PointerEvent, f: Fader): void {
    if (e.button !== 0) return;
    dragging = f.id;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    set(f, at(e, f));
  }

  function drag(e: PointerEvent, f: Fader): void {
    if (dragging !== f.id) return;
    const v = at(e, f);
    if (v !== f.value) set(f, v);
  }

  function release(): void {
    dragging = null;
  }

  function set(f: Fader, raw: number): void {
    const build = pendingBuild(game.state, game.draft);
    build[f.id] = raw;
    const same = SHARED_CONSTANTS.every((d) => (build[d.id] ?? d.default) === (game.state.shared[d.id] ?? d.default));
    game.draft = same ? null : build;
    game.bump();
  }
</script>

<section class="faders raised" aria-labelledby="faders-h">
  <h2 id="faders-h" class="sr">Shared constants</h2>
  <div class="cols">
    {#each view as f (f.id)}
      <div class="fader" class:locked={f.locked} data-testid={`fader-${f.id}`}>
        <p class="head name">{f.name}</p>
        {#if f.locked}
          <p class="sealed">{f.sealed}</p>
          <Sprite w={W} h={H} key="sealed" draw={drawSealed} />
        {:else}
          <Sprite w={sevenWidth(f.shown)} h={19} key={f.shown} label={`${f.name} ${f.shown}`} draw={(p) => seven(p, 0, 0, f.shown)} />
          <div class="track">
            <Sprite w={W} h={H} key={`${f.value}|${f.was}|${f.bands.map((b) => b.id).join()}`} draw={(p) => drawTrack(p, f)} />
            <div
              class="hit"
              role="slider"
              tabindex="0"
              aria-label={f.name}
              aria-orientation="vertical"
              aria-valuemin={f.min}
              aria-valuemax={f.max}
              aria-valuenow={f.value}
              aria-valuetext={f.value === f.was ? f.shown : `${f.shown}, was ${fmtShared(f.id, f.was)}`}
              use:tip={f.description}
              style:top={`calc(var(--u) * ${TOP}px)`}
              style:height={`calc(var(--u) * ${L}px)`}
              onkeydown={(e) => key(e, f)}
              onpointerdown={(e) => grab(e, f)}
              onpointermove={(e) => drag(e, f)}
              onpointerup={release}
              onpointercancel={release}
            ></div>
            {#if f.value !== f.was}<span class="was" style:top={`calc(var(--u) * ${yOf((f.was - f.min) / (f.max - f.min)) - 5}px)`}>was</span>{/if}
          </div>
        {/if}
      </div>
    {/each}
  </div>
  <p class="foot">Coloured bands: where each game stays stable</p>
</section>

<style>
  .faders {
    padding: calc(var(--u) * 6px) calc(var(--u) * 6px) calc(var(--u) * 4px);
    display: grid;
    gap: calc(var(--u) * 3px);
    min-width: 0;
  }
  .cols {
    display: flex;
    justify-content: space-around;
    gap: calc(var(--u) * 4px);
  }
  .fader {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: calc(var(--u) * 3px);
    padding: calc(var(--u) * 2px) calc(var(--u) * 2px) 0;
  }
  .fader:has(.hit:focus-visible) {
    outline: calc(var(--px) * 2) solid #2f6bff;
    outline-offset: var(--px);
  }
  .track {
    position: relative;
  }
  .hit {
    position: absolute;
    left: calc(var(--u) * 12px);
    width: calc(var(--u) * 28px);
    cursor: ns-resize;
    touch-action: none;
  }
  .hit:focus-visible {
    outline: none;
  }
  .was {
    position: absolute;
    right: 0;
    color: #b3261e;
    pointer-events: none;
  }
  .sealed {
    max-width: calc(var(--u) * 80px);
    text-align: center;
    color: var(--ink2);
  }
  .foot {
    text-align: center;
    color: var(--ink2);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  :global(.gc.phone) .faders {
    padding: calc(var(--u) * 4px) calc(var(--u) * 4px) calc(var(--u) * 3px);
  }
  :global(.gc.phone) .cols {
    justify-content: space-between;
    gap: calc(var(--u) * 2px);
  }
  :global(.gc.phone) .hit {
    min-width: 44px;
    left: calc(var(--u) * 26px - 22px);
  }
</style>
