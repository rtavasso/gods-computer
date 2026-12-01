<script lang="ts">
  // Burn-In, universe one: eight forecasts, a draft each round, a board to wire,
  // and every board that holds sealed into a chip for the next. The run is
  // settled the moment RUN is pressed; what plays out on the board is a replay
  // of it, so leaving mid-run changes nothing.
  import { onMount } from 'svelte';
  import { BH, BW, CELL, drawBoard, drawChipIcon, drawForecast, drawPartIcon, drawRemoveIcon, FH, FW, ML, MT } from '../toys/circuit/draw.ts';
  import { KIND_KEYS } from '../toys/circuit/layouts.ts';
  import {
    type Chip,
    cellName,
    COLS,
    finished,
    fmt,
    type Kind,
    KINDS,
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
  } from '../toys/circuit/sim.ts';
  import {
    type BurnIn,
    chipLine,
    clearBoard,
    type Drafted,
    FUSES,
    inHand,
    type MilestoneId,
    newRun,
    offersOf,
    pick,
    roundOf,
    ROUNDS,
    roundsOf,
    runRound,
    setCell,
    settle,
    type Settled,
    STRESSES,
  } from './run.ts';

  interface Props {
    state: BurnIn;
    /** Screenshots: replay the board to this tick and hold still (96: the round's end). */
    frozenAt?: number | null;
    onchange?: (b: BurnIn) => void;
    /** Milestones earned, told once the replay that earned them ends. */
    onmilestone?: (ids: MilestoneId[]) => void;
  }
  let { state: initial, frozenAt = null, onchange, onmilestone }: Props = $props();

  const TICK_MS = 120;
  type Tool = Kind | 'remove' | `chip:${number}`;

  // svelte-ignore state_referenced_locally
  let b = $state.raw<BurnIn>(structuredClone(initial));
  let tool = $state<Tool>('wire');
  /** The run being shown: a replay of a settled round. */
  let replay = $state.raw<Run | null>(null);
  let settled = $state.raw<Settled | null>(null);
  /** The run as it stood before RUN settled it: shown until the player moves on. */
  let before = $state.raw<BurnIn | null>(null);
  /** The replay's tick, for the status line (the replay itself is mutated in place). */
  let at = $state(0);
  /** The replay is over and its result is on show. */
  let shown = $state(false);
  let fast = $state(false);
  let hover = $state<number | null>(null);
  let note = $state<string | null>(null);
  let scale = $state(4);
  let frac = 0;
  let pending: MilestoneId[] = [];

  let boardCanvas: HTMLCanvasElement | undefined = $state();
  let forecastCanvas: HTMLCanvasElement | undefined = $state();
  let stage: HTMLDivElement | undefined = $state();
  const icons: Record<string, HTMLCanvasElement | undefined> = $state({});

  /** The round on show: the one being replayed, until the player moves on. */
  const view = $derived(before ?? b);
  const round = $derived(roundOf(view));
  /** Fuses and the record change when the replay ends, not when RUN is pressed. */
  const fuses = $derived(before && !shown ? before.fuses : b.fuses);
  const best = $derived(before && !shown ? before.best : b.best);
  const ended = $derived((shown || !before) && (b.phase === 'done' || b.phase === 'over'));
  const rounds = $derived(roundsOf(b.seed));
  const playing = $derived(replay !== null && !shown);
  const building = $derived(b.phase === 'build' && replay === null);
  const offers = $derived(b.phase === 'draft' ? offersOf(b) : []);
  const board = $derived(replay ? replay.board : b.board);
  const f = $derived(round.forecast);
  const placed = $derived(b.board.filter(Boolean).length);

  const tools = $derived<{ id: Tool; name: string; key: string; count: string; left: boolean }[]>([
    ...KINDS.map((k) => ({
      id: k as Tool,
      name: PARTS[k].name,
      key: KIND_KEYS[k],
      count: k === 'wire' ? 'free' : `×${b.stock[k as Drafted]}`,
      left: k === 'wire' || b.stock[k as Drafted] > 0,
    })),
    { id: 'remove', name: 'Remove', key: 'X', count: '', left: true },
  ]);

  const chipOf = (t: Tool): Chip | undefined => (t.startsWith('chip:') ? b.chips.find((c) => `chip:${c.id}` === t) : undefined);
  const about = $derived.by(() => {
    if (tool === 'remove') return 'Tap a part to take it off the board and back into hand.';
    const c = chipOf(tool);
    if (c) return `Chip ${c.id}: ${chipLine(c)}. One way only, in at the dot.`;
    if (tool.startsWith('chip:')) return '';
    return PARTS[tool as Kind].about;
  });

  function forecastLine(): string {
    const parts = [`${f.amp} every ${f.period} ticks`, `surge of ${f.surgeAmp} at tick ${f.surgeAt}`];
    return parts.join(' · ');
  }

  function update(fn: (next: BurnIn) => void) {
    const next = structuredClone($state.snapshot(b) as BurnIn);
    fn(next);
    b = next;
    onchange?.(next);
    redraw();
  }

  function turnName(p: Part): string {
    const s = sides(p).map((d) => 'NESW'[d]).join('');
    if (p.kind === 'chip') return `in ${'NESW'[sides(p)[0]!]}, out ${'NESW'[sides(p)[1]!]}`;
    if (p.kind === 'wire') return s === 'EW' || s === 'WE' ? 'across' : s === 'NS' ? 'down' : `corner ${s}`;
    if (p.kind === 'splitter') return `legs ${s}`;
    return s === 'WE' || s === 'EW' ? 'across' : 'down';
  }

  function cellLabel(i: number): string {
    const p = board[i];
    const name = cellName(i % COLS, Math.floor(i / COLS));
    if (!p) return `${name}: empty`;
    const blown = replay?.parts[i]?.blown;
    return `${name}: ${partName(p).toLowerCase()}, ${turnName(p)}${blown ? ', blown' : ''}`;
  }

  function edit(i: number) {
    if (!building) return;
    note = null;
    const p = b.board[i] ?? null;
    let next: Part | null;
    if (tool === 'remove') next = null;
    else if (tool.startsWith('chip:')) {
      const c = chipOf(tool);
      if (p?.kind === 'chip' && `chip:${p.chip.id}` === tool) next = turned(p);
      else if (!c) return;
      else next = { kind: 'chip', turn: 0, chip: c };
    } else {
      const k = tool as Kind;
      next = p && p.kind === k ? turned(p) : { kind: k, turn: 0 };
    }
    if (next && !inHand(b, next) && !(p && next.kind === p.kind && (p.kind !== 'chip' || (next.kind === 'chip' && p.chip.id === next.chip.id)))) {
      note = next.kind === 'chip' ? 'That chip is already on the board.' : `No ${PARTS[next.kind as Kind].name.toLowerCase()}s left in hand.`;
      return;
    }
    update((n) => setCell(n, i, next));
    // A chip placed leaves the hand: pick the next one, or go back to wire.
    if (tool.startsWith('chip:') && !b.chips.some((c) => `chip:${c.id}` === tool)) tool = 'wire';
  }

  function turnAt(i: number) {
    const p = b.board[i];
    if (!p || !building) return;
    update((n) => setCell(n, i, turned(p)));
  }

  function choose(i: number) {
    update((n) => pick(n, i));
    tool = 'wire';
  }

  function go() {
    if (!building || placed === 0) return;
    const full = runRound(b);
    before = b;
    const n = structuredClone($state.snapshot(b) as BurnIn);
    const s = settle(n, full);
    b = n;
    onchange?.(n);
    settled = s;
    pending = s.earned;
    replay = startRun(full.board, full.forecast, full.pins);
    at = 0;
    shown = false;
    frac = 0;
    last = null;
    acc = 0;
    redraw();
  }

  function skip() {
    if (!replay) return;
    while (!finished(replay)) step(replay);
    at = replay.t;
    end();
  }

  function end() {
    shown = true;
    frac = 0;
    if (pending.length > 0) onmilestone?.(pending);
    pending = [];
    redraw();
  }

  function next() {
    replay = null;
    settled = null;
    before = null;
    shown = false;
    note = null;
    redraw();
  }

  function again() {
    update((n) => newRun(n, (n.seed * 1103515245 + 12345 + n.runs) >>> 0));
    next();
  }

  function clear() {
    if (!building) return;
    update((n) => clearBoard(n));
  }

  function redraw() {
    const ctx = boardCanvas?.getContext('2d');
    if (ctx) drawBoard(ctx, board, replay, { frac, hover: building ? hover : null, pulses: playing || frozenAt !== null, pins: round.pins }, scale);
    const fc = forecastCanvas?.getContext('2d');
    if (fc) drawForecast(fc, replay, f, frac, scale);
  }

  let last: number | null = null;
  let acc = 0;
  let raf = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (!replay) return;
    const dt = last === null ? 0 : Math.min(250, now - last);
    last = now;
    if (!shown) {
      const tick = TICK_MS / (fast ? 3 : 1);
      acc += dt;
      while (acc >= tick && !finished(replay)) {
        step(replay);
        acc -= tick;
      }
      at = replay.t;
      frac = finished(replay) ? 0 : acc / tick;
      if (finished(replay)) {
        acc = 0;
        end();
      }
    } else frac = Math.min(frac + dt / TICK_MS, 60);
    redraw();
  }

  function resize() {
    if (!stage) return;
    const w = stage.clientWidth;
    const room = window.innerHeight - (window.innerWidth >= 900 ? 250 : 380);
    const byWidth = Math.floor(w / BW);
    const byHeight = Math.floor(room / (BH + FH + 4));
    scale = Math.max(2, Math.min(7, byWidth, Math.max(3, byHeight)));
  }

  function onkey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || !building) return;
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

  function paintIcons() {
    for (const k of KINDS) {
      const c = icons[k]?.getContext('2d');
      if (c) drawPartIcon(c, k);
    }
    const rc = icons.remove?.getContext('2d');
    if (rc) drawRemoveIcon(rc);
    for (const chip of b.chips) {
      const c = icons[`chip:${chip.id}`]?.getContext('2d');
      if (c) drawChipIcon(c, chip);
    }
    for (const [i, offer] of offers.entries())
      for (const [j, k] of offer.entries()) {
        const c = icons[`offer:${i}:${j}`]?.getContext('2d');
        if (c) drawPartIcon(c, k);
      }
  }

  onMount(() => {
    resize();
    if (frozenAt !== null && b.phase === 'build' && placed > 0) {
      // A frame for the gallery: replay this board to the tick asked for, settling a copy only.
      const full = runRound(b);
      const copy = structuredClone($state.snapshot(b) as BurnIn);
      replay = startRun(full.board, full.forecast, full.pins);
      while (replay.t < frozenAt && !finished(replay)) step(replay);
      at = replay.t;
      if (finished(replay)) {
        settled = settle(copy, full);
        shown = true;
      }
      frac = finished(replay) ? 0 : 0.5;
    }
    redraw();
    if (frozenAt === null) raf = requestAnimationFrame(frame);
    const ro = new ResizeObserver(() => resize());
    if (stage) ro.observe(stage);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (pending.length > 0) onmilestone?.(pending);
    };
  });

  $effect(() => {
    void scale;
    void b;
    void offers;
    void shown;
    queueMicrotask(() => {
      redraw();
      paintIcons();
    });
  });

  const stressText = (id: string) => STRESSES[id as keyof typeof STRESSES];
  const resultText = (o: Outcome) => o.detail;

  /** For the browser tests. */
  export function snapshot() {
    return { state: b, playing, shown, result: shown ? settled?.outcome ?? null : null, scale };
  }
