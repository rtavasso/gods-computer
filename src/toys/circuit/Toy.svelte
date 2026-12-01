<script lang="ts">
  // The circuit toy's page: a board to wire, the forecast above it, the parts
  // tray beside it, and RUN. Building happens on 36 real buttons laid over the
  // canvas, so the board works by pointer, keyboard and screen reader alike.
  import { onMount } from 'svelte';
  import { BH, BW, CELL, drawBoard, drawForecast, drawPartIcon, drawRemoveIcon, FH, FW, MT, ML } from './draw.ts';
  import { EXAMPLES, KIND_KEYS, parseBoard } from './layouts.ts';
  import {
    cellName,
    COLS,
    FORECAST,
    finished,
    fmt,
    type Kind,
    KINDS,
    outcome,
    type Outcome,
    type Part,
    partName,
    PARTS,
    ROWS,
    type Run,
    sides,
    startRun,
    step,
    turned,
  } from './sim.ts';

  type Tool = Kind | 'remove';

  interface Props {
    board: (Part | null)[];
    /** Run to this tick and hold still (screenshots). */
    frozenAt?: number | null;
    onchange?: (board: (Part | null)[]) => void;
    /** The name on the board's header: the toy's own, or a universe's game. */
    title?: string;
    /** Called once each run ends, with how the board did (not in a frozen frame). */
    onresult?: (result: Outcome) => void;
  }
  let { board: initial, frozenAt = null, onchange, title = 'CIRCUIT TOY', onresult }: Props = $props();

  /** One tick, in milliseconds, at normal speed. */
  const TICK_MS = 120;

  // The board starts from the page's choice and is the toy's own from then on.
  // svelte-ignore state_referenced_locally
  let board = $state.raw<(Part | null)[]>(initial);
  let tool = $state<Tool>('wire');
  let run = $state.raw<Run | null>(null);
  let shownTick = $state(0);
  let result = $state<Outcome | null>(null);
  let fast = $state(false);
  let hover = $state<number | null>(null);
  let scale = $state(4);
  let frac = 0;

  let boardCanvas: HTMLCanvasElement | undefined = $state();
  let forecastCanvas: HTMLCanvasElement | undefined = $state();
  let stage: HTMLDivElement | undefined = $state();
  const icons: Record<string, HTMLCanvasElement | undefined> = $state({});

  const running = $derived(run !== null && result === null);
  const tools: { id: Tool; name: string; key: string }[] = [
    ...KINDS.map((k) => ({ id: k as Tool, name: PARTS[k].name, key: KIND_KEYS[k] })),
    { id: 'remove', name: 'Remove', key: 'X' },
  ];
  const about = $derived(tool === 'remove' ? 'Tap a part to take it off the board.' : PARTS[tool].about);
  const surgeSeconds = fmt(Math.round((FORECAST.surgeAt * TICK_MS) / 100) / 10);
  const placed = $derived(board.filter(Boolean).length);

  function turnName(p: Part): string {
    const s = sides(p).map((d) => 'NESW'[d]).join('');
    if (p.kind === 'wire') return s === 'EW' || s === 'WE' ? 'across' : s === 'NS' ? 'down' : `corner ${s}`;
    if (p.kind === 'splitter') return `legs ${s}`;
    return s === 'WE' || s === 'EW' ? 'across' : 'down';
  }

  function cellLabel(i: number): string {
    const p = board[i];
    const name = cellName(i % COLS, Math.floor(i / COLS));
    if (!p) return `${name}: empty`;
    const state = run?.parts[i];
    return `${name}: ${partName(p).toLowerCase()}, ${turnName(p)}${state?.blown ? ', blown' : ''}`;
  }

  const setAt = <T,>(a: readonly T[], i: number, v: T): T[] => a.map((x, k) => (k === i ? v : x));

  function edit(i: number) {
    if (running) return;
    if (result) stop();
    const p = board[i];
    let next: Part | null;
    if (tool === 'remove') next = null;
    else if (p && p.kind === tool) next = turned(p);
    else next = { kind: tool, turn: 0 };
    board = setAt(board, i, next);
    onchange?.(board);
    redraw();
  }

  function turnAt(i: number) {
    const p = board[i];
    if (!p || running) return;
    if (result) stop();
    board = setAt(board, i, turned(p));
    onchange?.(board);
    redraw();
  }

  export function start() {
    run = startRun(board);
    result = null;
    shownTick = 0;
    frac = 0;
    last = null;
    redraw();
  }

  function stop() {
    run = null;
    result = null;
    shownTick = 0;
    frac = 0;
    redraw();
  }

  function clear() {
    if (running) return;
    stop();
    board = board.map(() => null);
    onchange?.(board);
    redraw();
  }

  function load(rows: (Part | null)[]) {
    if (running) return;
    stop();
    board = rows;
    onchange?.(board);
    redraw();
  }

  function redraw() {
    const ctx = boardCanvas?.getContext('2d');
    if (ctx) drawBoard(ctx, board, run, { frac, hover, pulses: running || frozenAt !== null }, scale);
    const fc = forecastCanvas?.getContext('2d');
    if (fc) drawForecast(fc, run, FORECAST, frac, scale);
  }

  let last: number | null = null;
  let acc = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (!run) return;
    const dt = last === null ? 0 : Math.min(250, now - last);
    last = now;
    if (result === null) {
      const tick = TICK_MS / (fast ? 3 : 1);
      acc += dt;
      while (acc >= tick && !finished(run)) {
        step(run);
        acc -= tick;
      }
      frac = finished(run) ? 0 : acc / tick;
      shownTick = run.t;
      if (finished(run)) {
        result = outcome(run);
        acc = 0;
        onresult?.(result);
      }
    } else {
      // Keep the smoke drifting after the run, without moving the run on.
      frac = Math.min(frac + dt / TICK_MS, 60);
    }
    redraw();
  }
  let raf = 0;

  function resize() {
    if (!stage) return;
    const w = stage.clientWidth;
    const room = window.innerHeight - (window.innerWidth >= 900 ? 190 : 320);
    const byWidth = Math.floor(w / BW);
    const byHeight = Math.floor(room / (BH + FH + 4));
    scale = Math.max(2, Math.min(7, byWidth, Math.max(3, byHeight)));
  }

  function onkey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const kind = KINDS.find((x) => KIND_KEYS[x] === k);
    if (kind) tool = kind;
    else if (k === 'x') tool = 'remove';
    else if (k === 'r') {
      const el = document.activeElement as HTMLElement | null;
      const i = el?.dataset.cell;
      if (i !== undefined) turnAt(Number(i));
    } else return;
    e.preventDefault();
  }

  onMount(() => {
    resize();
    for (const k of KINDS) {
      const c = icons[k]?.getContext('2d');
      if (c) drawPartIcon(c, k);
    }
    const rc = icons.remove?.getContext('2d');
    if (rc) drawRemoveIcon(rc);
    if (frozenAt !== null) {
      run = startRun(board);
      while (run.t < frozenAt && !finished(run)) step(run);
      frac = finished(run) ? 0 : 0.5;
      shownTick = run.t;
      if (finished(run)) result = outcome(run);
    }
    redraw();
    if (frozenAt === null) raf = requestAnimationFrame(frame);
    const ro = new ResizeObserver(() => resize());
    if (stage) ro.observe(stage);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  });

  $effect(() => {
    // Redraw at a new size (the canvases' backing store changes with it).
    void scale;
    queueMicrotask(redraw);
  });

  /** For the browser tests. */
  export function snapshot() {
    return { board, tick: run?.t ?? 0, running, result, scale };
  }
