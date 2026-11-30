<script lang="ts">
  // The cartridge bay: every written universe as a cartridge. Press one to
  // jump into it (the build on the faders is compiled on the way in). Under
  // each, a lamp with what the build on the faders does to that game, read
  // from what the game declares (D-025), and its config.h key.
  import { cartridge } from '../px/art.ts';
  import { gameColor } from '../px/kit.ts';
  import Sprite from '../px/Sprite.svelte';
  import BootCard from '../BootCard.svelte';
  import type { Game } from '../game.svelte.ts';
  import { patchBayOpen } from '../../core/engine.ts';
  import { bayNote, cartridges, pendingBuild, type Lamp } from './view.ts';

  let {
    game,
    compact = false,
    onplay,
    oninspect,
    onpatch,
  }: {
    game: Game;
    /** Phone and tablet: smaller cartridges, notes listed under the row. */
    compact?: boolean;
    onplay: (id: string) => void;
    oninspect: (id: string) => void;
    /** Open the patch bay, at this universe's cable. */
    onpatch: (id: string | null) => void;
  } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const build = pendingBuild(s, game.draft);
    return { carts: cartridges(s, build), note: bayNote(s), patch: patchBayOpen(s) };
  });

  const LAMP: Record<Lamp, string> = { green: '#7dff9a', amber: '#ffc94a', red: '#ff5a4f', off: '#a89a84' };
  const size = $derived(compact ? { w: 60, h: 70, labelH: 38, name: false } : { w: 86, h: 96, labelH: 52, name: true });
</script>

{#if view.carts.length === 0}
  <div class="bay well">
    <BootCard {game} {compact} />
  </div>
{:else}
  <div class="bay well">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="row scroll" tabindex="0" role="region" aria-label="Cartridges">
      {#each view.carts as c (c.id)}
        <article class="slot" class:open={c.open} data-universe={c.id} aria-label={c.name}>
          <button class="cart" type="button" onclick={() => onplay(c.id)} aria-label={`${c.open ? 'Play' : 'Open'} ${c.name}`} title={c.open ? `Back into ${c.name}` : `Open ${c.name}`}>
            <Sprite
              w={size.w}
              h={size.h}
              key={`${c.id}-${compact}-${c.open}`}
              draw={(p) => cartridge(p, 0, 0, c.id, c.name, { w: size.w, h: size.h, labelH: size.labelH, name: size.name, inserted: c.open })}
            />
            {#if c.health !== 'ok'}<span class="sticker {c.health}">{c.health === 'crashed' ? 'CRASHED' : 'FRAGILE'}</span>{/if}
          </button>
          <p class="verdict" style:color={LAMP[c.lamp]}><span class="lamp" style:background={LAMP[c.lamp]} aria-hidden="true"></span>{c.verdict}</p>
          {#if !compact}<p class="note">{c.health !== 'ok' && c.detail ? c.detail : c.note}</p>{/if}
          <div class="keys">
            <button class="key" type="button" onclick={() => oninspect(c.id)} aria-haspopup="dialog" aria-label={`Config for ${c.name}${c.ready ? ', something to buy' : ''}`}>
              Config{#if c.ready}<span class="dot" aria-hidden="true"></span>{/if}
            </button>
            {#if view.patch}
              <button class="key jack" type="button" onclick={() => onpatch(c.id)} aria-haspopup="dialog" aria-label={`${c.name}'s cable: ${c.jackLabel}`} title={`stdout → ${c.jackLabel}`}>
                <span class="plug" style:background={gameColor(c.id)} aria-hidden="true"></span>{c.jack}
              </button>
            {/if}
            {#if c.open}
              <button class="key" type="button" onclick={() => game.act({ type: 'focus', universe: null })} title="Stops it, unless it runs in the background">Close</button>
            {/if}
          </div>
        </article>
      {/each}
    </div>
    {#if compact}
      <ul class="notes">
        {#each view.carts as c (c.id)}
          <li><span style:color={gameColor(c.id)}>{c.name}</span> {c.health !== 'ok' && c.detail ? c.detail : c.note}</li>
        {/each}
      </ul>
    {/if}
  </div>
  <div class="below">
    <p>{view.note}</p>
    {#if view.patch}<button class="key" type="button" onclick={() => onpatch(null)} aria-haspopup="dialog">Patch bay</button>{/if}
  </div>
{/if}

<style>
  .bay {
    padding: calc(var(--u) * 5px);
    min-width: 0;
  }
  .row {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    padding-bottom: calc(var(--u) * 2px);
  }
  .slot {
    flex: 0 0 auto;
    width: calc(var(--u) * 112px);
    display: grid;
    justify-items: center;
    align-content: start;
    gap: calc(var(--u) * 3px);
    padding: calc(var(--u) * 4px) calc(var(--u) * 4px) calc(var(--u) * 5px);
    scroll-snap-align: start;
    box-shadow: inset calc(var(--px) * -1) 0 0 #4a4136;
  }
  .slot:last-child {
    box-shadow: none;
  }
  .cart {
    appearance: none;
    border: 0;
    padding: 0;
    background: none;
    position: relative;
    cursor: pointer;
    transition: transform 80ms steps(2);
  }
  .cart:hover {
    transform: translateY(calc(var(--u) * -2px));
  }
  .slot.open .cart {
    box-shadow: 0 calc(var(--u) * 3px) 0 0 var(--gold);
  }
  .sticker {
    position: absolute;
    left: 50%;
    top: calc(var(--u) * 26px);
    transform: translateX(-50%) rotate(-6deg);
    padding: 0 calc(var(--u) * 3px);
    color: #fffaf0;
    background: #b3261e;
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .sticker.fragile {
    color: var(--ink);
    background: #ffc94a;
  }
  .verdict {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 3px);
    padding-left: calc(var(--u) * 2px);
  }
  .lamp {
    width: calc(var(--u) * 6px);
    height: calc(var(--u) * 6px);
    box-shadow: 0 0 0 var(--px) #1a1612;
  }
  .note {
    justify-self: start;
    color: var(--cream-hi);
    padding: 0 calc(var(--u) * 2px);
    min-height: calc(var(--u) * 22px);
  }
  .keys {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: calc(var(--u) * 4px);
    margin-top: calc(var(--u) * 2px);
  }
  .jack {
    display: inline-flex;
    align-items: center;
    gap: calc(var(--u) * 3px);
  }
  .plug {
    width: calc(var(--u) * 5px);
    height: calc(var(--u) * 5px);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .dot {
    position: absolute;
    top: calc(var(--u) * -3px);
    right: calc(var(--u) * -3px);
    width: calc(var(--u) * 5px);
    height: calc(var(--u) * 5px);
    background: #e0463c;
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .notes {
    list-style: none;
    margin: calc(var(--u) * 4px) 0 0;
    padding: calc(var(--u) * 4px) calc(var(--u) * 3px) 0;
    border-top: var(--px) solid #4a4136;
    color: var(--cream-hi);
    display: grid;
    gap: calc(var(--u) * 2px);
  }
  .below {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--u) * 6px);
    padding: 0 calc(var(--u) * 2px);
    color: var(--ink2);
  }
  :global(.gc.stacked) .slot {
    width: calc(var(--u) * 76px);
  }
</style>
