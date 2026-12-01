<script lang="ts">
  // The boot prompt (D-039, Riley 30 Nov): once a universe exists, launching
  // God's Computer asks what to run, any written universe or base reality, so
  // a player who only wants one game goes straight to it. Each universe says
  // the FLOPS it holds while it runs; one there isn't room for waits (D-042).
  import { onMount } from 'svelte';
  import { format } from '../core/bignum.ts';
  import { bootCheck } from '../core/engine.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import { cartridge, scenery } from './px/art.ts';
  import Sprite from './px/Sprite.svelte';
  import './computer/px.css';
  import type { Game } from './game.svelte.ts';

  let { game, width, onboot }: { game: Game; width: number; onboot: (universe: string | null) => void } = $props();

  const written = $derived.by(() => {
    void game.frame;
    return UNIVERSES.filter((u) => game.state.universes[u.id]?.unlocked).map((u) => ({
      id: u.id,
      name: u.name,
      tagline: u.tagline,
      background: !!game.state.universes[u.id]?.background,
      boot: bootCheck(game.state, u.id),
    }));
  });
  const canBoot = (id: string | null) => id === null || written.find((w) => w.id === id)?.boot.ok === true;
  function choose(id: string | null) {
    if (canBoot(id)) onboot(id);
  }
  /** Every choice in order: the universes, then base reality (null). */
  const choices = $derived([...written.map((w) => w.id as string | null), null]);
  // The universe that was open last time comes up first; otherwise the newest.
  // svelte-ignore state_referenced_locally
  let picked = $state<string | null>(game.state.focus ?? written.at(-1)?.id ?? null);

  const u = $derived.by(() => {
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const raw = width >= 1400 ? 2 : width >= 720 ? 1.5 : Math.min(2, Math.max(1.2, width / 290));
    return Math.max(1, Math.floor(raw * dpr) / dpr);
  });
  let cw = $state(0);
  let ch = $state(0);
  const sky = $derived({ w: Math.max(1, Math.ceil(cw / u)), h: Math.max(1, Math.ceil(ch / u)) });

  const buttons: Record<string, HTMLButtonElement | undefined> = $state({});
  const keyOf = (id: string | null) => id ?? 'base';

  function move(by: number) {
    const i = Math.max(0, choices.indexOf(picked));
    picked = choices[(i + by + choices.length) % choices.length] ?? null;
    buttons[keyOf(picked)]?.focus();
  }

  function onkey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || game.offline) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') move(-1);
    else if (e.key === '0' || e.key.toLowerCase() === 'b') choose(null);
    else if (/^[1-9]$/.test(e.key) && written[Number(e.key) - 1]) choose(written[Number(e.key) - 1]!.id);
    else return;
    e.preventDefault();
  }

  onMount(() => {
    buttons[keyOf(picked)]?.focus();
  });
</script>

<svelte:window onkeydown={onkey} />

<div class="bootmenu gc" class:phone={width < 720} style:--u={u} bind:clientWidth={cw} bind:clientHeight={ch}>
  <div class="sky" aria-hidden="true">
    {#if cw > 0}<Sprite w={sky.w} h={sky.h} key={`${sky.w}x${sky.h}`} draw={(p) => scenery(p, null)} />{/if}
  </div>
  <div class="well screen" role="dialog" aria-modal="true" aria-labelledby="boot-h" data-testid="boot-menu">
    <p class="bios">GOD'S COMPUTER · BOOT</p>
    <h1 id="boot-h" class="head">What should run?</h1>
    <ol class="choices">
      {#each written as w, i (w.id)}
        <li>
          <button
            bind:this={buttons[w.id]}
            class="key choice"
            class:picked={picked === w.id}
            type="button"
            class:short={!w.boot.ok}
            data-testid="boot-{w.id}"
            aria-disabled={!w.boot.ok}
            onfocus={() => (picked = w.id)}
            onclick={() => choose(w.id)}
          >
            <span class="art" aria-hidden="true">
              <Sprite w={30} h={34} key={`boot-${w.id}`} draw={(p) => cartridge(p, 0, 0, w.id, w.name, { w: 30, h: 34, labelH: 18, name: false })} />
            </span>
            <span class="words">
              <span class="head">{w.name}</span>
              <span class="dim">{w.tagline}</span>
              {#if w.boot.ok}
                <span class="dim">Holds {format(w.boot.need)} FLOPS</span>
              {:else}
                <span class="dim">Waits for room: needs {format(w.boot.need)} FLOPS, {format(Math.max(0, w.boot.free))} free</span>
              {/if}
            </span>
            <span class="side">
              <span class="dim" aria-hidden="true">{i + 1}</span>
              {#if w.background}<span class="badge on">RUNNING</span>{/if}
            </span>
          </button>
        </li>
      {/each}
      <li>
        <button
          bind:this={buttons.base}
          class="key choice base"
          class:picked={picked === null}
          type="button"
          data-testid="boot-base"
          onfocus={() => (picked = null)}
          onclick={() => choose(null)}
        >
          <span class="art chip" aria-hidden="true"></span>
          <span class="words">
            <span class="head">Base reality</span>
            <span class="dim">God's computer: the machine, its upgrades and the rules every universe runs on.</span>
          </span>
          <span class="side"><span class="dim" aria-hidden="true">0</span></span>
        </button>
      </li>
    </ol>
    <p class="hint">Arrow keys and Enter, or the number beside each.</p>
  </div>
</div>

<style>
  .bootmenu {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: calc(var(--u) * 8px);
    overflow: auto;
    z-index: 30;
  }
  .sky {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .screen {
    position: relative;
    width: min(100%, calc(var(--u) * 320px));
    padding: calc(var(--u) * 10px);
    display: grid;
    gap: calc(var(--u) * 7px);
    color: var(--cream-hi);
  }
  .bios {
    color: var(--vfd-on);
  }
  h1 {
    color: var(--gold);
  }
  .choices {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 6px);
  }
  .gc .choice {
    width: 100%;
    display: grid;
    grid-template-columns: calc(var(--u) * 30px) minmax(0, 1fr) auto;
    gap: calc(var(--u) * 6px);
    align-items: center;
    text-align: left;
    white-space: normal;
    padding: calc(var(--u) * 3px) calc(var(--u) * 6px) calc(var(--u) * 5px) calc(var(--u) * 4px);
  }
  .gc .choice.picked {
    background: var(--gold);
  }
  .gc .choice.short {
    cursor: not-allowed;
  }
  .art {
    display: block;
    width: calc(var(--u) * 30px);
    height: calc(var(--u) * 34px);
  }
  .art.chip {
    width: calc(var(--u) * 24px);
    height: calc(var(--u) * 24px);
    margin: calc(var(--u) * 5px) calc(var(--u) * 3px);
    background: var(--pit);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset 0 0 0 calc(var(--u) * 3px) var(--pit-hi),
      inset 0 0 0 calc(var(--u) * 6px) var(--pit),
      inset 0 0 0 calc(var(--u) * 7px) var(--vfd-on);
  }
  .words {
    display: grid;
    gap: calc(var(--u) * 2px);
    min-width: 0;
  }
  .side {
    display: grid;
    justify-items: end;
    gap: calc(var(--u) * 2px);
  }
  .hint {
    color: var(--cream-md);
  }
  .phone .hint {
    display: none;
  }
</style>
