<script lang="ts">
  // God's Computer: its own screen (D-024), in the approved round 6 pixel art
  // (design/computer-looks, px2). A cream console with the currencies and two
  // panels: the universes (written and still to write, with the
  // shared-constant faders and the big red RECOMPILE) and the machine (the
  // CLOCK key, the hardware and the generator tiers); the computer's
  // subsystems on a corkboard; saved builds on the desk. Organized by what each thing is (D-034): a universe
  // opens its own screen, and each panel appears once it is unlocked. A
  // universe never shares the screen with it: when one is open, this screen
  // is summoned over it and dismissed to go back, and the build on the
  // faders is compiled on the way in.
  import { untrack } from 'svelte';
  import { mug, scenery } from './px/art.ts';
  import Sprite from './px/Sprite.svelte';
  import Bay from './computer/Bay.svelte';
  import Corkboard from './computer/Corkboard.svelte';
  import Faders from './computer/Faders.svelte';
  import Floppies from './computer/Floppies.svelte';
  import ComplexitySheet from './computer/ComplexitySheet.svelte';
  import GameScreen from './computer/GameScreen.svelte';
  import Ledger from './computer/Ledger.svelte';
  import Machine from './computer/Machine.svelte';
  import Mirror from './computer/Mirror.svelte';
  import TestSuite from './computer/TestSuite.svelte';
  import PatchBay from './computer/PatchBay.svelte';
  import Printout from './computer/Printout.svelte';
  import Recompile from './computer/Recompile.svelte';
  import Strip from './computer/Strip.svelte';
  import { computerBoard, universesReady } from './computer/board.ts';
  import { machineOpen, machineView } from './computer/machine-view.ts';
  import { godConfWritten } from '../core/engine.ts';
  import { gameColor } from './px/kit.ts';
  import type { Game } from './game.svelte.ts';
  import type { Dialog, Tab } from './tabs.ts';
  import './computer/px.css';

  let {
    game,
    layout,
    width,
    initialTab = 'computer',
    initialDialog = null,
    onmenu,
    onback,
  }: {
    game: Game;
    layout: 'desktop' | 'tablet' | 'phone';
    /** The window's width, for the pixel scale. */
    width: number;
    initialTab?: Tab;
    /** Open this dialog at start (?dialog=, for review). */
    initialDialog?: Dialog | null;
    onmenu: () => void;
    /** Go back into the open universe. */
    onback: () => void;
  } = $props();

  let tab = $state<Tab>(untrack(() => initialTab));
  /** The universe whose screen is open. */
  let opened = $state<string | null>(
    untrack(() => (initialDialog === 'game' ? (game.state.focus ?? Object.keys(game.state.universes).find((id) => game.state.universes[id]?.unlocked) ?? null) : null)),
  );
  let ledgerOpen = $state(untrack(() => initialDialog === 'ledger'));
  let printout = $state(false);
  /** The patch bay, open at one universe's cable (or at none: the whole bay). */
  let patching = $state<{ at: string | null } | null>(untrack(() => (initialDialog === 'patch' ? { at: null } : null)));
  let sheet = $state(untrack(() => initialDialog === 'sheet'));
  let looking = $state(untrack(() => initialDialog === 'mirror'));
  let suite = $state(untrack(() => initialDialog === 'tests'));
  let cw = $state(0);
  let ch = $state(0);

  /** Art pixels the desktop room needs from top to bottom, desk included. */
  const DESK_HEIGHT = 540;

  /** CSS pixels per art pixel: whole device pixels where that is close, so the art stays crisp. */
  const u = $derived.by(() => {
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    // Desktop also fits the height: the desk and the tallest console need about 540 art pixels.
    const byWidth = width >= 1800 ? 2.5 : width >= 1400 ? 2 : 1.5;
    const desk = ch > 0 ? Math.min(byWidth, Math.max(1, ch / DESK_HEIGHT)) : byWidth;
    const raw = layout === 'desktop' ? desk : layout === 'tablet' ? 1.5 : Math.min(2, Math.max(1.2, width / 290));
    const snapped = Math.floor(raw * dpr) / dpr;
    return snapped >= raw * 0.9 ? snapped : raw;
  });

  /** Things ready on each panel: universes to write or with something to buy, the machine, and the computer's board. */
  const ready = $derived.by(() => {
    void game.frame;
    return { universes: universesReady(game.state), machine: machineView(game.state).ready, board: computerBoard(game.state, gameColor).ready };
  });

  /** The machine has a panel once the first universe is written. */
  const machine = $derived.by(() => {
    void game.frame;
    return machineOpen(game.state);
  });

  /** Which panel the console shows, wider than a phone (the corkboard stands beside it there). */
  const consolePanel = $derived(tab === 'machine' && machine ? 'machine' : 'universes');

  /** The faders, recompile cost and saved builds appear once god.conf is written (D-034). */
  const build = $derived.by(() => {
    void game.frame;
    return godConfWritten(game.state);
  });

  /** Jump into a game: compile the build on the faders on the way (D-027). */
  function enter(): void {
    const why = game.applyDraft();
    if (why) game.flash('Not enough cycles to recompile: kept the old build.');
  }

  function play(id: string): void {
    opened = null;
    enter();
    if (game.state.focus !== id) game.act({ type: 'focus', universe: id });
    onback();
  }

  /** Back into the open game, compiling the build on the way. */
  function back(): void {
    if (!game.state.focus) return;
    enter();
    onback();
  }

  function compile(): void {
    const why = game.applyDraft();
    if (why) game.flash('Not enough cycles to recompile.');
  }

  const sky = $derived({ w: Math.max(1, Math.ceil(cw / u)), h: Math.max(1, Math.ceil(ch / u)) });
