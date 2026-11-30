<script lang="ts">
  // The universes: every slot God can fill, in one grid (D-034, Riley: "show
  // a grayed out box in the game selection area and what currency or
  // progress is needed to unlock it"). A written universe is a cartridge
  // that says what it makes and where that goes; press it to open its
  // screen. One still to write is a grey blank that says what it needs,
  // with its WRITE key once it is close; further ones say only the
  // complexity they wait for.
  import { cartridge } from '../px/art.ts';
  import Sprite from '../px/Sprite.svelte';
  import BootCard from '../BootCard.svelte';
  import type { Game } from '../game.svelte.ts';
  import { RUN_WORDS, tiles, type LockedTile } from './board.ts';
  import { tip } from './tip.ts';
  import { pendingBuild, type Lamp } from './view.ts';

  let {
    game,
    compact = false,
    onopen,
    onback = () => {},
  }: {
    game: Game;
    /** Phone and tablet: smaller cartridges, stacked over their words. */
    compact?: boolean;
    /** Open a universe's screen. */
    onopen: (id: string) => void;
    /** Go back into the open game (compiling the build on the faders on the way). */
    onback?: () => void;
  } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const all = tiles(s, pendingBuild(s, game.draft));
    const open = all.find((t) => t.kind === 'written' && t.run === 'open');
    return { all, any: all.some((t) => t.kind === 'written'), open: open ? { name: open.name, paused: s.paused } : null };
  });

  const LAMP: Record<Lamp, string> = { green: '#7dff9a', amber: '#ffc94a', red: '#ff5a4f', off: '#a89a84' };
  const size = $derived(compact ? { w: 42, h: 50, labelH: 28 } : { w: 50, h: 58, labelH: 34 });

  function write(t: LockedTile): void {
    const r = game.act({ type: 'write', universe: t.id });
    if (!r.ok && r.reason) game.flash(r.reason);
  }
</script>

