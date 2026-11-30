<script lang="ts">
  // The single-universe page (play.html?u=<id>): one game alone, full
  // screen, with no computer around it, so it can be judged as a standalone
  // game. The page's menu holds what the computer would: version, constants,
  // the build, sound, and starting over.
  import { onMount, untrack } from 'svelte';
  import { format } from '../core/bignum.ts';
  import { SHARED_CONSTANTS } from '../core/build.ts';
  import type { UniverseSim } from '../core/universe.ts';
  import { sharedAudio } from '../ui/audio.ts';
  import type { Device } from '../ui/device.ts';
  import { VIEWS, type UniverseView } from '../universes/view.ts';
  import type { SoloGame } from './solo-game.svelte.ts';

  let { game, device, sim }: { game: SoloGame; device: Device; sim: UniverseSim } = $props();

  let host = $state<HTMLDivElement | null>(null);
  let error = $state<string | null>(null);
  let menuOpen = $state(false);
  let ownsPause = $state(false);
  let confirmRestart = $state(false);
  /** Remount the view when the run is replaced (restart, version change). */
  let run = $state(0);
  let menuNow = false;

  function setMenu(on: boolean) {
    menuOpen = on;
    menuNow = on;
    confirmRestart = false;
    game.setMenu(on);
  }

  onMount(() => {
    game.start();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      setTimeout(() => {
        if (e.defaultPrevented) return;
        if (menuNow) setMenu(false);
        else if (!ownsPause) setMenu(true);
      }, 0);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      game.stop();
    };
  });

  $effect(() => {
    void run;
    const el = host;
    if (!el) return;
    const loader = VIEWS[sim.id];
    if (!loader) {
      error = `No renderer for ${sim.id}`;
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
        view.mount(el, {
          slot: () => game.solo.slot,
          constants: () => game.solo.constants(),
          shared: () => game.solo.shared,
          running: () => !game.paused(),
          paused: () => game.pauseReason(),
          setPaused: (on) => game.setGameMenu(on),
          toComputer: () => setMenu(true),
          sinceTick: () => game.sinceTick(),
          visible: () => !menuNow,
          dispatch: (action) => game.act(action),
          audio: () => (game.frozen ? null : sharedAudio(device)),
          audioOffsetMs: () => device.get().audioOffsetMs,
          settings: () => device.forUniverse(sim.id),
          setSettings: (patch) => device.setForUniverse(sim.id, patch),
          host: 'solo',
          frozen: game.frozen,
        });
      })
      .catch((e) => {
        error = `Could not load ${sim.id}: ${e}`;
      });
    return () => {
      cancelled = true;
      view?.unmount();
    };
  });

  const info = $derived.by(() => {
    void game.frame;
    const s = game.solo;
    const version = sim.versions[s.slot.version - 1]!;
    return {
      version: s.slot.version,
      versionName: version.name,
      cap: version.cap,
      complexity: format(s.complexity(), { fraction: true }),
      output: format(s.output),
      time: s.time,
      levels: sim.constants.map((c) => ({ def: c, level: s.slot.constants[c.id]?.setting ?? 0 })),
      shared: SHARED_CONSTANTS.map((c) => ({ def: c, value: s.shared[c.id] ?? c.default })),
      paused: game.paused() && !menuOpen && !ownsPause,
    };
  });

  function setLevel(id: string, level: number) {
    game.solo.setLevel(id, level);
    game.save();
    game.bump();
  }

  function setShared(id: string, value: number) {
    game.solo.setShared({ [id]: value });
    game.save();
    game.bump();
  }

  function restart(version?: number) {
    game.restart(version);
    run++;
    setMenu(false);
  }

  // Device settings, kept on this device.
  const startDevice = untrack(() => device.get());
  let volume = $state(Math.round(startDevice.volume * 100));
  let muted = $state(startDevice.muted);
  let offset = $state(startDevice.audioOffsetMs);
  $effect(() => {
    device.set({ volume: volume / 100, muted, audioOffsetMs: Number(offset) || 0 });
  });

  function clock(t: number): string {
    const m = Math.floor(t / 60);
    const h = Math.floor(m / 60);
    return h > 0 ? `${h}h ${m % 60}m` : `${m}m ${Math.floor(t % 60)}s`;
  }
</script>

