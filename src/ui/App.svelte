<script lang="ts">
  // The shell (D-024). Two screens that never share the window: the open
  // universe, full screen, with one quiet button back; and God's Computer,
  // its own screen, summoned over the game and dismissed to return.
  import { onMount, untrack } from 'svelte';
  import { constantCost, exposedConstants, upgradeCost, upgradeLevel, visibleUpgrades, writeCheck } from '../core/engine.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import BootMenu from './BootMenu.svelte';
  import ComputerScreen from './ComputerScreen.svelte';
  import DevPanel from './DevPanel.svelte';
  import MenuModal from './MenuModal.svelte';
  import OfflineModal from './OfflineModal.svelte';
  import UniverseHost from './UniverseHost.svelte';
  import { Device } from './device.ts';
  import type { Game } from './game.svelte.ts';
  import type { Dialog, Tab } from './tabs.ts';

  let {
    game,
    dev = false,
    initialTab = null,
    initialDialog = null,
    device = new Device(),
    boot = false,
  }: {
    game: Game;
    dev?: boolean;
    /** Open the computer on this tab at start (null: show the open universe, if any). */
    initialTab?: Tab | null;
    /** Open this dialog on the computer screen at start. */
    initialDialog?: Dialog | null;
    device?: Device;
    /** Ask what to run first (the boot prompt), if any universe is written yet. */
    boot?: boolean;
  } = $props();

  let width = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
  let menuOpen = $state(false);
  /** The computer screen summoned over the open universe. */
  let computerOver = $state(untrack(() => initialTab !== null));
  /** The boot prompt is up (D-039): nothing else is shown until the player picks. */
  let booting = $state(untrack(() => boot && UNIVERSES.some((u) => game.state.universes[u.id]?.unlocked)));
  /** The open game handles Escape and its own way back (its pause menu). */
  let viewOwnsPause = false;

  const layout = $derived(width >= 1100 ? 'desktop' : width >= 720 ? 'tablet' : 'phone');

  const focus = $derived.by(() => {
    void game.frame;
    return game.state.focus;
  });
  const showComputer = $derived(!booting && (!focus || computerOver));

  // Writing or opening a universe goes straight into it.
  let lastFocus: string | null = untrack(() => game.state.focus);
  $effect(() => {
    const f = focus;
    if (f && f !== lastFocus) computerOver = false;
    lastFocus = f;
  });
  // A fast game pauses while the computer is over it.
  $effect(() => {
    game.setComputerOver(!!focus && (computerOver || booting));
  });

  onMount(() => {
    const onResize = () => (width = window.innerWidth);
    // Escape toggles the computer, unless the game used the key itself.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      setTimeout(() => {
        if (e.defaultPrevented || menuOpen || booting || game.offline || !game.state.focus) return;
        if (computerOver) {
          // Going back in compiles the build on the faders (D-027).
          if (game.applyDraft()) game.flash('Not enough cycles to recompile: kept the old build.');
          computerOver = false;
        }
        else if (!viewOwnsPause) computerOver = true;
      }, 0);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    game.start();
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      game.stop();
    };
  });

  // Small dots where something is affordable.
  const badges = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const c = s.computer.compute;
    const hardware = visibleUpgrades(s).some((u) => upgradeLevel(s, u.id) < u.maxLevel && c.gte(upgradeCost(s, u)));
    let programs = false;
    let config = false;
    for (const sim of UNIVERSES) {
      const slot = s.universes[sim.id]!;
      if (!slot.unlocked) {
        if (writeCheck(s, sim.id).ok) programs = true;
        continue;
      }
      for (const def of exposedConstants(s, sim.id)) {
        const cs = slot.constants[def.id]!;
        if (cs.level < def.maxLevel && c.gte(constantCost(s, def, cs.level))) config = true;
      }
    }
    return { programs, config, hardware };
  });
  const nudge = $derived(badges.programs || badges.config || badges.hardware);

  function onboot(universe: string | null) {
    booting = false;
    game.act({ type: 'focus', universe });
    computerOver = false;
  }
</script>

<div class="app {layout}" data-layout={layout} data-screen={booting ? 'boot' : showComputer ? 'computer' : 'universe'}>
  {#if booting}
    <BootMenu {game} {width} {onboot} />
  {:else if focus}
    <UniverseHost
      {game}
      {device}
      covered={showComputer}
      {nudge}
      oncomputer={() => (computerOver = true)}
      onownspause={(owns) => (viewOwnsPause = owns)}
    />
  {/if}
  {#if showComputer}
    <ComputerScreen
      {game}
      {layout}
      {width}
      initialTab={initialTab ?? (UNIVERSES.some((u) => game.state.universes[u.id]?.unlocked) ? 'computer' : 'machine')}
      {initialDialog}
      onmenu={() => (menuOpen = true)}
      onback={() => (computerOver = false)}
    />
  {/if}

  {#if game.notice}
    <div class="notice" role="status">{game.notice}</div>
  {/if}
  {#if game.offline}
    <OfflineModal report={game.offline} onclose={() => (game.offline = null)} />
  {/if}
  {#if menuOpen}
    <MenuModal {game} {device} onclose={() => (menuOpen = false)} />
  {/if}
  {#if dev}
    <DevPanel {game} />
  {/if}
</div>

<style>
  .app {
    position: relative;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .notice {
    position: fixed;
    left: 50%;
    bottom: 84px;
    transform: translateX(-50%);
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 8px 14px;
    z-index: 40;
    font-size: 13px;
  }
</style>
