<script lang="ts">
  // The field's page: the noise field fills the screen, the structure count
  // sits above it, and a short tray of tools sits below. Clicking the field
  // acts with the chosen tool; the keyboard moves a cursor over it and acts
  // with Enter, so the field works without a pointer too.
  import { onMount } from 'svelte';
  import { cellAt, COLORS, type Cursor, drawField, fitView, toolRadius, type View } from './draw.ts';
  import { fmt, fmtRate } from './format.ts';
  import { SIZE, STEP, UPGRADES, type UpgradeId, WEAVER } from './numbers.ts';
  import {
    type Field,
    fadingPerSec,
    GENS,
    genAt,
    genOpen,
    genPrice,
    type GenKind,
    halfLife,
    makingPerSec,
    place,
    quotePlace,
    quoteUpgrade,
    raise,
    reach,
    step,
    total,
    upgrade,
  } from './sim.ts';

  type Tool = 'raise' | GenKind;

  interface Props {
    field: Field;
    /** Hold still: no time passes, nothing is saved (screenshots). */
    frozen?: boolean;
    /** A line to show first, such as what happened while the player was away. */
    note?: string | null;
    onsave?: (f: Field) => void;
    /** Screenshot frames: start with this tool, cursor or the upgrades open. */
    start?: { tool?: Tool; at?: { x: number; y: number } | null; upgrades?: boolean };
  }
  let { field, frozen = false, note = null, onsave, start = {} }: Props = $props();

  // The field object is mutated in place by the rules; `seen` bumps whenever
  // the screen should read it again.
  let seen = $state(0);
  // svelte-ignore state_referenced_locally
  let tool = $state<Tool>(start.tool ?? 'raise');
  // svelte-ignore state_referenced_locally
  let upgradesOpen = $state(start.upgrades ?? false);
  // svelte-ignore state_referenced_locally
  let cursor = $state<{ x: number; y: number } | null>(start.at ?? null);
  let message = $state<string | null>(null);
  // svelte-ignore state_referenced_locally
  let away = $state<string | null>(note);

  let canvas: HTMLCanvasElement | undefined = $state();
  let stage: HTMLDivElement | undefined = $state();
  let top: HTMLElement | undefined = $state();
  let tray: HTMLElement | undefined = $state();
  let view: View = fitView(360, 760, 80, 120);
  /** The tray's height, so the upgrades sit just above it. */
  let trayHeight = $state(120);
  let frame = 0;

  const read = <T,>(fn: () => T): T => {
    void seen;
    return fn();
  };

  const structure = $derived(read(() => total(field)));
  const making = $derived(read(() => makingPerSec(field)));
  const fading = $derived(read(() => fadingPerSec(field)));
  const life = $derived(read(() => halfLife(field)));
  const clicks = $derived(read(() => field.stats.clicks));
  const seeds = $derived(read(() => field.gens.filter((g) => g.kind === 'seed').length));
  const weaverOpen = $derived(read(() => genOpen(field, 'weaver')));
  const prices = $derived(read(() => ({ seed: genPrice(field, 'seed'), weaver: genPrice(field, 'weaver') })));
  const upgrades = $derived(
    read(() =>
      (Object.keys(UPGRADES) as UpgradeId[]).map((id) => ({ id, ...UPGRADES[id], level: field.up[id], quote: quoteUpgrade(field, id) })),
    ),
  );

  /** What is under the cursor, and what the chosen tool would do there. */
  const here = $derived(
    read(() => {
      if (!cursor) return null;
      const g = genAt(field, cursor.x, cursor.y);
      if (tool === 'raise') return { gen: g, quote: null };
      return { gen: g, quote: quotePlace(field, tool, cursor.x, cursor.y) };
    }),
  );

  const hint = $derived.by(() => {
    if (clicks < 3) return 'Click the noise to raise structure. Left alone, it fades back.';
    if (seeds === 0) return `Where structure is thick, place a seed: it raises more on its own and never fades.`;
    if (!weaverOpen) return `Seeds pay from the structure around them. ${WEAVER.opensAt - seeds} more and weavers open.`;
    return 'Weavers grow the seeds within their reach.';
  });

  function ring(): Cursor | null {
    if (!cursor) return null;
    const ok = tool === 'raise' ? true : quotePlace(field, tool, cursor.x, cursor.y).ok;
    return { x: cursor.x, y: cursor.y, radius: toolRadius(tool, reach(field)), ok };
  }

  function act(x: number, y: number) {
    if (tool === 'raise') {
      raise(field, x, y);
      message = null;
    } else {
      const q = place(field, tool, x, y);
      message = q.ok ? `${GENS[tool].name} placed.` : `${GENS[tool].name}: ${q.reason} ${fmt(q.have)} of ${fmt(q.price)} within reach.`;
    }
    away = null;
    seen++;
    draw();
  }

  function buy(id: UpgradeId) {
    const q = upgrade(field, id);
    message = q.ok ? `${UPGRADES[id].name}: level ${field.up[id]}.` : `${UPGRADES[id].name}: ${q.reason}`;
    seen++;
    onsave?.(field);
  }

  function pick(t: Tool) {
    if (t === 'weaver' && !weaverOpen) return;
    tool = t;
    message = null;
  }

  function draw() {
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    drawField(ctx, view, field, frame, ring());
  }

  function resize() {
    if (!canvas || !stage) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
    trayHeight = tray?.offsetHeight ?? 120;
    view = fitView(w, h, (top?.offsetHeight ?? 80) + 8, trayHeight + 8);
    draw();
  }

  function pointerCell(e: PointerEvent | MouseEvent) {
    const r = canvas!.getBoundingClientRect();
    return cellAt(view, e.clientX - r.left, e.clientY - r.top);
  }

  function onpointerdown(e: PointerEvent) {
    const c = pointerCell(e);
    if (!c) return;
    cursor = c;
    act(c.x, c.y);
  }

  function onpointermove(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const c = pointerCell(e);
    if (c?.x !== cursor?.x || c?.y !== cursor?.y) {
      cursor = c;
      draw();
    }
  }

  function onkeydown(e: KeyboardEvent) {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      const c = cursor ?? { x: SIZE / 2, y: SIZE / 2 };
      const by = e.shiftKey ? 4 : 1;
      cursor = { x: Math.max(0, Math.min(SIZE - 1, c.x + m[0] * by)), y: Math.max(0, Math.min(SIZE - 1, c.y + m[1] * by)) };
      draw();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const c = cursor ?? { x: SIZE / 2, y: SIZE / 2 };
      cursor = c;
      act(c.x, c.y);
    }
  }

  function onwindowkey(e: KeyboardEvent) {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === '1') pick('raise');
    else if (k === '2') pick('seed');
    else if (k === '3') pick('weaver');
    else if (k === 'u') upgradesOpen = !upgradesOpen;
    else if (k === 'escape') upgradesOpen = false;
  }

  onMount(() => {
    resize();
    const ro = new ResizeObserver(resize);
    if (stage) ro.observe(stage);
    if (top) ro.observe(top);
    if (tray) ro.observe(tray);
    document.fonts?.ready.then(resize);
    if (frozen) return () => ro.disconnect();

    let last = performance.now();
    let acc = 0;
    let sinceRead = 0;
    let sinceSave = 0;
    let raf = 0;
    const loop = (now: number) => {
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      acc += dt;
      while (acc >= STEP) {
        step(field, STEP);
        acc -= STEP;
      }
      frame = Math.floor(now / 160);
      sinceRead += dt;
      sinceSave += dt;
      if (sinceRead >= 0.25) {
        sinceRead = 0;
        seen++;
      }
      if (sinceSave >= 5) {
        sinceSave = 0;
        onsave?.(field);
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const leave = () => onsave?.(field);
    window.addEventListener('pagehide', leave);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pagehide', leave);
    };
  });
</script>

<svelte:window onkeydown={onwindowkey} />

<div class="field-page" data-testid="field" style:--text={COLORS.text} style:--dim={COLORS.dim} style:--gold={COLORS.gold} style:--cyan={COLORS.cyan} style:--bad={COLORS.bad} style:--space={COLORS.space}>
  <div class="stage" bind:this={stage}>
    <canvas bind:this={canvas} {onpointerdown} {onpointermove} onpointerleave={() => ((cursor = null), draw())} aria-hidden="true"></canvas>
  </div>

  <header class="top" bind:this={top}>
    <h1 class="count" data-testid="structure"><span class="num">{fmt(structure)}</span> <span class="unit">structure</span></h1>
    <p class="rates">
      <span>+{fmtRate(making)} made</span>
      <span>−{fmtRate(fading)} fading</span>
      <span>halves every {fmt(life)}s</span>
    </p>
  </header>

  <!-- The field is a canvas: this layer takes its keyboard focus. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="keys-layer"
    role="application"
    tabindex="0"
    aria-label="The field. Arrow keys move the cursor, Shift moves faster, Enter acts with the chosen tool."
    onkeydown={onkeydown}
  ></div>

  <footer class="tray" bind:this={tray}>
    <p class="line" data-testid="line" aria-live="polite">
      {#if away}{away}{:else if message}{message}{:else if here?.gen}{GENS[here.gen.kind].name}: {here.gen.kind === 'seed' ? `${fmt(here.gen.n)} strong, raising ${fmtRate(here.gen.n)}` : 'growing the seeds within reach'}{:else if here?.quote}{GENS[tool as GenKind].name} here: {fmt(here.quote.have)} of {fmt(here.quote.price)} within reach{:else}{hint}{/if}
    </p>
    <div class="tools" role="group" aria-label="Tools">
      <button class="f-key" class:on={tool === 'raise'} aria-pressed={tool === 'raise'} data-testid="tool-raise" onclick={() => pick('raise')}>
        <span class="k">1</span> Raise
      </button>
      <button class="f-key" class:on={tool === 'seed'} aria-pressed={tool === 'seed'} data-testid="tool-seed" onclick={() => pick('seed')}>
        <span class="k">2</span> Seed <span class="price">{fmt(prices.seed)}</span>
      </button>
      {#if weaverOpen}
        <button class="f-key" class:on={tool === 'weaver'} aria-pressed={tool === 'weaver'} data-testid="tool-weaver" onclick={() => pick('weaver')}>
          <span class="k">3</span> Weaver <span class="price">{fmt(prices.weaver)}</span>
        </button>
      {:else if seeds > 0}
        <span class="f-key locked" data-testid="tool-weaver-locked">Weaver at {WEAVER.opensAt} seeds</span>
      {/if}
      <button class="f-key" class:on={upgradesOpen} aria-expanded={upgradesOpen} data-testid="open-upgrades" onclick={() => (upgradesOpen = !upgradesOpen)}>
        <span class="k">U</span> Upgrades
      </button>
    </div>
  </footer>

  {#if upgradesOpen}
    <div class="upgrades" role="dialog" aria-label="Upgrades" data-testid="upgrades" style:bottom="{trayHeight + 6}px">
      <p class="upgrades-head">Paid from all the loose structure on the field.</p>
      {#each upgrades as u (u.id)}
        <div class="upgrade">
          <div class="u-text">
            <span class="u-name">{u.name} <span class="u-level">lv {u.level}/{u.max}</span></span>
            <span class="u-about">{u.about}</span>
          </div>
          <button class="f-key" class:short={!u.quote.ok} data-testid="buy-{u.id}" onclick={() => buy(u.id)} disabled={u.level >= u.max}>
            {u.level >= u.max ? 'Full' : fmt(u.quote.price)}
          </button>
        </div>
      {/each}
      <button class="f-key close" onclick={() => (upgradesOpen = false)}>Close</button>
    </div>
  {/if}
</div>

<style>
  .field-page {
    position: fixed;
    inset: 0;
    background: var(--space);
    color: var(--text);
    font-family: 'GC Body', monospace;
    overflow: hidden;
    user-select: none;
    -webkit-user-select: none;
  }
  .stage,
  .keys-layer {
    position: absolute;
    inset: 0;
  }
  .keys-layer {
    pointer-events: none;
  }
  .keys-layer:focus-visible {
    outline: 2px solid var(--cyan);
    outline-offset: -4px;
  }
  canvas {
    display: block;
    touch-action: manipulation;
    cursor: crosshair;
  }
  .top {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    padding: 12px 12px 0;
    text-align: center;
    pointer-events: none;
  }
  .count {
    margin: 0;
    font-family: 'GC Head', monospace;
    font-weight: normal;
    font-size: 28px;
    letter-spacing: 1px;
    color: var(--text);
  }
  .count .unit {
    font-family: 'GC Body', monospace;
    font-size: 16px;
    color: var(--dim);
  }
  .rates {
    margin: 4px 0 0;
    display: flex;
    gap: 14px;
    justify-content: center;
    flex-wrap: wrap;
    font-size: 14px;
    color: var(--dim);
  }
  .tray {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 0 10px calc(10px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .line {
    margin: 0;
    min-height: 2.6em;
    max-width: 560px;
    text-align: center;
    font-size: 15px;
    line-height: 1.3;
    color: var(--text);
  }
  .tools {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .f-key {
    font: inherit;
    font-size: 15px;
    color: var(--text);
    background: var(--space);
    border: 2px solid #3b3f78;
    border-radius: 0;
    padding: 6px 10px;
    min-height: 40px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .f-key:hover {
    border-color: var(--dim);
  }
  .f-key.on {
    border-color: var(--gold);
    box-shadow: inset 0 -3px 0 var(--gold);
  }
  .f-key:focus-visible {
    outline: 2px solid var(--cyan);
    outline-offset: 2px;
  }
  .f-key .k {
    color: var(--dim);
    font-size: 13px;
  }
  .f-key .price {
    color: var(--gold);
  }
  .f-key.locked {
    color: var(--dim);
    border-style: dashed;
    cursor: default;
  }
  .f-key.short {
    color: var(--bad);
  }
  .f-key:disabled {
    color: var(--dim);
    cursor: default;
  }
  .upgrades {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: min(440px, calc(100vw - 20px));
    background: var(--space);
    border: 2px solid #3b3f78;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .upgrades-head {
    margin: 0;
    color: var(--dim);
    font-size: 14px;
  }
  .upgrade {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }
  .u-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .u-name {
    font-size: 15px;
  }
  .u-level,
  .u-about {
    color: var(--dim);
    font-size: 13px;
  }
  .close {
    align-self: flex-end;
  }
</style>
