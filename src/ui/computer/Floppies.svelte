<script lang="ts">
  // Saved builds on floppies. An empty one saves the running build; a used
  // one puts its build on the faders (or is saved over).
  import { FLOPPY_COLORS, floppy } from '../px/art.ts';
  import { P } from '../px/kit.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import { floppies, pendingBuild } from './view.ts';

  let { game }: { game: Game } = $props();

  const view = $derived.by(() => {
    void game.frame;
    return floppies(game.state, pendingBuild(game.state, game.draft));
  });

  /** The floppy whose two choices are showing. */
  let picked = $state<number | null>(null);

  function press(slot: number, empty: boolean): void {
    if (empty) {
      game.act({ type: 'savePreset', slot });
      picked = null;
      return;
    }
    picked = picked === slot ? null : slot;
  }

  function load(slot: number): void {
    const preset = game.state.presets[slot];
    if (preset) game.draft = { ...preset };
    picked = null;
    game.bump();
  }

  function save(slot: number): void {
    game.act({ type: 'savePreset', slot });
    picked = null;
  }
</script>

<section class="floppies" aria-labelledby="fl-h">
  <h2 id="fl-h" class="plaque">SAVED BUILDS</h2>
  <div class="disks">
    {#each view as f (f.slot)}
      <button
        class="disk"
        type="button"
        onclick={() => press(f.slot, f.empty)}
        aria-expanded={f.empty ? undefined : picked === f.slot}
        aria-label={f.empty ? `Save the running build on floppy ${f.slot + 1}` : `Floppy ${f.slot + 1}: ${f.lines.join(', ')}${f.inUse ? ', in use' : ''}`}
      >
        <Sprite
          w={54}
          h={57}
          key={`${f.lines.join()}|${f.inUse}|${f.onFaders}|${f.cost}|${f.empty}`}
          draw={(p) =>
            floppy(
              p,
              2,
              2,
              f.empty ? ['empty'] : f.lines,
              f.empty ? 'SAVE' : f.inUse ? 'in use' : f.cost || 'same',
              f.empty ? P.ink2 : f.inUse ? '#2f6f3f' : f.can ? P.ink : '#b3261e',
              FLOPPY_COLORS[f.slot % FLOPPY_COLORS.length]!,
              f.onFaders && !f.empty,
              50,
              53,
            )}
        />
      </button>
    {/each}
  </div>
  {#if picked !== null}
    <div class="pick" role="group" aria-label={`Floppy ${picked + 1}`}>
      <button class="key" type="button" onclick={() => load(picked!)}>Load onto faders</button>
      <button class="key" type="button" onclick={() => save(picked!)}>Save running build here</button>
    </div>
  {/if}
</section>

<style>
  .floppies {
    display: grid;
    justify-items: center;
    gap: calc(var(--u) * 3px);
  }
  .disks {
    display: flex;
    gap: calc(var(--u) * 6px);
  }
  .disk {
    appearance: none;
    border: 0;
    padding: 0;
    background: none;
    cursor: pointer;
  }
  .disk:hover {
    transform: translateY(calc(var(--u) * -2px));
  }
  .plaque {
    order: 2;
    padding: calc(var(--u) * 1px) calc(var(--u) * 12px);
    color: #f6ead0;
    background: #4a2b1a;
    box-shadow: 0 0 0 var(--px) #2e1a0f;
    font-weight: normal;
    font-size: inherit;
  }
  .pick {
    order: 3;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: calc(var(--u) * 5px);
    padding: calc(var(--u) * 3px);
  }
  :global(.gc.stacked) .floppies {
    grid-template-columns: auto 1fr;
    align-items: center;
    padding: calc(var(--u) * 5px);
    background: var(--pit);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  :global(.gc.stacked) .plaque {
    order: 0;
    background: none;
    box-shadow: none;
    color: var(--cream-md);
    padding: 0 calc(var(--u) * 4px);
    max-width: calc(var(--u) * 50px);
  }
  :global(.gc.stacked) .pick {
    grid-column: 1 / -1;
  }
</style>
