<script lang="ts">
  import { Decimal, format } from '../core/bignum.ts';
  import { constantValues, isRunning } from '../core/engine.ts';
  import { UNIVERSES, universeById } from '../core/registry.ts';
  import { VIEWS, type UniverseView } from '../universes/view.ts';
  import type { Game } from './game.svelte.ts';

  let { game }: { game: Game } = $props();

  let host = $state<HTMLDivElement | null>(null);
  let error = $state<string | null>(null);

  const focus = $derived.by(() => {
    void game.frame;
    return game.state.focus;
  });
  // Remount when the state object itself is replaced (import, reset, sample).
  const stateKey = $derived.by(() => {
    void game.frame;
    return game.state;
  });

  const boot = $derived.by(() => {
    void game.frame;
    const s = game.state;
    // The first universe is written from here; the rest from ~/universes.
    const first = UNIVERSES[0]!;
    if (Object.values(s.universes).some((u) => u.unlocked)) return null;
    const cost = new Decimal(first.unlock.cycles);
    const have = s.computer.compute;
    return {
      cost: format(cost),
      have: format(have.min(cost)),
      pct: Math.min(100, cost.gt(0) ? have.div(cost).toNumber() * 100 : 100),
      can: have.gte(cost),
      id: first.id,
      file: first.file,
    };
  });

  $effect(() => {
    const id = focus;
    void stateKey;
    const el = host;
    if (!id || !el) return;
    const loader = VIEWS[id];
    if (!loader) {
      error = `No renderer for ${id}`;
      return;
    }
    let view: UniverseView | null = null;
    let cancelled = false;
    error = null;
    loader()
      .then((mod) => {
        if (cancelled) return;
        view = mod.default();
        view.mount(el, {
          slot: () => game.state.universes[id]!,
          constants: () => constantValues(game.state, id),
          shared: () => game.state.shared,
          running: () => {
            const slot = game.state.universes[id];
            return !!slot && isRunning(game.state, slot);
          },
          paused: () => (game.state.recompile > 0 ? 'recompiling' : game.state.paused ? 'paused' : null),
          sinceTick: () => {
            const s = game.state;
            if (s.recompile > 0 || s.paused) return 0;
            return game.sinceTick() + (s.universes[id]?.lag ?? 0);
          },
          // Stamped with when it happened, so the universe sees the exact moment.
          dispatch: (action) => game.act({ type: 'universe', universe: id, action, at: game.sinceTick() }),
          frozen: game.frozen,
        });
      })
      .catch((e) => {
        error = `Could not load ${id}: ${e}`;
      });
    return () => {
      cancelled = true;
      view?.unmount();
    };
  });

  const sim = $derived(focus ? universeById(focus) : undefined);
  const paused = $derived.by(() => {
    void game.frame;
    return game.state.paused;
  });
</script>

<section class="universe" aria-label={sim ? `${sim.name} universe` : 'Universe'}>
  {#if boot}
    <div class="empty">
      <p class="mono prompt">$ ls ~/universes<br /><span class="dim">(empty)</span></p>
      <h1>Nothing exists yet.</h1>
      <p class="dim">God's computer is on and idling. Every second it earns a cycle. Spend five to write your first program.</p>
      <div class="bar" role="progressbar" aria-label={`Cycles toward ${boot.file}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(boot.pct)}>
        <i style:width={`${boot.pct}%`}></i>
      </div>
      <p class="num dim small">{boot.have} / {boot.cost} cycles</p>
      <button class="buy primary big" type="button" disabled={!boot.can} onclick={() => game.act({ type: 'write', universe: boot.id })}>
        Write {boot.file} <span class="cost">{boot.cost} cycles</span>
      </button>
    </div>
  {:else if !focus}
    <div class="empty">
      <p class="mono prompt">$ <span class="dim">no universe open</span></p>
      <p class="dim">Open a program from ~/universes to play it. Programs that aren't open stop, unless they run in the background.</p>
      <button class="buy primary big" type="button" onclick={() => game.act({ type: 'focus', universe: 'hello-world' })}>Open hello.c</button>
    </div>
  {:else}
    <div class="titlebar mono">
      <span class="file">{sim?.file}</span>
      <span class="dim">{sim?.name} · v{game.state.universes[focus]?.version ?? 1}</span>
      {#if paused}<span class="paused" role="status">paused while you're away</span>{/if}
      <button class="close" type="button" aria-label="Close this universe" onclick={() => game.act({ type: 'focus', universe: null })}>close</button>
    </div>
    {#if error}<p class="err">{error}</p>{/if}
    <div class="viewport" bind:this={host} data-testid="universe-viewport"></div>
  {/if}
</section>

<style>
  .universe {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .titlebar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px 4px 12px;
    font-size: 13px;
    border-bottom: 1px solid var(--line);
    background: var(--panel-2);
  }
  .file {
    color: var(--kw);
  }
  .paused {
    color: var(--warn);
    font-size: 12px;
  }
  .close {
    margin-left: auto;
    appearance: none;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius);
    color: var(--dim);
    min-height: 44px;
    min-width: 44px;
    padding: 0 10px;
    cursor: pointer;
    font-family: var(--mono);
  }
  .close:hover {
    border-color: var(--line);
  }
  .viewport {
    flex: 1 1 auto;
    min-height: 0;
    position: relative;
  }
  .empty {
    margin: auto;
    padding: 24px;
    max-width: 420px;
    display: grid;
    gap: 12px;
    justify-items: start;
  }
  h1 {
    margin: 0;
    font-size: 24px;
  }
  .prompt {
    margin: 0;
    color: var(--good);
    font-size: 14px;
  }
  .dim {
    color: var(--dim);
    margin: 0;
  }
  .small {
    font-size: 13px;
  }
  .bar {
    width: 100%;
    height: 8px;
    border-radius: 4px;
    background: var(--panel-2);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--cycles);
  }
  .big {
    min-height: 52px;
    font-size: 15px;
    padding: 0 18px;
  }
  .err {
    color: var(--bad);
    padding: 12px;
  }
</style>