{#if !view.any}
  <div class="bay well">
    <BootCard {game} {compact} />
  </div>
{:else}
  <section class="bay well" class:compact aria-labelledby="bay-h">
    <div class="titlebar">
      <h2 class="title" id="bay-h"><span class="head">UNIVERSES</span> <span class="hint">open one for its upgrades</span></h2>
      {#if view.open}
        <span class="back">
          <button class="key gold" type="button" data-testid="back-to-universe" onclick={onback} use:tip={`Go back into ${view.open.name}${view.open.paused ? ', where it is paused' : ''}`}>
            ▶ Back to {view.open.name}
          </button>
          <kbd class="cap" use:tip={'Escape also goes back'}>Esc</kbd>
        </span>
      {/if}
    </div>
    <div class="grid">
      {#each view.all as t (t.id)}
        {#if t.kind === 'written'}
          <button
            class="tile"
            class:open={t.run === 'open'}
            type="button"
            data-universe={t.id}
            aria-haspopup="dialog"
            aria-label={`${t.name}${t.ready ? ', something to buy' : ''}`}
            onclick={() => onopen(t.id)}
          >
            <span class="cart">
              <Sprite
                w={size.w}
                h={size.h}
                key={`${t.id}-${compact}-${t.run === 'open'}`}
                draw={(p) => cartridge(p, 0, 0, t.id, t.name, { w: size.w, h: size.h, labelH: size.labelH, name: false, inserted: t.run === 'open' })}
              />
              {#if t.cart.health !== 'ok'}<span class="sticker {t.cart.health}">{t.cart.health === 'crashed' ? 'CRASHED' : 'FRAGILE'}</span>{/if}
            </span>
            <span class="info">
              <span class="name">{t.name}</span>
              <span class="flow" use:tip={t.flowTip}>{t.flow}</span>
              <span class="run {t.run}">{RUN_WORDS[t.run]}</span>
              {#if t.lamp}
                <span class="verdict" style:color={LAMP[t.lamp.color]} use:tip={t.lamp.tip}><span class="lamp" style:background={LAMP[t.lamp.color]} aria-hidden="true"></span>{t.lamp.verdict}</span>
              {/if}
            </span>
            {#if t.ready}<span class="dot" aria-hidden="true"></span>{/if}
          </button>
        {:else}
          <article class="tile locked" class:near={t.near} class:ok={t.ok} data-universe={t.id} aria-label={`${t.name}, not written yet`}>
            <span class="cart" use:tip={t.tip}>
              <Sprite w={size.w} h={size.h} key={`blank-${compact}`} draw={(p) => cartridge(p, 0, 0, t.id, t.name, { w: size.w, h: size.h, labelH: size.labelH, name: false, blank: true })} />
            </span>
            <span class="info">
              <span class="name">{t.name}</span>
              <ul class="needs" aria-label={`${t.name} needs`}>
                {#each t.needs as n (n.text)}
                  <li class:met={n.met} use:tip={n.tip}><span class="box" aria-hidden="true"></span>{n.text}<span class="sr">{n.met ? ' (done)' : ''}</span></li>
                {/each}
              </ul>
              {#if t.writable}
                <button class="key" class:gold={t.ok} type="button" disabled={!t.ok} onclick={() => write(t)}>WRITE {t.file}</button>
              {/if}
            </span>
          </article>
        {/if}
      {/each}
    </div>
  </section>
{/if}

<style>
  .bay {
    padding: calc(var(--u) * 5px);
    min-width: 0;
    display: grid;
    gap: calc(var(--u) * 5px);
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: calc(var(--u) * 6px);
    margin: 0;
    padding: 0 calc(var(--u) * 2px);
    font: inherit;
    color: var(--cream);
  }
  .hint {
    color: #a89a84;
  }
  .titlebar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--u) * 4px);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
  }
  .cap {
    font: inherit;
    color: var(--ink);
    padding: calc(var(--u) * 2px) calc(var(--u) * 5px) calc(var(--u) * 3px);
    background: var(--paper);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset 0 calc(var(--px) * -2) 0 var(--paper-dk);
  }
  :global(.gc.phone) .cap {
    display: none;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(var(--u) * 160px), 1fr));
    gap: calc(var(--u) * 5px);
  }
  .compact .grid {
    grid-template-columns: repeat(auto-fill, minmax(calc(var(--u) * 108px), 1fr));
  }
  .tile {
    appearance: none;
    border: 0;
    margin: 0;
    font: inherit;
    text-align: left;
    color: var(--cream-hi);
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 4px);
    background: #342c24;
    box-shadow:
      0 0 0 var(--px) #1a1612,
      inset var(--px) var(--px) 0 #4a4136;
    min-width: 0;
  }
  button.tile {
    cursor: pointer;
  }
  button.tile:hover {
    background: #3e352b;
  }
  button.tile:hover .cart {
    transform: translateY(calc(var(--u) * -1px));
  }
  .tile.open {
    box-shadow:
      0 0 0 var(--px) var(--gold),
      inset var(--px) var(--px) 0 #4a4136;
  }
  .compact .tile {
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
  .cart {
    position: relative;
    flex: 0 0 auto;
    line-height: 0;
    transition: transform 80ms steps(2);
  }
  .info {
    display: grid;
    gap: calc(var(--u) * 2px);
    min-width: 0;
  }
  .compact .info {
    justify-items: center;
  }
  .name {
    color: var(--cream-hi);
  }
  .flow {
    color: var(--vfd-on);
  }
  .run {
    color: #a89a84;
  }
  .run.open {
    color: var(--gold);
  }
  .verdict {
    display: inline-flex;
    align-items: center;
    gap: calc(var(--u) * 3px);
  }
  .lamp {
    width: calc(var(--u) * 5px);
    height: calc(var(--u) * 5px);
    box-shadow: 0 0 0 var(--px) #1a1612;
  }
  .sticker {
    position: absolute;
    left: 50%;
    top: calc(var(--u) * 18px);
    transform: translateX(-50%) rotate(-6deg);
    padding: 0 calc(var(--u) * 2px);
    line-height: calc(var(--u) * 11px);
    color: #fffaf0;
    background: #b3261e;
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .sticker.fragile {
    color: var(--ink);
    background: #ffc94a;
  }
  .dot {
    position: absolute;
    top: calc(var(--u) * -2px);
    right: calc(var(--u) * -2px);
    width: calc(var(--u) * 6px);
    height: calc(var(--u) * 6px);
    background: #e0463c;
    box-shadow: 0 0 0 var(--px) var(--ink);
  }

  /* Not written yet: grey, recessed, saying what it needs. */
  .locked {
    background: #2a241e;
    color: #b3a691;
    box-shadow:
      0 0 0 var(--px) #1a1612,
      inset 0 0 0 var(--px) #3a3229;
  }
  .locked .name {
    color: #d6cab4;
  }
  .locked:not(.near) .cart {
    opacity: 0.55;
  }
  .locked.ok {
    box-shadow:
      0 0 0 var(--px) var(--gold),
      inset 0 0 0 var(--px) #3a3229;
  }
  .needs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 1px);
  }
  .needs li {
    display: flex;
    align-items: baseline;
    gap: calc(var(--u) * 3px);
    cursor: help;
  }
  .compact .needs li {
    justify-content: center;
  }
  .needs li.met {
    color: #7dff9a;
  }
  .box {
    flex: 0 0 auto;
    width: calc(var(--u) * 4px);
    height: calc(var(--u) * 4px);
    box-shadow: inset 0 0 0 var(--px) currentColor;
  }
  .met .box {
    background: currentColor;
  }
  .locked .key {
    justify-self: start;
    margin-top: calc(var(--u) * 2px);
  }
  .compact .locked .key {
    justify-self: center;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
