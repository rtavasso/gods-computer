<script lang="ts">
  // The field's page: the noise field fills the screen, the structure count
  // sits above it, and a short tray of tools sits below. Clicking the field
  // acts with the chosen tool; the keyboard moves a cursor over it and acts
  // with Enter, so the field works without a pointer too.
  import { onMount, tick } from 'svelte';
  import BurnInGame from '../burnin/BurnIn.svelte';
  import { type BurnIn, type MilestoneId, newBurnIn } from '../burnin/run.ts';
  import { cellAt, COLORS, type Cursor, drawChosen, drawField, fitView, toolRadius, type View } from './draw.ts';
  import { fmt, fmtRate } from './format.ts';
  import { GAMES, LARGE, SIZE, STEP, UNIVERSE, UPGRADES, type UpgradeId, WEAVER } from './numbers.ts';
  import {
    type Field,
    fadingPerSec,
    found,
    foundOpen,
    heldTotal,
    quoteFound,
    reachMilestone,
    spendable,
    capacity,
    glowCap,
    glowRate,
    runsOnItsOwn,
    universeAt,
    GENS,
    genAt,
    genOpen,
    genPrice,
    type GenKind,
    halfLife,
    makingPerSec,
    opened,
    place,
    quotePlace,
    quoteUpgrade,
    raise,
    reach,
    step,
    upgrade,
  } from './sim.ts';

  type Tool = 'raise' | GenKind | 'universe' | 'large';

  interface Props {
    field: Field;
    /** Hold still: no time passes, nothing is saved (screenshots). */
    frozen?: boolean;
    /** A line to show first, such as what happened while the player was away. */
    note?: string | null;
    onsave?: (f: Field) => void;
    /** Screenshot frames: start with this tool, cursor or the upgrades open. */
    start?: { tool?: Tool; at?: { x: number; y: number } | null; upgrades?: boolean; card?: number | null; inside?: number | null; tick?: number | null };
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
  /** The universe whose card is open, and the one the player is inside (by index). */
  // svelte-ignore state_referenced_locally
  let chosen = $state<number | null>(start.card ?? null);
  // svelte-ignore state_referenced_locally
  let inside = $state<number | null>(start.inside ?? null);
  /** A line shown at the top of a universe while the player is inside it. */
  let news = $state<string | null>(null);
  let enterKey: HTMLButtonElement | undefined = $state();
  /** The open card's height, so it can be kept on screen. */
  let cardHeight = $state(0);
  let leaveKey: HTMLButtonElement | undefined = $state();
  let message = $state<string | null>(null);
  // svelte-ignore state_referenced_locally
  let away = $state<string | null>(note);

  let canvas: HTMLCanvasElement | undefined = $state();
  let stage: HTMLDivElement | undefined = $state();
  let top: HTMLElement | undefined = $state();
  let tray: HTMLElement | undefined = $state();
  let view = $state.raw<View>(fitView(360, 760, 80, 120));
  /** The tray's height, so the upgrades sit just above it. */
  let trayHeight = $state(120);
  let frame = 0;

  const read = <T,>(fn: () => T): T => {
    void seen;
    return fn();
  };

  const structure = $derived(read(() => spendable(field)));
  const making = $derived(read(() => makingPerSec(field)));
  const fading = $derived(read(() => fadingPerSec(field)));
  const life = $derived(read(() => halfLife(field)));
  const clicks = $derived(read(() => field.stats.clicks));
  const seeds = $derived(read(() => field.gens.filter((g) => g.kind === 'seed').length));
  const weaverOpen = $derived(read(() => genOpen(field, 'weaver')));
  const universeOpen = $derived(read(() => foundOpen(field)));
  const loomOpen = $derived(read(() => opened(field, 'loom')));
  const largeOpen = $derived(read(() => opened(field, 'large')));
  const looms = $derived(read(() => field.gens.filter((g) => g.kind === 'loom').length));
  const larges = $derived(read(() => field.universes.filter((u) => u.r === LARGE.radius).length));
  const held = $derived(read(() => heldTotal(field)));
  const universes = $derived(read(() => field.universes.length));
  const grown = $derived(read(() => field.universes.some((u) => u.milestones.length > 0)));
  const card = $derived(
    read(() => {
      const u = chosen === null ? undefined : field.universes[chosen];
      if (!u) return null;
      const game = GAMES[u.game];
      const steps = Object.entries(game.milestones).map(([id, m]) => ({ id, ...m, reached: u.milestones.includes(id) }));
      // Above the universe if it fits, else below, else wherever it stays on screen.
      const half = 130;
      const room = 8;
      const tall = cardHeight || 200;
      const cx = view.ox + (u.x + 0.5) * view.cell;
      const left = Math.max(half + room, Math.min(view.w - half - room, cx));
      const above = view.oy + (u.y - u.r - 1.5) * view.cell;
      const below = view.oy + (u.y + u.r + 1.5) * view.cell;
      const place =
        above - tall >= room
          ? { top: above, flip: false }
          : below + tall <= view.h - room
            ? { top: below, flip: true }
            : { top: Math.max(room, Math.min(view.h - room - tall, above - tall)), flip: true };
      return { u, game, steps, left, ...place };
    }),
  );
  const prices = $derived(read(() => ({ seed: genPrice(field, 'seed'), weaver: genPrice(field, 'weaver'), loom: genPrice(field, 'loom') })));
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
      const u = universeAt(field, cursor.x, cursor.y);
      if (u) return { gen: g, universe: u, quote: null, site: null };
      if (tool === 'raise') return { gen: g, universe: null, quote: null, site: null };
      if (tool === 'universe' || tool === 'large') return { gen: g, universe: null, quote: null, site: quoteFound(field, cursor.x, cursor.y, radiusOf(tool)) };
      return { gen: g, universe: null, quote: quotePlace(field, tool, cursor.x, cursor.y), site: null };
    }),
  );

  const hint = $derived.by(() => {
    if (clicks < 3) return 'Click the noise to raise structure. Left alone, it fades back.';
    if (seeds === 0) return `Where structure is thick, place a seed: it raises more on its own and never fades.`;
    if (!universeOpen) return `Seeds pay from the structure around them. ${UNIVERSE.opensAt - seeds} more and a region can be held as a universe.`;
    if (universes === 0) return `Raise a thick patch and hold it as a universe: it needs ${UNIVERSE.least} inside, and as much again around it.`;
    if (!grown) return 'Open the universe and enter it. What happens inside changes the field.';
    if (loomOpen && looms === 0) return `Looms are open: a loom grows the weavers within its reach.`;
    if (largeOpen && larges === 0) return `A larger region can be held now: it needs ${LARGE.least} inside, and as much again around it.`;
    if (!weaverOpen) return `${WEAVER.opensAt - seeds} more seeds and weavers open.`;
    return 'Weavers grow the seeds within their reach.';
  });

  const radiusOf = (t: Tool) => (t === 'large' ? LARGE.radius : UNIVERSE.radius);

  function ring(): Cursor | null {
    if (!cursor) return null;
    if (universeAt(field, cursor.x, cursor.y)) return null;
    const holds = tool === 'universe' || tool === 'large';
    const ok = tool === 'raise' ? true : tool === 'universe' || tool === 'large' ? quoteFound(field, cursor.x, cursor.y, radiusOf(tool)).ok : quotePlace(field, tool, cursor.x, cursor.y).ok;
    return { x: cursor.x, y: cursor.y, radius: toolRadius(tool, reach(field)), inner: holds ? radiusOf(tool) : undefined, ok };
  }

  function act(x: number, y: number, byKey = false) {
    const at = field.universes.findIndex((u) => u === universeAt(field, x, y));
    if (at >= 0) {
      choose(at, byKey);
      return;
    }
    chosen = null;
    if (tool === 'raise') {
      raise(field, x, y);
      message = null;
    } else if (tool === 'universe' || tool === 'large') {
      const q = found(field, x, y, radiusOf(tool));
      if (q.ok) {
        message = `A ${tool === 'large' ? 'larger ' : ''}universe holds, with ${fmt(q.value)} inside it. Something can live there now.`;
        choose(field.universes.length - 1, byKey);
        tool = 'raise';
        onsave?.(field);
      } else {
        message = `Universe: ${q.reason} ${fmt(q.value)} of ${fmt(q.least)} inside; holding it takes ${fmt(q.premium)}, and ${fmt(q.have)} is around it.`;
      }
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

  async function choose(i: number, byKey: boolean) {
    chosen = i;
    message = null;
    away = null;
    seen++;
    draw();
    if (byKey) {
      await tick();
      enterKey?.focus();
    }
  }

  async function enter(i: number) {
    inside = i;
    chosen = null;
    news = null;
    upgradesOpen = false;
    await tick();
    leaveKey?.focus();
  }

  function leave() {
    const was = inside;
    inside = null;
    if (news) message = news;
    news = null;
    onsave?.(field);
    if (was !== null) chosen = was;
    seen++;
    tick().then(() => {
      draw();
      enterKey?.focus();
    });
  }

  /** How a universe runs on its own (D-051), in a line for its card. */
  function glowLine(u: Field['universes'][number]): string {
    if (!runsOnItsOwn(u)) return `Runs on its own ${GAMES[u.game].auto?.goal ?? 'later'}.`;
    const cap = glowCap(u);
    if (glowRate(u) > 0) return `Runs on its own: grows ${fmt(glowRate(u) * 3600)} an hour, ${fmt(u.glow)} of ${fmt(cap)} so far.`;
    return `Runs on its own: grown ${fmt(cap)}, all its best run allows. A longer run raises that.`;
  }

  /** Milestones the game inside a universe just earned: each pays the field once. */
  function earnedIn(i: number, ids: MilestoneId[]) {
    const u = field.universes[i];
    if (!u || frozen) return;
    const lines: string[] = [];
    for (const id of ids) {
      if (!reachMilestone(field, u, id)) continue;
      const m = GAMES[u.game].milestones[id]!;
      lines.push(`${m.name}: ${m.reward}.`);
    }
    if (lines.length === 0) return;
    news = `${lines.join(' ')} It holds ${fmt(u.value)} now.`;
    onsave?.(field);
    seen++;
  }

  function keepPlay(i: number, b: BurnIn) {
    const u = field.universes[i];
    if (!u || frozen) return;
    u.play = b;
    onsave?.(field);
  }

  /** The seed for a universe's first Burn-In run: from where it stands and when it was entered. */
  const seedFor = (i: number) => {
    const u = field.universes[i]!;
    return frozen ? 1 : ((u.x * 73856093) ^ (u.y * 19349663) ^ Math.floor(field.t * 1000)) >>> 0;
  };

  function pick(t: Tool) {
    if (t === 'weaver' && !weaverOpen) return;
    if (t === 'universe' && !universeOpen) return;
    if (t === 'loom' && !loomOpen) return;
    if (t === 'large' && !largeOpen) return;
    tool = t;
    message = null;
  }

  function draw() {
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    drawField(ctx, view, field, frame, ring());
    const u = chosen === null ? undefined : field.universes[chosen];
    if (u) drawChosen(ctx, view, u);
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
      act(c.x, c.y, true);
    }
  }

  function onwindowkey(e: KeyboardEvent) {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return;
    const k = e.key.toLowerCase();
    if (inside !== null) {
      if (k === 'escape') leave();
      return;
    }
    if (k === '1') pick('raise');
    else if (k === '2') pick('seed');
    else if (k === '3') pick('weaver');
    else if (k === '4') pick('universe');
    else if (k === '5') pick('loom');
    else if (k === '6') pick('large');
    else if (k === 'u') upgradesOpen = !upgradesOpen;
    else if (k === 'escape') {
      upgradesOpen = false;
      chosen = null;
      draw();
    }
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
      if (inside === null) draw();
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
      {#if fmt(making) !== '0'}<span>+{fmtRate(making)} made</span>{/if}
      {#if fmt(fading) !== '0'}<span>−{fmtRate(fading)} fading</span>{/if}
      <span>halves every {fmt(life)}s</span>
      {#if universes > 0}<span class="held" data-testid="held">{fmt(held)} held in {universes === 1 ? 'a universe' : `${universes} universes`}</span>{/if}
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
      {#if away}{away}{:else if message}{message}{:else if here?.universe}{GAMES[here.universe.game].name}: a universe holding {fmt(here.universe.value)}. Tap it to open it.{:else if here?.site}Universe here: {fmt(here.site.value)} of {fmt(here.site.least)} inside, and holding it takes {fmt(here.site.premium)} from around it ({fmt(here.site.have)} there).{:else if here?.gen}{GENS[here.gen.kind].name}: {here.gen.kind === 'seed' ? `${fmt(here.gen.n)} strong, raising ${fmtRate(here.gen.n)}` : here.gen.kind === 'weaver' ? `${fmt(here.gen.n)} strong, growing the seeds within reach` : 'growing the weavers within reach'}{:else if here?.quote}{GENS[tool as GenKind].name} here: {fmt(here.quote.have)} of {fmt(here.quote.price)} within reach{:else}{hint}{/if}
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
      {#if universeOpen}
        <button class="f-key" class:on={tool === 'universe'} aria-pressed={tool === 'universe'} data-testid="tool-universe" onclick={() => pick('universe')}>
          <span class="k">4</span> Universe
        </button>
      {:else if seeds > 0}
        <span class="f-key locked" data-testid="tool-universe-locked">Universe at {UNIVERSE.opensAt} seeds</span>
      {/if}
      {#if loomOpen}
        <button class="f-key" class:on={tool === 'loom'} aria-pressed={tool === 'loom'} data-testid="tool-loom" onclick={() => pick('loom')}>
          <span class="k">5</span> Loom <span class="price">{fmt(prices.loom)}</span>
        </button>
      {/if}
      {#if largeOpen}
        <button class="f-key" class:on={tool === 'large'} aria-pressed={tool === 'large'} data-testid="tool-large" onclick={() => pick('large')}>
          <span class="k">6</span> Larger universe
        </button>
      {/if}
      <button class="f-key" class:on={upgradesOpen} aria-expanded={upgradesOpen} data-testid="open-upgrades" onclick={() => (upgradesOpen = !upgradesOpen)}>
        <span class="k">U</span> Upgrades
      </button>
    </div>
  </footer>

  {#if card}
    <div
      class="card"
      class:flip={card.flip}
      role="dialog"
      aria-label="{card.game.name}, a universe"
      data-testid="universe-card"
      bind:offsetHeight={cardHeight}
      style:left="{card.left}px"
      style:top="{card.top}px"
    >
      <p class="c-name">{card.game.name}</p>
      <p class="c-about">{card.game.about}</p>
      <p class="c-line">Holds {fmt(card.u.value)} · radiates {fmtRate(card.u.value * UNIVERSE.radiance)}</p>
      <div class="c-res">
        <span class="c-res-label">Shelters {fmt(card.u.stored)} of {fmt(capacity(card.u))}</span>
        <div
          class="c-bar"
          role="progressbar"
          aria-label="Reservoir"
          aria-valuemin="0"
          aria-valuemax={Math.round(capacity(card.u))}
          aria-valuenow={Math.round(card.u.stored)}
          data-testid="reservoir"
        >
          <div class="c-fill" style:width="{Math.min(100, (100 * card.u.stored) / Math.max(1e-9, capacity(card.u)))}%"></div>
        </div>
      </div>
      {#if card.game.auto}
        <p class="c-line" data-testid="glow">{glowLine(card.u)}</p>
      {/if}
      {#each card.steps as m (m.id)}
        <p class="c-line" class:done={m.reached} data-testid="milestone-{m.id}">
          {m.reached ? `${m.name}: done.` : `${m.goal}: ${m.reward}.`}
        </p>
      {/each}
      <div class="c-keys">
        {#if card.game.enter}
          <button class="f-key" bind:this={enterKey} data-testid="enter" onclick={() => enter(chosen!)}>Enter</button>
        {:else}
          <span class="c-line">Its game is still to be written.</span>
        {/if}
        <button class="f-key" onclick={() => ((chosen = null), draw())}>Close</button>
      </div>
    </div>
  {/if}

  {#if inside !== null && field.universes[inside]}
    {@const i = inside}
    {@const u = field.universes[i]!}
    <div class="inside" role="dialog" aria-label="Inside {GAMES[u.game].name}" data-testid="inside">
      <div class="inside-bar">
        <button class="f-key" bind:this={leaveKey} data-testid="leave" onclick={leave}>Back to the field</button>
        <span class="inside-line" aria-live="polite" data-testid="news">{news ?? `A universe holding ${fmt(u.value)}.`}</span>
      </div>
      <BurnInGame
        state={u.play ?? newBurnIn(seedFor(i))}
        frozenAt={frozen ? (start.tick ?? null) : null}
        onchange={(b: BurnIn) => keepPlay(i, b)}
        onmilestone={(ids: MilestoneId[]) => earnedIn(i, ids)}
      />
    </div>
  {/if}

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
  .held {
    color: var(--gold);
  }
  .card {
    position: absolute;
    width: 260px;
    max-height: calc(100% - 16px);
    overflow-y: auto;
    transform: translate(-50%, -100%);
    background: var(--space);
    border: 2px solid var(--gold);
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .card.flip {
    transform: translate(-50%, 0);
  }
  .card p {
    margin: 0;
  }
  .c-name {
    font-family: 'GC Head', monospace;
    font-size: 18px;
    color: var(--gold);
  }
  .c-about,
  .c-line {
    font-size: 13px;
    color: var(--dim);
    line-height: 1.3;
  }
  .c-line {
    color: var(--text);
  }
  .c-line.done {
    color: var(--gold);
  }
  .c-res {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .c-res-label {
    font-size: 13px;
  }
  .c-bar {
    height: 8px;
    border: 1px solid #3b3f78;
    background: var(--space);
  }
  .c-fill {
    height: 100%;
    background: var(--gold);
  }
  .c-keys {
    display: flex;
    gap: 6px;
    justify-content: flex-end;
    margin-top: 4px;
  }
  .inside {
    position: fixed;
    inset: 0;
    overflow: auto;
    background: #071d15;
  }
  .inside-bar {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 8px 12px;
    background: var(--space);
    border-bottom: 2px solid var(--gold);
  }
  .inside-line {
    font-size: 14px;
    color: var(--gold);
  }
</style>
