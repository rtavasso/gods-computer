<script lang="ts">
  // The corkboard of unlocks: what your play has earned or is working
  // toward (running games in the background, their next versions), the
  // computer's parts built from what the universes make (D-032), and what the
  // computer offers (programs to write, the next installs, hardware, and the
  // mirror for Reflection). Everything here is earned (D-033).
  import { onMount } from 'svelte';
  import { cork, icon, pin } from '../px/art.ts';
  import { gameColor, pxCanvas } from '../px/kit.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import { corkboard, type Card } from './view.ts';

  let { game, onmirror }: { game: Game; onmirror: () => void } = $props();

  const board = $derived.by(() => {
    void game.frame;
    return corkboard(game.state, gameColor);
  });

  /** The refactor waiting for a second press. */
  let confirming = $state<string | null>(null);
  let tile = $state('');

  onMount(() => {
    const c = document.createElement('canvas');
    const p = pxCanvas(c, 48, 48);
    if (!p) return;
    cork(p);
    try {
      tile = `url(${c.toDataURL()})`;
    } catch {
      tile = '';
    }
  });

  function act(card: Card): void {
    const s = game.state;
    switch (card.kind) {
      case 'background': {
        const slot = s.universes[card.universe!]!;
        if (!slot.background) game.act({ type: 'buyBackground', universe: card.universe! });
        else game.act({ type: 'setResident', universe: card.universe!, on: !slot.resident });
        return;
      }
      case 'refactor':
        if (confirming !== card.key) {
          confirming = card.key;
          return;
        }
        confirming = null;
        game.act({ type: 'refactor', universe: card.universe! });
        return;
      case 'expose':
        game.act({ type: 'expose', universe: card.universe! });
        return;
      case 'write':
        game.act({ type: 'write', universe: card.universe! });
        return;
      case 'hardware':
        game.act({ type: 'buyUpgrade', id: card.upgrade! });
        return;
      case 'part':
        game.act({ type: 'buyPart', id: card.part! });
        return;
      case 'reflect':
        onmirror();
        return;
    }
  }
</script>

{#snippet cardView(card: Card)}
  <article class="card" class:ready={card.badge === 'READY'} class:dim={card.dim} data-card={card.key}>
    <span class="pin" aria-hidden="true"><Sprite w={6} h={6} key={card.color} draw={(p) => pin(p, 3, 3, card.color)} /></span>
    <Sprite w={16} h={16} key={`${card.icon}-${card.color}`} draw={(p) => icon(p, 0, 0, card.icon, card.color)} />
    <div class="body">
      <div class="top">
        <h4>{card.title}</h4>
        {#if card.badge}<span class="badge" class:on={card.badge === 'ON'}>{card.badge}</span>{/if}
      </div>
      <p class="sub">{card.sub}</p>
      {#if card.action}
        {#if card.kind === 'refactor' && confirming === card.key}
          <p class="warn">{game.state.universes[card.universe!] ? 'It starts over from nothing, with its constants reset. It keeps what God learned: ×1.25 output for each refactor.' : ''}</p>
        {/if}
        <div class="acts">
          <button class="key" class:gold={card.action.enabled && card.kind !== 'hardware' && !(card.kind === 'reflect' && card.badge !== 'READY')} type="button" disabled={!card.action.enabled} title={card.action.title} onclick={() => act(card)}>
            {card.kind === 'refactor' && confirming === card.key ? 'Refactor now' : card.action.label}
          </button>
          {#if card.kind === 'refactor' && confirming === card.key}
            <button class="key" type="button" onclick={() => (confirming = null)}>Cancel</button>
          {/if}
          {#if card.progress && card.kind === 'background'}<span class="dim">{card.progress.text}</span>{/if}
        </div>
      {/if}
      {#if card.progress && !(card.action && card.kind === 'background')}
        <div class="meter">
          <span class="bar" role="progressbar" aria-label={`${card.title}: ${card.progress.text}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(card.progress.at * 100)}>
            <i style:width={`${card.progress.at * 100}%`} style:background={card.color}></i>
          </span>
          <span class="num">{card.progress.text}</span>
        </div>
      {/if}
      {#if card.note}<p class="dim">{card.note}</p>{/if}
    </div>
  </article>
{/snippet}

<section class="cork" aria-labelledby="cork-h" style:background-image={tile}>
  <h2 id="cork-h" class="head label">UNLOCKS</h2>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="list scroll" tabindex="0" role="region" aria-labelledby="cork-h">
    {#if board.play.length}
      <h3 class="label small">FROM YOUR PLAY</h3>
      {#each board.play as card (card.key)}{@render cardView(card)}{/each}
    {/if}
    {#if board.parts.length}
      <h3 class="label small">PARTS, BUILT FROM YOUR UNIVERSES</h3>
      {#each board.parts as card (card.key)}{@render cardView(card)}{/each}
    {/if}
    <h3 class="label small">FROM THE COMPUTER</h3>
    {#each board.computer as card (card.key)}{@render cardView(card)}{/each}
  </div>
</section>

<style>
  .cork {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: calc(var(--u) * 8px);
    background-color: #c99d64;
    background-size: calc(var(--u) * 48px) calc(var(--u) * 48px);
    image-rendering: pixelated;
    box-shadow:
      0 0 0 calc(var(--px) * 4) #93603b,
      0 0 0 calc(var(--px) * 5) #4a2b1a,
      inset 0 0 0 var(--px) #6f442a;
  }
  .label {
    align-self: flex-start;
    padding: calc(var(--u) * 2px) calc(var(--u) * 5px);
    background: var(--paper);
    box-shadow: calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
    margin-bottom: calc(var(--u) * 6px);
  }
  .label.small {
    font-weight: normal;
    font-size: inherit;
    margin-top: calc(var(--u) * 4px);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: calc(var(--u) * 8px);
    overflow-y: auto;
    min-height: 0;
    padding: calc(var(--u) * 3px) calc(var(--u) * 3px) calc(var(--u) * 6px);
  }
  .card {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 6px) calc(var(--u) * 6px) calc(var(--u) * 6px) calc(var(--u) * 5px);
    background: #ece5d4;
    box-shadow: calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
  }
  .card.ready {
    background: var(--paper);
    box-shadow:
      0 0 0 var(--px) var(--gold),
      calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
  }
  .card.dim {
    background: #e2d9c4;
  }
  .pin {
    position: absolute;
    top: calc(var(--u) * -3px);
    left: 50%;
    transform: translateX(-50%);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: calc(var(--u) * 2px);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: calc(var(--u) * 4px);
  }
  h4 {
    margin: 0;
    font: inherit;
  }
  .sub {
    color: var(--ink2);
  }
  .warn {
    color: #7a2620;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
    margin-top: calc(var(--u) * 3px);
  }
  .meter {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 5px);
    margin-top: calc(var(--u) * 3px);
  }
  .bar {
    flex: 1;
    height: calc(var(--u) * 5px);
    background: #c8bba0;
  }
  .bar i {
    display: block;
    height: 100%;
  }
  .num {
    white-space: nowrap;
  }
  :global(.gc.phone) .cork {
    flex: 1;
  }
</style>
