<script lang="ts">
  // What the build on the faders will cost, paid when you jump back in
  // (D-027), and the big red button that does it. With nothing open, the
  // button just compiles the build. Before god.conf is written there is no
  // build to compile: `bare` leaves only RESUME, and only with a game open.
  import { universeById } from '../../core/registry.ts';
  import { resumeButton } from '../px/art.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import Odo from './Odo.svelte';
  import { tip } from './tip.ts';
  import { pendingBuild, recompile } from './view.ts';

  let { game, onresume, bare = false }: { game: Game; onresume: () => void; bare?: boolean } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const open = s.focus ? (universeById(s.focus) ?? null) : null;
    return { ...recompile(s, pendingBuild(s, game.draft)), open: open ? { file: open.file, name: open.name } : null, paused: s.paused };
  });

  let pressed = $state(false);
</script>

{#if bare}
  {#if view.open}
    <section class="recompile raised bare" aria-label="Resume">
      <div class="go">
        <button
          class="big"
          type="button"
          data-testid="back-to-universe"
          onpointerdown={() => (pressed = true)}
          onpointerup={() => (pressed = false)}
          onpointerleave={() => (pressed = false)}
          onclick={onresume}
          use:tip={`Go back into ${view.open.name}`}
        >
          <Sprite w={36} h={36} key={`r-${pressed}`} draw={(p) => resumeButton(p, 18, 16, 14, pressed)} />
          <span class="head">RESUME</span>
          <span class="sr"> {view.open.file}{view.paused ? ', paused' : ''}</span>
        </button>
        <kbd class="cap" use:tip={'Escape also goes back'}>Esc</kbd>
      </div>
    </section>
  {/if}
{:else}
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
      <p class="dim">Paid when you jump in</p>
    {:else}
      <p class="short">Short of cycles: {view.open ? 'Resume keeps' : 'it keeps'} the old build</p>
    {/if}
  {:else if view.running > 0}
    <p class="dim">Recompiling: {Math.ceil(view.running)} s</p>
  {:else}
    <p class="dim">The faders match the running build</p>
  {/if}
  <div class="go">
    {#if view.open}
      <button
        class="big"
        type="button"
        data-testid="back-to-universe"
        onpointerdown={() => (pressed = true)}
        onpointerup={() => (pressed = false)}
        onpointerleave={() => (pressed = false)}
        onclick={onresume}
        use:tip={view.changes.length && view.can ? `Compile the new build and go back into ${view.open.name}` : `Go back into ${view.open.name}`}
      >
        <Sprite w={36} h={36} key={`r-${pressed}`} draw={(p) => resumeButton(p, 18, 16, 14, pressed)} />
        <span class="head">RESUME</span>
        <span class="sr"> {view.open.file}{view.paused ? ', paused' : ''}</span>
      </button>
    {:else}
      <button class="big" type="button" disabled={!view.changes.length || !view.can} onclick={onresume} use:tip={'Compile the build on the faders'}>
        <Sprite w={36} h={36} key={`c-${pressed}`} draw={(p) => resumeButton(p, 18, 16, 14, pressed)} />
        <span class="head">RECOMPILE</span>
      </button>
    {/if}
    <div class="keys">
      <kbd class="cap" use:tip={'Escape also goes back'}>Esc</kbd>
      <button class="key" type="button" disabled={!game.draft} onclick={() => ((game.draft = null), game.bump())} use:tip={'Put the faders back to the running build'}>Undo</button>
    </div>
  </div>
</section>
{/if}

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
  /* The big button with its label, and Esc and Undo tucked under the label. */
  .bare .go {
    flex-direction: row;
    align-items: center;
    gap: calc(var(--u) * 8px);
    margin: 0;
    padding: 0;
  }
  .bare .go .big .head {
    padding-top: 0;
  }
  .bare .go .big {
    align-items: center;
  }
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
  .cap {
    font: inherit;
    padding: calc(var(--u) * 2px) calc(var(--u) * 5px) calc(var(--u) * 3px);
    background: var(--paper);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset 0 calc(var(--px) * -2) 0 var(--paper-dk);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  :global(.gc.phone) .big {
    min-height: 44px;
  }
  :global(.gc.phone) .cap {
    display: none;
  }
</style>