<div class="play" data-testid="play">
  <section class="universe" aria-label={`${sim.name} universe`} inert={menuOpen} aria-hidden={menuOpen}>
    {#if error}<p class="err">{error}</p>{/if}
    <div class="viewport" bind:this={host} data-testid="universe-viewport"></div>
    {#if !ownsPause}
      <button class="corner" type="button" aria-label="Menu" title="Menu (Esc)" onclick={() => setMenu(true)} data-testid="to-menu">
        <span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>
      </button>
    {/if}
    {#if info.paused}
      <div class="paused" role="status"><p class="mono">paused</p><p class="dim">Click or press a key to carry on.</p></div>
    {/if}
  </section>

  {#if menuOpen}
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="play-h">
      <header>
        <div>
          <h1 id="play-h">{sim.name}</h1>
          <p class="mono dim small">{sim.file} · v{info.version} "{info.versionName}" · played {clock(info.time)}</p>
        </div>
        <button class="buy primary" type="button" onclick={() => setMenu(false)}>Resume</button>
      </header>

      <section>
        <h2>This run</h2>
        <p class="num">complexity {info.complexity}/{info.cap} <span class="dim">·</span> {info.output} {sim.outputUnit}</p>
        <div class="row">
          {#each sim.versions as v (v.version)}
            <button class="buy" class:on={v.version === info.version} type="button" onclick={() => restart(v.version)} title={v.summary}>
              Start v{v.version} "{v.name}"
            </button>
          {/each}
        </div>
        <button class="buy danger" type="button" onclick={() => (confirmRestart ? restart() : (confirmRestart = true))}>
          {confirmRestart ? 'Tap again to start over' : 'Start over'}
        </button>
      </section>

      {#if info.levels.length}
        <section>
          <h2>Constants</h2>
          <p class="dim small">Inside God's Computer these cost cycles. Here they're free, to try the game at any level.</p>
          {#each info.levels as l (l.def.id)}
            <div class="const">
              <span class="mono">{l.def.name}</span>
              <span class="num">{l.def.display ? l.def.display(l.def.value(l.level)) : format(l.def.value(l.level), { fraction: true })}</span>
              <span class="step">
                <button class="buy" type="button" aria-label={`Lower ${l.def.name}`} disabled={l.level <= 0} onclick={() => setLevel(l.def.id, l.level - 1)}>−</button>
                <span class="num lvl">{l.level}/{l.def.maxLevel}</span>
                <button class="buy" type="button" aria-label={`Raise ${l.def.name}`} disabled={l.level >= l.def.maxLevel} onclick={() => setLevel(l.def.id, l.level + 1)}>+</button>
              </span>
            </div>
          {/each}
        </section>
      {/if}

      <section>
        <h2>The build</h2>
        {#each info.shared as c (c.def.id)}
          <label class="const">
            <span class="mono">{c.def.name}</span>
            <input
              type="range"
              min={c.def.min}
              max={c.def.max}
              step={c.def.step}
              value={c.value}
              aria-label={c.def.name}
              oninput={(e) => setShared(c.def.id, Number((e.currentTarget as HTMLInputElement).value))}
            />
            <span class="num">{c.def.display ? c.def.display(c.value) : c.value}</span>
          </label>
        {/each}
      </section>

      <section>
        <h2>Sound on this device</h2>
        <div class="row">
          <label class="field">Volume <input type="range" min="0" max="100" step="5" bind:value={volume} aria-label="Volume" /></label>
          <label class="field"><input type="checkbox" bind:checked={muted} /> Mute</label>
          <label class="field">Audio delay <input class="ms" type="number" min="-500" max="500" step="5" bind:value={offset} aria-label="Audio delay in milliseconds" /> ms</label>
        </div>
      </section>

      <nav class="links">
        <a href="./play.html">All universes</a>
        <a href="./">God's Computer</a>
      </nav>
    </div>
  {/if}
</div>

<style>
  .play {
    position: fixed;
    inset: 0;
    background: var(--bg);
  }
  .universe {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
  }
  .viewport {
    position: absolute;
    inset: 0;
  }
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
  }
  .corner:hover,
  .corner:focus-visible {
    opacity: 1;
    border-color: var(--line);
  }
  .bars {
    display: grid;
    gap: 3px;
  }
  .bars i {
    display: block;
    width: 16px;
    height: 2px;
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
  .sheet {
    position: absolute;
    inset: 0;
    z-index: 30;
    overflow: auto;
    background: rgb(18 20 23 / 0.96);
    padding: max(16px, env(safe-area-inset-top)) 16px 24px;
    display: grid;
    gap: 18px;
    align-content: start;
    max-width: 640px;
    margin: 0 auto;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  h1 {
    margin: 0;
    font-size: 22px;
  }
  h2 {
    margin: 0 0 6px;
    font-size: 14px;
    font-family: var(--mono);
    color: var(--dim);
    font-weight: 400;
  }
  section {
    display: grid;
    gap: 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .buy.on {
    border-color: var(--cycles);
  }
  .danger {
    justify-self: start;
    border-color: var(--bad);
    color: var(--bad);
  }
  .const {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  .step {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .lvl {
    min-width: 44px;
    text-align: center;
  }
  .field {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
  }
  .field input[type='checkbox'] {
    width: 20px;
    height: 20px;
  }
  .ms {
    width: 80px;
    min-height: 36px;
    font-family: var(--mono);
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 4px 8px;
  }
  .links {
    display: flex;
    gap: 16px;
  }
  .links a {
    color: var(--kw);
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  .dim {
    color: var(--dim);
  }
  .small {
    font-size: 12px;
    margin: 4px 0 0;
  }
  .mono {
    font-family: var(--mono);
  }
  .err {
    position: absolute;
    z-index: 5;
    color: var(--bad);
    padding: 12px 12px 12px 60px;
  }
</style>
