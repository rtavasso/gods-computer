<script lang="ts">
  // God's Computer: its own screen (D-024). Programs, the build, hardware and
  // the log. A universe never shares the screen with it: when one is open,
  // this screen is summoned over it and dismissed to go back.
  import { untrack } from 'svelte';
  import { universeById } from '../core/registry.ts';
  import BootCard from './BootCard.svelte';
  import ConfigPanel from './ConfigPanel.svelte';
  import HardwarePanel from './HardwarePanel.svelte';
  import LogPanel from './LogPanel.svelte';
  import ProgramsPanel from './ProgramsPanel.svelte';
  import TopBar from './TopBar.svelte';
  import type { Game } from './game.svelte.ts';
  import type { Tab } from './tabs.ts';

  let {
    game,
    layout,
    initialTab = 'programs',
    badges,
    onmenu,
    onback,
  }: {
    game: Game;
    layout: 'desktop' | 'tablet' | 'phone';
    initialTab?: Tab;
    badges: { programs: boolean; config: boolean; hardware: boolean };
    onmenu: () => void;
    /** Go back into the open universe. */
    onback: () => void;
  } = $props();

  let tab = $state<Tab>(untrack(() => initialTab));
  let sideTab = $state<'config' | 'log'>(untrack(() => (initialTab === 'log' ? 'log' : 'config')));

  const open = $derived.by(() => {
    void game.frame;
    const id = game.state.focus;
    return id ? (universeById(id) ?? null) : null;
  });
  const boot = $derived.by(() => {
    void game.frame;
    return !Object.values(game.state.universes).some((u) => u.unlocked);
  });

  const TABS: { id: Tab; label: string }[] = [
    { id: 'programs', label: 'Programs' },
    { id: 'config', label: 'Config' },
    { id: 'hardware', label: 'Hardware' },
    { id: 'log', label: 'Log' },
  ];
  const SIDE_TABS: { id: 'config' | 'log'; label: string }[] = [
    { id: 'config', label: 'Config' },
    { id: 'log', label: 'Log' },
  ];
  const dot = (t: Tab) => (t === 'programs' && badges.programs) || (t === 'config' && badges.config) || (t === 'hardware' && badges.hardware);
</script>

<div class="computer {layout}" data-testid="computer">
  <TopBar {game} {onmenu} />
  {#if open}
    <div class="back">
      <button class="buy primary" type="button" onclick={onback} data-testid="back-to-universe">
        <span aria-hidden="true">▸</span> Back to {open.file}
      </button>
      <span class="dim mono small">{open.name} is open{#if game.state.paused}, paused{/if}</span>
    </div>
  {/if}

  {#if layout === 'desktop'}
    <main class="grid3">
      <div class="col">
        <ProgramsPanel {game} onopen={onback} />
        <HardwarePanel {game} />
      </div>
      <div class="col">
        {#if boot}<BootCard {game} />{:else}<ConfigPanel {game} />{/if}
      </div>
      <div class="col">
        <LogPanel {game} />
      </div>
    </main>
  {:else if layout === 'tablet'}
    <main class="grid2">
      <div class="col">
        {#if boot}<BootCard {game} />{/if}
        <ProgramsPanel {game} onopen={onback} />
        <HardwarePanel {game} />
      </div>
      <div class="col">
        <div class="tabs" role="tablist" aria-label="Panels">
          {#each SIDE_TABS as t (t.id)}
            <button type="button" role="tab" aria-selected={sideTab === t.id} class:active={sideTab === t.id} onclick={() => (sideTab = t.id)}>
              {t.label}{#if dot(t.id)}<span class="dot" aria-label="something to buy"></span>{/if}
            </button>
          {/each}
        </div>
        {#if sideTab === 'config'}<ConfigPanel {game} />{:else}<LogPanel {game} />{/if}
      </div>
    </main>
  {:else}
    <main class="phone-main">
      {#if tab === 'programs'}
        {#if boot}<BootCard {game} />{/if}
        <ProgramsPanel {game} onopen={onback} />
      {:else if tab === 'config'}
        <ConfigPanel {game} />
      {:else if tab === 'hardware'}
        <HardwarePanel {game} />
      {:else}
        <LogPanel {game} />
      {/if}
    </main>
    <nav class="bottom" aria-label="Panels">
      {#each TABS as t (t.id)}
        <button type="button" aria-current={tab === t.id ? 'page' : undefined} class:active={tab === t.id} onclick={() => (tab = t.id)}>
          <span>{t.label}</span>{#if dot(t.id)}<span class="dot" aria-label="something to buy"></span>{/if}
        </button>
      {/each}
    </nav>
  {/if}
</div>

<style>
  .computer {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--bg);
  }
  .back {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }
  .small {
    font-size: 12px;
  }
  .dim {
    color: var(--dim);
  }
  main {
    flex: 1 1 auto;
    min-height: 0;
    padding: 10px;
    gap: 10px;
  }
  .grid3 {
    display: grid;
    grid-template-columns: 340px minmax(0, 1fr) 360px;
  }
  .grid2 {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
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
  /* One scroll on a phone: panels keep their full height and the page
     scrolls, so a long list of universes never squeezes the card above it. */
  .phone-main > :global(.panel) {
    flex-shrink: 0;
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
</style>
