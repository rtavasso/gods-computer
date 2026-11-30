<script lang="ts">
  // The computer itself, on a corkboard, grouped by what each part does
  // (D-034): hardware that makes cycles, the patch bay that routes output,
  // parts built from material, god.conf and its faders, prayers waiting to
  // be answered, the test suite, and the mirror with its cron jobs (D-036).
  // Each group appears once it is unlocked; the next one still locked is
  // pinned up as a note that says what opens it. Each universe's own
  // upgrades live on its screen, not here.
  import { onMount } from 'svelte';
  import { cork } from '../px/art.ts';
  import { gameColor, pxCanvas } from '../px/kit.ts';
  import type { Game } from '../game.svelte.ts';
  import CardView from './CardView.svelte';
  import { computerBoard } from './board.ts';
  import { tip } from './tip.ts';

  let { game, onmirror, onpatch, ontests = () => {} }: { game: Game; onmirror: () => void; onpatch: () => void; ontests?: () => void } = $props();

  function open(to: 'patch' | 'mirror' | 'tests'): void {
    if (to === 'patch') onpatch();
    else if (to === 'tests') ontests();
    else onmirror();
  }

  const board = $derived.by(() => {
    void game.frame;
    return computerBoard(game.state, gameColor);
  });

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
</script>

<section class="cork" aria-labelledby="cork-h" style:background-image={tile}>
  <h2 id="cork-h" class="head label">THE COMPUTER</h2>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="list scroll" tabindex="0" role="region" aria-label="The computer’s parts, by subsystem">
    {#each board.groups as g (g.id)}
      <section class="group" data-group={g.id} aria-labelledby={`grp-${g.id}`}>
        <h3 class="label small" id={`grp-${g.id}`}>{g.name}</h3>
        <p class="what">{g.what}</p>
        {#if g.summary || g.open}
          <div class="summary">
            {#if g.summary}<span>{g.summary}</span>{/if}
            {#if g.open}
              <button class="key" type="button" aria-haspopup="dialog" onclick={() => g.open && open(g.open.to)}>{g.open.label}</button>
            {/if}
          </div>
        {/if}
        {#if g.effect}
          <div class="effect" data-testid="effect">
            <span>{g.effect.label}</span>
            <span class="bar" role="progressbar" aria-label={`${g.effect.label}: ${Math.ceil(g.effect.left)} s left`} aria-valuemin="0" aria-valuemax={g.effect.of} aria-valuenow={Math.ceil(g.effect.left)}>
              <i style:width={`${(g.effect.left / g.effect.of) * 100}%`}></i>
            </span>
            <span class="num">{Math.ceil(g.effect.left)} s</span>
          </div>
        {/if}
        {#each g.cards as card (card.key)}<CardView {game} {card} {onmirror} />{/each}
        {#if g.next}<p class="next">{g.next}</p>{/if}
      </section>
    {/each}
    {#if board.teaser}
      <aside class="teaser" aria-label={`Still locked: ${board.teaser.name}`} use:tip={board.teaser.what}>
        <span class="lock" aria-hidden="true"></span>
        <div>
          <p class="name">{board.teaser.name}</p>
          <p>{board.teaser.opens}</p>
        </div>
      </aside>
    {/if}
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
    margin: 0;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: calc(var(--u) * 10px);
    overflow-y: auto;
    min-height: 0;
    padding: calc(var(--u) * 3px) calc(var(--u) * 3px) calc(var(--u) * 6px);
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: calc(var(--u) * 6px);
  }
  .what {
    color: #3a2a1a;
    background: rgba(255, 250, 240, 0.55);
    padding: calc(var(--u) * 2px) calc(var(--u) * 4px);
  }
  .summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--u) * 4px);
    padding: calc(var(--u) * 3px) calc(var(--u) * 4px);
    background: var(--paper);
    box-shadow: calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
  }
  .effect {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
    padding: calc(var(--u) * 3px) calc(var(--u) * 4px);
    background: var(--paper);
    box-shadow:
      0 0 0 var(--px) var(--gold),
      calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
  }
  .effect .bar {
    flex: 1;
    height: calc(var(--u) * 4px);
    background: #c8bba0;
  }
  .effect .bar i {
    display: block;
    height: 100%;
    background: var(--gold);
  }
  .next {
    color: #3a2a1a;
    padding: 0 calc(var(--u) * 4px);
  }
  .teaser {
    display: flex;
    align-items: flex-start;
    gap: calc(var(--u) * 5px);
    padding: calc(var(--u) * 5px);
    color: var(--ink2);
    background: rgba(226, 217, 196, 0.85);
    box-shadow:
      inset 0 0 0 var(--px) #8a6a3e,
      calc(var(--px) * 2) calc(var(--px) * 2) 0 rgba(138, 106, 62, 0.6);
  }
  .teaser .name {
    color: var(--ink);
  }
  .lock {
    flex: 0 0 auto;
    width: calc(var(--u) * 7px);
    height: calc(var(--u) * 6px);
    margin-top: calc(var(--u) * 3px);
    background: var(--cream-dk);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  :global(.gc.phone) .cork {
    flex: 1;
  }
</style>
