<script lang="ts">
  // The open universe, full screen (D-024). The computer is one small button
  // in the corner; nothing else from the idle layer sits around the game.
  import { constantValues, isRunning } from '../core/engine.ts';
  import { universeById } from '../core/registry.ts';
  import { VIEWS, type UniverseView } from '../universes/view.ts';
  import { sharedAudio } from './audio.ts';
  import type { Device } from './device.ts';
  import type { Game } from './game.svelte.ts';

  let {
    game,
    device,
    covered = false,
    nudge = false,
    oncomputer,
    onownspause,
  }: {
    game: Game;
    device: Device;
    /** The computer screen is open over the game. */
    covered?: boolean;
    /** Something on the computer is worth a look (a quiet dot on the button). */
    nudge?: boolean;
    oncomputer: () => void;
    /** Tells the shell whether the mounted game draws its own pause menu. */
    onownspause?: (owns: boolean) => void;
  } = $props();

  let ownsPause = $state(false);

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
  const paused = $derived.by(() => {
    void game.frame;
    return game.state.paused && !covered && !ownsPause;
  });
  // Read by the view every frame, outside Svelte's tracking.
  let coveredNow = false;
  $effect(() => {
    coveredNow = covered;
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
        ownsPause = !!view.ownsPause;
        onownspause?.(ownsPause);
        view.mount(el, {
          slot: () => game.state.universes[id]!,
          constants: () => constantValues(game.state, id),
          shared: () => game.state.shared,
          running: () => {
            const slot = game.state.universes[id];
            return !!slot && isRunning(game.state, slot);
          },
          paused: () => (game.state.recompile > 0 ? 'recompiling' : game.pauseReason()),
          setPaused: (on) => game.setMenuPause(on),
          toComputer: () => oncomputer(),
          sinceTick: () => {
            const s = game.state;
            if (s.recompile > 0 || s.paused) return 0;
            return game.sinceTick() + (s.universes[id]?.lag ?? 0);
          },
          visible: () => !coveredNow,
          // Stamped with when it happened, so the universe sees the exact moment.
          dispatch: (action) => game.act({ type: 'universe', universe: id, action, at: game.sinceTick() }),
          audio: () => (game.frozen ? null : sharedAudio(device)),
          audioOffsetMs: () => device.get().audioOffsetMs,
          settings: () => device.forUniverse(id),
          setSettings: (patch) => device.setForUniverse(id, patch),
          host: 'computer',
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
</script>

<section class="universe" class:covered aria-label={sim ? `${sim.name} universe` : 'Universe'} inert={covered} aria-hidden={covered}>
  {#if error}<p class="err">{error}</p>{/if}
  <div class="viewport" bind:this={host} data-testid="universe-viewport"></div>
  {#if !ownsPause}
    <button class="corner" type="button" aria-label="Back to God's Computer" title="God's Computer (Esc)" onclick={oncomputer} data-testid="to-computer">
      <span class="led" aria-hidden="true"></span>
      {#if nudge}<span class="dot" aria-hidden="true"></span>{/if}
    </button>
  {/if}
  {#if paused}
    <div class="paused" role="status">
      <p class="mono">paused</p>
      <p class="dim">Click or press a key to carry on.</p>
    </div>
  {/if}
</section>

<style>
  .universe {
    position: absolute;
    inset: 0;
    z-index: 0;
    background: var(--bg);
    overflow: hidden;
  }
  .universe.covered {
    visibility: hidden;
  }
  .viewport {
    position: absolute;
    inset: 0;
  }
  /* The one way back to the computer: small, quiet, out of the game's way. */
  .corner {
    position: absolute;
    top: max(6px, env(safe-area-inset-top));
    left: max(6px, env(safe-area-inset-left));
    z-index: 20;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    appearance: none;
    border: 1px solid transparent;
    border-radius: var(--radius);
    background: rgb(18 20 23 / 0.55);
    cursor: pointer;
    opacity: 0.7;
    transition: opacity 120ms;
  }
  .corner:hover,
  .corner:focus-visible {
    opacity: 1;
    border-color: var(--line);
  }
  .led {
    width: 12px;
    height: 12px;
    border-radius: 2px;
    background: var(--cycles);
  }
  .dot {
    position: absolute;
    top: 7px;
    right: 7px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--text);
  }
  .paused {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 15;
    padding: 16px 22px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: rgb(18 20 23 / 0.85);
    text-align: center;
    pointer-events: none;
  }
  .paused p {
    margin: 0;
  }
  .paused .mono {
    font-size: 18px;
    color: var(--text);
  }
  .dim {
    color: var(--dim);
    font-size: 13px;
    margin-top: 4px;
  }
  .err {
    position: absolute;
    z-index: 5;
    color: var(--bad);
    padding: 12px 12px 12px 60px;
  }
</style>
