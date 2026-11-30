<script lang="ts">
  // What the build on the faders will cost, paid when you jump back into a
  // game (D-027), and the big red button that compiles it now. Going back
  // into the open game is the universes grid's key (D-037: no RESUME here,
  // Riley: "the resume button is confusing").
  import { resumeButton } from '../px/art.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import Odo from './Odo.svelte';
  import { tip } from './tip.ts';
  import { pendingBuild, recompile } from './view.ts';

  let { game, oncompile }: { game: Game; oncompile: () => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    return recompile(s, pendingBuild(s, game.draft));
  });

  let pressed = $state(false);
</script>

<section class="recompile raised" aria-labelledby="rc-h">
  <h2 id="rc-h" class="head">RECOMPILE</h2>
  <div class="cost">
    <Odo value={view.changes.length ? view.costDigits : '0'} />
    <p>CYCLES<br /><span class="dim">of {view.have}</span></p>
  </div>
  {#if view.changes.length}
    <ul class="changes">
      {#each view.changes as c (c)}<li>{c}</li>{/each}
    </ul>
    {#if view.can}
      <p class="dim">Paid when you jump in, or now</p>
    {:else}
      <p class="short">Short of cycles: it keeps the old build</p>
    {/if}
  {:else if view.running > 0}
    <p class="dim">Recompiling: {Math.ceil(view.running)} s</p>
  {:else}
    <p class="dim">The faders match the running build</p>
  {/if}
  <div class="go">
    <button
      class="big"
      type="button"
      disabled={!view.changes.length || !view.can}
      onpointerdown={() => (pressed = true)}
      onpointerup={() => (pressed = false)}
      onpointerleave={() => (pressed = false)}
      onclick={oncompile}
      use:tip={'Compile the build on the faders now'}
    >
      <Sprite w={36} h={36} key={`c-${pressed}`} draw={(p) => resumeButton(p, 18, 16, 14, pressed)} />
      <span class="head">RECOMPILE</span>
    </button>
    <div class="keys">
      <button class="key" type="button" disabled={!game.draft} onclick={() => ((game.draft = null), game.bump())} use:tip={'Put the faders back to the running build'}>Undo</button>
    </div>
  </div>
</section>

<style>
  .recompile {
    padding: calc(var(--u) * 6px) calc(var(--u) * 8px);
    display: grid;
    align-content: start;
    gap: calc(var(--u) * 4px);
    min-width: 0;
  }
  .cost {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
  }
  .changes {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .short {
    color: #9e2a24;
  }
  /* The big button with its label, and Undo tucked under the label. */
  .go {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin-top: auto;
    padding-top: calc(var(--u) * 4px);
  }
  .go .big {
    align-items: flex-start;
  }
  .go .big .head {
    padding-top: calc(var(--u) * 5px);
  }
  .go .keys {
    margin: calc(var(--u) * -17px) 0 0 calc(var(--u) * 40px);
  }
  :global(.gc.phone) .go {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 6px);
  }
  :global(.gc.phone) .go .big {
    align-items: center;
  }
  :global(.gc.phone) .go .big .head {
    padding-top: 0;
  }
  :global(.gc.phone) .go .keys {
    margin: 0;
  }
  .big {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
    cursor: pointer;
  }
  .big:disabled {
    cursor: default;
    opacity: 0.55;
  }
  .keys {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
  :global(.gc.phone) .big {
    min-height: 44px;
  }
</style>