</script>

<svelte:window onkeydown={onkey} />

<main class="toy" data-testid="circuit-toy" style:--s={scale}>
  <header>
    <h1>{title}</h1>
    <p>Wire IN to OUT, press RUN, and watch the board hold or blow when the surge comes through.</p>
  </header>

  <div class="bench">
    <div class="stage" bind:this={stage}>
      <div class="forecast">
        <p class="label">
          <span>FORECAST</span>
          <span class="dim">{FORECAST.amp} every {FORECAST.period} ticks · surge of {FORECAST.surgeAmp} at {surgeSeconds} s</span>
        </p>
        <div role="img" aria-label="Forecast: {FORECAST.amp} every {FORECAST.period} ticks, and one surge of {FORECAST.surgeAmp} at tick {FORECAST.surgeAt}">
          <canvas
            bind:this={forecastCanvas}
            width={FW * scale}
            height={FH * scale}
            style:width="{FW * scale}px"
            style:height="{FH * scale}px"
            aria-hidden="true"
          ></canvas>
        </div>
      </div>
      <div class="board" style:width="{BW * scale}px" style:height="{BH * scale}px">
        <canvas
          bind:this={boardCanvas}
          width={BW * scale}
          height={BH * scale}
          style:width="{BW * scale}px"
          style:height="{BH * scale}px"
          data-testid="board-canvas"
          aria-hidden="true"
        ></canvas>
        <div
          class="cells"
          role="group"
          aria-label="The board: 6 columns A to F, 6 rows 1 to 6. IN is left of row 2, OUT is right of row 5."
          style:left="{ML * scale}px"
          style:top="{MT * scale}px"
          style:width="{COLS * CELL * scale}px"
          style:height="{ROWS * CELL * scale}px"
        >
          {#each board as _, i (i)}
            <button
              type="button"
              class="cell"
              data-cell={i}
              data-testid="cell-{cellName(i % COLS, Math.floor(i / COLS))}"
              aria-label={cellLabel(i)}
              disabled={running}
              onclick={() => edit(i)}
              onpointerenter={() => {
                hover = i;
                redraw();
              }}
              onpointerleave={() => {
                hover = null;
                redraw();
              }}
            ></button>
          {/each}
        </div>
      </div>
      <p class="status" aria-live="polite" data-testid="status">
        {#if result}
          <strong class:held={result.held} class:blew={!result.held} data-testid="result">{result.headline}</strong>
          <span>{result.detail}</span>
        {:else if running}
          <strong>RUNNING</strong>
          <span>tick {shownTick} of {FORECAST.length}{shownTick < FORECAST.surgeAt ? ` · surge in ${fmt(Math.round(((FORECAST.surgeAt - shownTick) * TICK_MS) / 100) / 10)} s` : ''}</span>
        {:else}
          <strong>READY</strong>
          <span>{placed === 0 ? 'Pick a part, then tap the board to place it. Tap it again to turn it.' : `${placed} part${placed === 1 ? '' : 's'} on the board.`}</span>
        {/if}
      </p>
    </div>

    <aside class="panel">
      <section aria-labelledby="parts-h">
        <h2 id="parts-h">PARTS</h2>
        <div class="tray" role="toolbar" aria-label="Parts">
          {#each tools as t (t.id)}
            <button type="button" class="tk part" class:on={tool === t.id} aria-pressed={tool === t.id} data-testid="tool-{t.id}" onclick={() => (tool = t.id)}>
              <canvas bind:this={icons[t.id]} width={CELL} height={CELL} class="icon" aria-hidden="true"></canvas>
              <span class="name">{t.name}</span>
              <span class="kbd" aria-hidden="true">{t.key}</span>
            </button>
          {/each}
        </div>
        <p class="about">{about}</p>
      </section>

      <section class="run" aria-label="Run">
        {#if running}
          <button type="button" class="tk go" data-testid="stop" onclick={stop}>STOP</button>
        {:else}
          <button type="button" class="tk go" data-testid="run" onclick={start}>{result ? 'RUN AGAIN' : 'RUN'}</button>
        {/if}
        <button type="button" class="tk" aria-pressed={fast} data-testid="speed" onclick={() => (fast = !fast)}>SPEED {fast ? '×3' : '×1'}</button>
        <button type="button" class="tk" data-testid="clear" disabled={running || placed === 0} onclick={clear}>CLEAR</button>
      </section>

      <section aria-labelledby="ex-h">
        <h2 id="ex-h">EXAMPLES</h2>
        <ul class="examples">
          {#each EXAMPLES as e (e.id)}
            <li>
              <button type="button" class="tk ex" data-testid="example-{e.id}" disabled={running} onclick={() => load(parseBoard(e.rows))}>{e.name}</button>
              <span class="dim">{e.note}</span>
            </li>
          {/each}
        </ul>
      </section>
    </aside>
  </div>
</main>

<style>
  .toy {
    --silk: #e6eee2;
    --dim: #a9c4b4;
    --mask: #0d3a2b;
    --deep: #071d15;
    --gold: #d8b448;
    --hot: #ff6a48;
    min-height: 100vh;
    padding: 16px 20px 28px;
    background: var(--deep);
    color: var(--silk);
    font-family: 'GC Body', ui-monospace, monospace;
    font-size: 16px;
    line-height: 1.35;
  }
  header h1 {
    margin: 0;
    font-family: 'GC Head', 'GC Body', ui-monospace, monospace;
    font-size: 28px;
    font-weight: normal;
    letter-spacing: 2px;
    color: var(--gold);
  }
  header p {
    margin: 4px 0 14px;
    color: var(--dim);
    max-width: 60ch;
  }
  .bench {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(260px, 340px);
    gap: 24px;
    align-items: start;
  }
  .stage {
    min-width: 0;
  }
  .forecast {
    margin-bottom: 8px;
  }
  .label {
    margin: 0 0 4px;
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .dim {
    color: var(--dim);
  }
  canvas {
    display: block;
    image-rendering: pixelated;
  }
  .board {
    position: relative;
  }
  .board canvas {
    position: absolute;
    inset: 0;
  }
  .cells {
    position: absolute;
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    grid-template-rows: repeat(6, 1fr);
  }
  .cell {
    appearance: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    border-radius: 0;
  }
  .cell:disabled {
    cursor: default;
  }
  .cell:focus-visible {
    outline: 2px dashed var(--gold);
    outline-offset: -3px;
  }
  .status {
    margin: 10px 0 0;
    display: flex;
    gap: 10px;
    align-items: baseline;
    flex-wrap: wrap;
    min-height: 2.6em;
  }
  .status strong {
    font-family: 'GC Head', 'GC Body', ui-monospace, monospace;
    font-weight: normal;
    font-size: 20px;
    letter-spacing: 1px;
  }
  .status .held {
    color: #8ee59a;
  }
  .status .blew {
    color: var(--hot);
  }
  h2 {
    margin: 0 0 8px;
    font-family: 'GC Head', 'GC Body', ui-monospace, monospace;
    font-weight: normal;
    font-size: 16px;
    letter-spacing: 2px;
    color: var(--dim);
  }
  .panel {
    display: grid;
    gap: 22px;
  }
  .tray {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .tk {
    appearance: none;
    margin: 0;
    font: inherit;
    color: var(--silk);
    background: #134634;
    border: 2px solid var(--silk);
    border-radius: 0;
    box-shadow: 0 4px 0 #031009;
    padding: 6px 10px;
    min-height: 44px;
    cursor: pointer;
    text-align: left;
  }
  .tk:hover:not(:disabled) {
    background: #1a5a43;
  }
  .tk:active:not(:disabled),
  .tk[aria-pressed='true'] {
    transform: translateY(3px);
    box-shadow: 0 1px 0 #031009;
  }
  .tk:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .tk:focus-visible {
    outline: 2px dashed var(--gold);
    outline-offset: 3px;
  }
  .part {
    display: grid;
    grid-template-columns: 36px 1fr auto;
    gap: 8px;
    align-items: center;
  }
  .part.on {
    background: var(--silk);
    color: var(--mask);
  }
  .icon {
    width: 36px;
    height: 36px;
    image-rendering: pixelated;
  }
  .kbd {
    font-size: 13px;
    opacity: 0.7;
  }
  .about {
    margin: 10px 0 0;
    color: var(--dim);
    min-height: 2.7em;
  }
  .run {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .go {
    background: var(--gold);
    color: #1a1206;
    border-color: #f6de8a;
    font-family: 'GC Head', 'GC Body', ui-monospace, monospace;
    letter-spacing: 1px;
    min-width: 120px;
    text-align: center;
  }
  .go:hover:not(:disabled) {
    background: #f0cb5a;
  }
  .examples {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  .examples li {
    display: grid;
    gap: 4px;
  }
  .ex {
    justify-self: start;
  }
  @media (max-width: 899px) {
    .bench {
      grid-template-columns: minmax(0, 1fr);
    }
    .toy {
      padding: 12px 12px 24px;
    }
    header h1 {
      font-size: 22px;
    }
  }
</style>