</script>

<svelte:window onkeydown={onkey} />

<main class="toy" data-testid="burn-in" style:--s={scale}>
  <header>
    <h1>BURN-IN</h1>
    <p class="meta" data-testid="run-meta">
      {#if ended && b.phase === 'done'}
        All {ROUNDS} forecasts held.
      {:else if ended && b.phase === 'over'}
        The run is over: {b.round} of {ROUNDS} rounds held.
      {:else}
        Round {view.round + 1} of {ROUNDS}
      {/if}
      <span class="fuses" role="img" aria-label="{fuses} of {FUSES} fuses left">
        {#each Array.from({ length: FUSES }, (_, k) => k) as k (k)}<span class="fuse" class:gone={k >= fuses} aria-hidden="true"></span>{/each}
        <span class="dim">fuses</span>
      </span>
      <span class="dim">· best run {best} of {ROUNDS}</span>
    </p>
  </header>

  <ol class="rounds" aria-label="This run's forecasts">
    {#each rounds as r, k (k)}
      {@const held = k < (shown ? b.round : view.round)}
      <li class:held class:now={k === view.round && !held && !ended} aria-current={k === view.round && !ended ? 'step' : undefined}>
        <span class="rn">R{k + 1}</span>
        <span class="surge"><span class="sr">surge </span>{r.forecast.surgeAmp}</span>
        {#if r.stresses.length > 0}<span class="st">{r.stresses.map((s) => STRESSES[s].name).join(' + ')}</span>{/if}
      </li>
    {/each}
  </ol>

  <div class="bench">
    <div class="stage" bind:this={stage}>
      <div class="forecast">
        <p class="label">
          <span>FORECAST</span>
          <span class="dim">{forecastLine()}</span>
        </p>
        <div role="img" aria-label="Forecast: {forecastLine()}{round.stresses.map((s) => `; ${STRESSES[s].name}: ${STRESSES[s].about}`).join('')}">
          <canvas bind:this={forecastCanvas} width={FW * scale} height={FH * scale} style:width="{FW * scale}px" style:height="{FH * scale}px" aria-hidden="true"></canvas>
        </div>
        {#each round.stresses as s (s)}
          <p class="stress" data-testid="stress-{s}"><strong>{stressText(s).name}.</strong> {stressText(s).about}</p>
        {/each}
      </div>
      <div class="board" style:width="{BW * scale}px" style:height="{BH * scale}px">
        <canvas bind:this={boardCanvas} width={BW * scale} height={BH * scale} style:width="{BW * scale}px" style:height="{BH * scale}px" data-testid="board-canvas" aria-hidden="true"></canvas>
        <div
          class="cells"
          role="group"
          aria-label="The board: 6 columns A to F, 6 rows 1 to 6. IN is left of row {round.pins.in.at + 1}, OUT is right of row {round.pins.out.at + 1}."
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
              disabled={!building}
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
        {#if shown && settled}
          <strong class:held={settled.outcome.held} class:blew={!settled.outcome.held} data-testid="result">{settled.outcome.headline}</strong>
          <span>{resultText(settled.outcome)}</span>
        {:else if playing && replay}
          <strong>RUNNING</strong>
          <span>tick {at} of {f.length}</span>
        {:else if b.phase === 'draft'}
          <strong>DRAFT</strong>
          <span>Pick one offer. Wire is free and never runs out.</span>
        {:else if building}
          <strong>BUILD</strong>
          <span>{note ?? (placed === 0 ? 'Wire IN to OUT. Tap a cell to place the part you picked; tap it again to turn it.' : `${placed} part${placed === 1 ? '' : 's'} on the board.`)}</span>
        {/if}
      </p>
    </div>

    <aside class="panel">
      {#if shown && settled}
        <section class="after" aria-label="What the round did" data-testid="after">
          {#if settled.sealed}
            <h2>SEALED</h2>
            <p class="chip-new" data-testid="sealed">
              <canvas bind:this={icons[`chip:${settled.sealed.id}`]} width={CELL} height={CELL} class="icon" aria-hidden="true"></canvas>
              <span><strong>Chip {settled.sealed.id}</strong> {chipLine(settled.sealed)}{settled.sealed.depth > 1 ? `. A chip of chips, ${settled.sealed.depth} deep.` : '.'}</span>
            </p>
          {:else if b.phase === 'over'}
            <p>The last fuse went. The chips and parts go with the run; what the universe learned stays.</p>
          {:else}
            <p>A fuse went{settled.lost > 0 ? `, and so did ${settled.lost === 1 ? 'the part that blew' : `the ${settled.lost} parts that blew`}` : ''}. The rest stay on the board for another try.</p>
          {/if}
          <div class="run">
            {#if b.phase === 'over' || b.phase === 'done'}
              <button type="button" class="tk go" data-testid="new-run" onclick={again}>NEW RUN</button>
            {:else if settled.sealed}
              <button type="button" class="tk go" data-testid="next-round" onclick={next}>ROUND {b.round + 1}</button>
            {:else}
              <button type="button" class="tk go" data-testid="try-again" onclick={next}>TRY AGAIN</button>
            {/if}
          </div>
        </section>
      {:else if playing}
        <section class="run" aria-label="Run">
          <button type="button" class="tk go" data-testid="skip" onclick={skip}>SKIP</button>
          <button type="button" class="tk" aria-pressed={fast} data-testid="speed" onclick={() => (fast = !fast)}>SPEED {fast ? '×3' : '×1'}</button>
        </section>
      {:else if b.phase === 'draft'}
        <section aria-labelledby="draft-h">
          <h2 id="draft-h">DRAFT</h2>
          <ul class="offers">
            {#each offers as offer, i (i)}
              <li>
                <button type="button" class="tk offer" data-testid="offer-{i}" onclick={() => choose(i)}>
                  {#each offer as k, j (j)}
                    <span class="off">
                      <canvas bind:this={icons[`offer:${i}:${j}`]} width={CELL} height={CELL} class="icon" aria-hidden="true"></canvas>
                      <span>{PARTS[k].name}</span>
                    </span>
                  {/each}
                </button>
              </li>
            {/each}
          </ul>
          <p class="about">In hand: {(['splitter', 'resistor', 'capacitor', 'clamp'] as const).filter((k) => b.stock[k] > 0).map((k) => `${PARTS[k].name.toLowerCase()} ×${b.stock[k]}`).join(', ') || 'no parts yet'}{b.chips.length > 0 ? `; ${b.chips.length} chip${b.chips.length === 1 ? '' : 's'}` : ''}.</p>
        </section>
      {:else if b.phase === 'over' || b.phase === 'done'}
        <section class="run">
          <button type="button" class="tk go" data-testid="new-run" onclick={again}>NEW RUN</button>
        </section>
      {:else}
        <section aria-labelledby="parts-h">
          <h2 id="parts-h">PARTS</h2>
          <div class="tray" role="toolbar" aria-label="Parts">
            {#each tools as t (t.id)}
              <button type="button" class="tk part" class:on={tool === t.id} aria-pressed={tool === t.id} disabled={!t.left} data-testid="tool-{t.id}" onclick={() => (tool = t.id)}>
                <canvas bind:this={icons[t.id]} width={CELL} height={CELL} class="icon" aria-hidden="true"></canvas>
                <span class="name">{t.name}</span>
                <span class="kbd">{t.count}</span>
              </button>
            {/each}
          </div>
        </section>
        {#if b.chips.length > 0}
          <section aria-labelledby="chips-h">
            <h2 id="chips-h">CHIPS</h2>
            <div class="chips" role="toolbar" aria-label="Chips">
              {#each b.chips as c (c.id)}
                <button type="button" class="tk part chip" class:on={tool === `chip:${c.id}`} aria-pressed={tool === `chip:${c.id}`} data-testid="tool-chip-{c.id}" onclick={() => (tool = `chip:${c.id}`)}>
                  <canvas bind:this={icons[`chip:${c.id}`]} width={CELL} height={CELL} class="icon" aria-hidden="true"></canvas>
                  <span class="name">Chip {c.id}<span class="dim card"> {chipLine(c)}</span></span>
                </button>
              {/each}
            </div>
          </section>
        {/if}
        <p class="about">{about}</p>
        <section class="run" aria-label="Run">
          <button type="button" class="tk go" data-testid="run" disabled={placed === 0} onclick={go}>RUN</button>
          <button type="button" class="tk" aria-pressed={fast} data-testid="speed" onclick={() => (fast = !fast)}>SPEED {fast ? '×3' : '×1'}</button>
          <button type="button" class="tk" data-testid="clear" disabled={placed === 0} onclick={clear}>CLEAR</button>
        </section>
      {/if}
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
  .meta {
    margin: 4px 0 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
  }
  .fuses {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .fuse {
    display: inline-block;
    width: 10px;
    height: 16px;
    background: var(--gold);
    border: 2px solid #f6de8a;
  }
  .fuse.gone {
    background: #2a221d;
    border-color: #5a4a3a;
  }
  .dim {
    color: var(--dim);
  }
  .rounds {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 6px;
  }
  .rounds li {
    border: 2px solid #2f5f4b;
    background: #0a2a1f;
    padding: 4px 6px;
    display: grid;
    gap: 0 6px;
    grid-template-columns: auto 1fr;
    align-content: start;
    min-height: 52px;
    font-size: 14px;
  }
  .rounds li.held {
    border-color: var(--gold);
    background: #2b2410;
  }
  .rounds li.now {
    border-color: var(--silk);
    background: #134634;
  }
  .rn {
    color: var(--dim);
  }
  .surge {
    color: #ff8a6a;
    text-align: right;
  }
  .surge::before {
    content: '';
    display: inline-block;
    width: 3px;
    height: 10px;
    margin-right: 4px;
    background: #ff5a3c;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .st {
    grid-column: 1 / -1;
    color: var(--silk);
    font-size: 13px;
  }
  .bench {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(260px, 360px);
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
  .stress {
    margin: 4px 0 0;
    color: var(--dim);
    max-width: 60ch;
  }
  .stress strong {
    color: #ffb39f;
    font-weight: normal;
  }
  canvas {
    display: block;
    image-rendering: pixelated;
  }
  .board {
    position: relative;
    margin-top: 8px;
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
    gap: 18px;
  }
  .tray {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .chips {
    display: grid;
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
  .part.chip {
    grid-template-columns: 36px 1fr;
  }
  .part.on {
    background: var(--silk);
    color: var(--mask);
  }
  .part.on .dim {
    color: #2f5f4b;
  }
  .card {
    display: block;
    font-size: 13px;
  }
  .icon {
    width: 36px;
    height: 36px;
    image-rendering: pixelated;
  }
  .kbd {
    font-size: 13px;
    opacity: 0.8;
  }
  .about {
    margin: 0;
    color: var(--dim);
    min-height: 2.7em;
  }
  .offers {
    list-style: none;
    margin: 0 0 10px;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .offer {
    width: 100%;
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
  }
  .off {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
  .chip-new {
    display: grid;
    grid-template-columns: 36px 1fr;
    gap: 10px;
    align-items: center;
    margin: 0 0 12px;
  }
  .after p {
    margin: 0 0 12px;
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
    .rounds {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
</style>
