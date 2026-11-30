<script lang="ts">
  // One cartridge, opened up: how it is doing, what the shared constants do
  // inside it, and its own config.h.
  import { format } from '../../core/bignum.ts';
  import { cyclesPerOutput, isRunning, outputRate, pipeFrom, rawComplexity, sharedUnlocked } from '../../core/engine.ts';
  import { universeById } from '../../core/registry.ts';
  import ConfigPanel from '../ConfigPanel.svelte';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { cartridges, pendingBuild } from './view.ts';

  let { game, id, onclose, onplay }: { game: Game; id: string; onclose: () => void; onplay: (id: string) => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const sim = universeById(id);
    const slot = s.universes[id];
    if (!sim || !slot?.unlocked) return null;
    const cart = cartridges(s, pendingBuild(s, game.draft)).find((c) => c.id === id)!;
    const version = sim.versions[Math.min(sim.versions.length, slot.version) - 1]!;
    const piped = pipeFrom(s, id);
    const running = isRunning(s, slot);
    return {
      cart,
      title: `${sim.file} v${slot.version}`,
      name: sim.name,
      line: piped
        ? `stdout → ${piped.to}`
        : running
          ? `+${format(outputRate(s, slot).mul(cyclesPerOutput(s, sim)), { fraction: true })} cycles/s`
          : 'Not running',
      complexity: `complexity ${format(rawComplexity(s, id), { fraction: true })}/${version.cap}`,
      reads: cart.reads.map((r) => ({ ...r, live: sharedUnlocked(s, r.id) })),
    };
  });
</script>

{#if view}
  <Dialog title={view.title} {onclose} wide>
    <div class="status">
      <p><strong>{view.name}</strong>: {view.line} · {view.complexity}</p>
      {#if view.cart.detail}<p class:bad={view.cart.health === 'crashed'} class:warn={view.cart.health === 'fragile'}>{view.cart.detail}</p>{/if}
      <div class="acts">
        <button class="key gold" type="button" onclick={() => onplay(id)}>{view.cart.open ? 'Play' : 'Open'} {view.name}</button>
        {#if view.cart.open}
          <button class="key" type="button" onclick={() => game.act({ type: 'focus', universe: null })} title="Stops it, unless it runs in the background">Close program</button>
        {/if}
      </div>
    </div>
    {#if view.reads.length}
      <section class="reads" aria-label="The build here">
        <h3 class="head">THE BUILD HERE</h3>
        <p class="verdict">{view.cart.verdict}: {view.cart.note}</p>
        <ul>
          {#each view.reads as r (r.id)}
            <li class:off={!r.live}>
              <strong>{r.id}</strong>{#if r.stable} <span class="dim">(stable {r.stable})</span>{/if}{#if r.past} <span class="badge">PAST EDGE</span>{/if}
              <br />{r.effect}{#if !r.live} <span class="dim">(fader still sealed)</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    <div class="screen">
      <ConfigPanel {game} universe={id} />
    </div>
  </Dialog>
{/if}

<style>
  .status {
    display: grid;
    gap: calc(var(--u) * 4px);
  }
  .bad {
    color: #9e2a24;
  }
  .warn {
    color: #7a4a0a;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--u) * 6px);
    margin-top: calc(var(--u) * 2px);
  }
  .reads .verdict {
    margin: calc(var(--u) * 2px) 0 0;
  }
  .reads ul {
    list-style: none;
    margin: calc(var(--u) * 3px) 0 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 5px);
  }
  .reads strong,
  .status strong {
    font-weight: normal;
    text-decoration: underline;
    text-underline-offset: calc(var(--u) * 2px);
  }
  .off {
    color: var(--ink2);
  }
  .screen {
    padding: calc(var(--u) * 3px);
    background: var(--pit);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .screen :global(.panel) {
    border: 0;
    max-height: none;
  }
</style>
