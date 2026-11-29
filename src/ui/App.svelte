<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Tab } from './tabs.ts';
  import { COMPUTER_UPGRADES, BACKGROUND_COST, WRITE_COST } from '../core/computer.ts';
  import { upgradeLevel } from '../core/engine.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import ConfigPanel from './ConfigPanel.svelte';
  import DevPanel from './DevPanel.svelte';
  import HardwarePanel from './HardwarePanel.svelte';
  import LogPanel from './LogPanel.svelte';
  import MenuModal from './MenuModal.svelte';
  import OfflineModal from './OfflineModal.svelte';
  import ProgramsPanel from './ProgramsPanel.svelte';
  import TopBar from './TopBar.svelte';
  import UniverseHost from './UniverseHost.svelte';
  import type { Game } from './game.svelte.ts';

  let { game, dev = false, initialTab = 'universe' }: { game: Game; dev?: boolean; initialTab?: Tab } = $props();

  let width = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
  let tab = $state<Tab>(untrack(() => initialTab));
  let menuOpen = $state(false);

  const layout = $derived(width >= 1100 ? 'desktop' : width >= 720 ? 'tablet' : 'phone');

  onMount(() => {
    const onResize = () => (width = window.innerWidth);
    window.addEventListener('resize', onResize);
    game.start();
    return () => {
      window.removeEventListener('resize', onResize);
      game.stop();
    };
  });

  // Small dots on tabs when something there is affordable.
  const badges = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const c = s.computer.compute;
    let computer = COMPUTER_UPGRADES.some((u) => c.gte(u.cost(upgradeLevel(s, u.id))));
    let config = false;
    for (const sim of UNIVERSES) {
      const slot = s.universes[sim.id]!;
      if (!slot.unlocked) {
        if (c.gte(WRITE_COST[sim.id] ?? 0)) computer = true;
        continue;
      }
      if (!slot.background && c.gte(BACKGROUND_COST[sim.id] ?? Infinity)) computer = true;
      for (const def of sim.constants) {
        const cs = slot.constants[def.id]!;
        if (cs.level < def.maxLevel && c.gte(def.cost(cs.level))) config = true;
      }
    }
    return { computer, config };
  });

  const TABS: { id: Tab; label: string }[] = [
    { id: 'universe', label: 'Universe' },
    { id: 'config', label: 'Config' },
    { id: 'computer', label: 'Computer' },
    { id: 'log', label: 'Log' },
  ];
  const sideTabs = TABS.filter((t) => t.id !== 'universe');
  let sideTab = $state<Tab>(untrack(() => (initialTab === 'universe' ? 'config' : initialTab)));
</script>

<div class="app {layout}" data-layout={layout}>
  <TopBar {game} onmenu={() => (menuOpen = true)} />

  {#if layout === 'desktop'}
    <main class="grid3">
      <div class="col">
        <ProgramsPanel {game} />
        <HardwarePanel {game} />
      </div>
      <UniverseHost {game} />
      <div class="col">
        <ConfigPanel {game} />
        <LogPanel {game} />
      </div>
    </main>
  {:else if layout === 'tablet'}
    <main class="grid2">
      <UniverseHost {game} />
      <div class="col side">
        <div class="tabs" role="tablist" aria-label="Panels">
          {#each sideTabs as t (t.id)}
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === t.id}
              class:active={sideTab === t.id}
              onclick={() => (sideTab = t.id)}
            >
              {t.label}{#if (t.id === 'computer' && badges.computer) || (t.id === 'config' && badges.config)}<span class="dot" aria-label="something to buy"></span>{/if}
            </button>
          {/each}
        </div>
        {#if sideTab === 'config'}
          <ConfigPanel {game} />
        {:else if sideTab === 'computer'}
          <ProgramsPanel {game} />
          <HardwarePanel {game} />
        {:else}
          <LogPanel {game} />
        {/if}
      </div>
    </main>
  {:else}
    <main class="phone-main">
      {#if tab === 'universe'}
        <UniverseHost {game} />
      {:else if tab === 'config'}
        <ConfigPanel {game} />
      {:else if tab === 'computer'}
        <div class="col">
          <ProgramsPanel {game} onopen={() => (tab = 'universe')} />
          <HardwarePanel {game} />
        </div>
      {:else}
        <LogPanel {game} />
      {/if}
    </main>
    <nav class="bottom" aria-label="Panels">
      {#each TABS as t (t.id)}
        <button type="button" aria-current={tab === t.id ? 'page' : undefined} class:active={tab === t.id} onclick={() => (tab = t.id)}>
          <span>{t.label}</span>{#if (t.id === 'computer' && badges.computer) || (t.id === 'config' && badges.config)}<span class="dot" aria-label="something to buy"></span>{/if}
        </button>
      {/each}
    </nav>
  {/if}

  {#if game.notice}
    <div class="notice" role="status">{game.notice}</div>
  {/if}
  {#if game.offline}
    <OfflineModal report={game.offline} onclose={() => (game.offline = null)} />
  {/if}
  {#if menuOpen}
    <MenuModal {game} onclose={() => (menuOpen = false)} />
  {/if}
  {#if dev}
    <DevPanel {game} />
  {/if}
</div>

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  main {
    flex: 1 1 auto;
    min-height: 0;
    padding: 10px;
    gap: 10px;
  }
  .grid3 {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr) 380px;
  }
  .grid2 {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow: auto;
  }
  .col > :global(.panel) {
    flex: 0 1 auto;
  }
  .grid3 .col > :global(.panel:last-child) {
    flex: 1 1 auto;
  }
  .tabs {
    display: flex;
    gap: 4px;
  }
  .tabs button,
  .bottom button {
    appearance: none;
    position: relative;
    flex: 1;
    min-height: 44px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--dim);
    font-family: var(--mono);
    font-size: 13px;
    cursor: pointer;
  }
  .tabs button.active,
  .bottom button.active {
    color: var(--text);
    border-color: var(--cycles);
  }
  .phone-main {
    display: flex;
    flex-direction: column;
    overflow: auto;
    padding: 8px;
  }
  .phone-main > :global(.universe) {
    flex: 1 1 auto;
    min-height: 420px;
  }
  .bottom {
    display: flex;
    gap: 6px;
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
    background: var(--panel);
    border-top: 1px solid var(--line);
  }
  .bottom button {
    min-height: 52px;
  }
  .dot {
    position: absolute;
    top: 7px;
    right: 9px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--cycles);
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