</script>

<div
  class="computer gc {layout}"
  class:stacked={layout !== 'desktop'}
  class:phone={layout === 'phone'}
  data-testid="computer"
  style:--u={u}
  bind:clientWidth={cw}
  bind:clientHeight={ch}
>
  <div class="sky" aria-hidden="true">
    {#if cw > 0}<Sprite w={sky.w} h={sky.h} key={`${sky.w}x${sky.h}`} draw={(p) => scenery(p, null)} />{/if}
  </div>
  <div class="scroller">
    {#snippet strip()}
      <Strip
        {game}
        {onmenu}
        onlog={() => (printout = true)}
        onsheet={() => (sheet = true)}
        onledger={() => (ledgerOpen = true)}
        onpatch={() => (patching = { at: null })}
        onmirror={() => (looking = true)}
      />
    {/snippet}
    {#snippet tabKey(to: Tab, label: string, count: number, active: boolean)}
      <button class="key" type="button" class:active aria-current={active ? 'page' : undefined} onclick={() => (tab = to)}>
        {label}{#if count > 0}<span class="badge">{count} READY</span>{/if}
      </button>
    {/snippet}
    {#snippet panels()}
      {#if machine}
        <nav class="panels" aria-label="Panels">
          {@render tabKey('computer', 'Universes', ready.universes, consolePanel === 'universes')}
          {@render tabKey('machine', 'Machine', ready.machine, consolePanel === 'machine')}
        </nav>
      {/if}
    {/snippet}
    {#snippet board()}
      <Corkboard {game} onmirror={() => (looking = true)} onpatch={() => (patching = { at: null })} ontests={() => (suite = true)} />
    {/snippet}
    {#if layout === 'desktop'}
      <div class="room desktop">
        <main class="console raised">
          {@render strip()}
          {@render panels()}
          {#if consolePanel === 'machine'}
            <Machine {game} />
          {:else}
            <Bay {game} onopen={(id) => (opened = id)} onback={back} />
            {#if build}
              <div class="lower">
                <Faders {game} />
                <Recompile {game} oncompile={compile} />
              </div>
            {/if}
          {/if}
        </main>
        <aside class="side" aria-label="The computer">
          {@render board()}
        </aside>
        <div class="desk">
          <span class="mug"><Sprite w={30} h={36} key="mug" draw={(p) => mug(p, 2, 12)} /></span>
          {#if build}<Floppies {game} />{/if}
        </div>
      </div>
    {:else if layout === 'tablet'}
      <div class="room tablet">
        <main class="console raised">
          {@render strip()}
          {@render panels()}
          {#if consolePanel === 'machine'}
            <Machine {game} />
          {:else}
            <Bay {game} compact onopen={(id) => (opened = id)} onback={back} />
            {#if build}<Faders {game} /><Recompile {game} oncompile={compile} /><Floppies {game} />{/if}
          {/if}
        </main>
        <aside class="side" aria-label="The computer">
          {@render board()}
        </aside>
      </div>
    {:else}
      <div class="room phone">
        <main class="console raised">
          {@render strip()}
          {#if tab === 'unlocks'}
            {@render board()}
          {:else if tab === 'machine' && machine}
            <Machine {game} />
          {:else}
            <Bay {game} compact onopen={(id) => (opened = id)} onback={back} />
            {#if build}<Faders {game} /><Recompile {game} oncompile={compile} /><Floppies {game} />{/if}
          {/if}
        </main>
        <nav class="bottom" class:three={machine} aria-label="Panels">
          {@render tabKey('computer', 'Universes', ready.universes, tab !== 'unlocks' && !(tab === 'machine' && machine))}
          {#if machine}{@render tabKey('machine', 'Machine', ready.machine, tab === 'machine')}{/if}
          {@render tabKey('unlocks', 'Computer', ready.board, tab === 'unlocks')}
        </nav>
      </div>
    {/if}
  </div>
  {#if opened}
    <GameScreen
      {game}
      id={opened}
      onclose={() => (opened = null)}
      onplay={play}
      onpatch={(at) => {
        opened = null;
        patching = { at };
      }}
    />
  {/if}
  {#if ledgerOpen}
    <Ledger {game} onclose={() => (ledgerOpen = false)} />
  {/if}
  {#if printout}
    <Printout {game} onclose={() => (printout = false)} />
  {/if}
  {#if patching}
    <PatchBay {game} focus={patching.at} onclose={() => (patching = null)} />
  {/if}
  {#if sheet}
    <ComplexitySheet
      {game}
      onclose={() => (sheet = false)}
      onmirror={() => {
        sheet = false;
        looking = true;
      }}
    />
  {/if}
  {#if suite}
    <TestSuite {game} onclose={() => (suite = false)} />
  {/if}
  {#if looking}
    <Mirror {game} onclose={() => (looking = false)} />
  {/if}
</div>

<style>
  .computer {
    position: absolute;
    inset: 0;
    z-index: 30;
    overflow: hidden;
    background: #5068b8;
  }
  .sky {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .scroller {
    position: absolute;
    inset: 0;
    overflow: auto;
  }
  .room {
    min-height: 100%;
    display: grid;
    gap: calc(var(--u) * 10px);
  }
  .console {
    display: flex;
    flex-direction: column;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 8px);
    min-width: 0;
  }
  .side {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .side > :global(.cork) {
    flex: 1 1 auto;
  }
  .lower {
    display: grid;
    /* A fixed width, so the panel doesn't shift as its status text changes. */
    grid-template-columns: minmax(0, 1fr) calc(var(--u) * 150px);
    gap: calc(var(--u) * 6px);
  }

  /* Desktop: the console and the corkboard stand on a desk that runs the
     width of the window; the mug and the saved builds sit on it. */
  .room.desktop {
    --desk: calc(var(--u) * 86px);
    grid-template-columns: minmax(0, calc(var(--u) * 560px)) calc(var(--u) * 212px);
    grid-template-rows: minmax(0, 1fr) var(--desk);
    justify-content: center;
    column-gap: calc(var(--u) * 14px);
    row-gap: 0;
    padding: calc(var(--u) * 10px) calc(var(--u) * 12px) 0;
    background-image:
      linear-gradient(#b67a4e, #b67a4e),
      repeating-linear-gradient(#93603b 0 calc(var(--u) * 5px), #6f442a calc(var(--u) * 5px) calc(var(--u) * 6px));
    background-size:
      100% var(--px),
      100% var(--desk);
    background-position:
      0 calc(100% - var(--desk) + var(--px)),
      0 100%;
    background-repeat: no-repeat;
    box-shadow: inset 0 calc(var(--px) * -3) 0 #4a2b1a;
  }
  .room.desktop .console {
    align-self: end;
  }
  .room.desktop .side {
    contain: size;
    align-self: stretch;
    padding: calc(var(--u) * 5px) calc(var(--u) * 5px) 0;
  }
  .desk {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: start;
    padding-top: calc(var(--u) * 6px);
  }
  .mug {
    justify-self: start;
    margin-left: calc(var(--u) * 6px);
  }

  /* Tablet: the console stacked on the left, the corkboard beside it. */
  .room.tablet {
    grid-template-columns: minmax(0, 1fr) minmax(calc(var(--u) * 190px), calc(var(--u) * 220px));
    padding: calc(var(--u) * 8px);
  }
  .room.tablet .side {
    contain: size;
    align-self: stretch;
    padding: calc(var(--u) * 5px);
  }

  /* Phone: one column, with the computer and its unlocks as two tabs. */
  .room.phone {
    grid-template-rows: minmax(0, 1fr) auto;
    padding: calc(var(--u) * 3px) calc(var(--u) * 3px) 0;
    gap: 0;
  }
  .room.phone .console {
    padding: calc(var(--u) * 4px);
  }
  .bottom {
    position: sticky;
    bottom: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 5px) calc(var(--u) * 5px) calc(var(--u) * 5px + env(safe-area-inset-bottom));
    margin: 0 calc(var(--u) * -5px);
    background: var(--cream);
    box-shadow: 0 calc(var(--px) * -1) 0 var(--ink);
    z-index: 2;
  }
  .bottom.three {
    grid-template-columns: 1fr 1fr 1fr;
  }
  .panels {
    display: flex;
    gap: calc(var(--u) * 4px);
  }
  .panels .key {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
  }
  /* The open panel reads as a dark folder tab, so it can't be mistaken for a key to press. */
  .panels .key.active {
    color: var(--cream-hi);
    background: #342c24;
    transform: translateY(var(--px));
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset var(--px) var(--px) 0 #4a4136;
    cursor: default;
  }
  .bottom .key {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: calc(var(--u) * 5px);
  }
  .bottom .key.active {
    background: var(--cream-md);
  }
</style>
