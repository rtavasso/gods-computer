<script lang="ts">
  // The top of the console: the maker's plate, the display that shows the
  // latest line of the log (press it for the whole printout), the complexity
  // and cycles wheels, and the menu key.
  import { format } from '../../core/bignum.ts';
  import { godComplexity } from '../../core/engine.ts';
  import { UNIVERSES } from '../../core/registry.ts';
  import { haloLogo } from '../px/art.ts';
  import Sprite from '../px/Sprite.svelte';
  import Odo from './Odo.svelte';
  import type { Game } from '../game.svelte.ts';
  import { digits, rate } from './view.ts';

  let { game, onmenu, onlog, onsheet }: { game: Game; onmenu: () => void; onlog: () => void; onsheet: () => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const god = godComplexity(s);
    const next = UNIVERSES.find((u) => !s.universes[u.id]?.unlocked && u.unlock.complexity > god);
    const last = s.log[s.log.length - 1];
    return {
      complexity: digits(Math.floor(god)),
      goal: next ? `next at ${format(next.unlock.complexity)}` : 'God wants more',
      cycles: digits(s.computer.compute),
      cyclesText: format(s.computer.compute),
      rate: rate(s),
      line: last?.text ?? 'Nothing written yet.',
    };
  });
</script>

<div class="strip">
  <div class="plate well">
    <Sprite w={20} h={24} key="logo" draw={(p) => haloLogo(p, 0, 0)} />
    <p class="head name">GOD'S<br />COMPUTER</p>
  </div>
  <button class="vfd" type="button" onclick={onlog} aria-haspopup="dialog" aria-label={`Log: ${view.line}`} title="Open the whole log">
    <span class="line">{view.line}</span><span class="cursor" aria-hidden="true"></span>
  </button>
  <div class="readouts">
    <button class="readout sheet" type="button" onclick={onsheet} aria-haspopup="dialog" title="Open the complexity sheet">
      <Odo value={view.complexity} />
      <span class="what"><span>COMPLEXITY <span class="sr">{view.complexity}</span></span><span class="dim">{view.goal}</span></span>
    </button>
    <div class="readout" data-testid="cycles">
      <Odo value={view.cycles} />
      <span class="what"><span>CYCLES <span class="sr">{view.cyclesText}</span></span><span class="dim">+{view.rate}/s</span></span>
    </div>
  </div>
  <button class="key menu" type="button" onclick={onmenu}>Menu</button>
</div>

<style>
  .strip {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: calc(var(--u) * 6px);
  }
  .plate {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 5px) calc(var(--u) * 10px) calc(var(--u) * 5px) calc(var(--u) * 6px);
    background: #2a1f14;
  }
  .name {
    color: var(--gold);
  }
  .vfd {
    appearance: none;
    border: 0;
    font: inherit;
    text-align: left;
    align-self: stretch;
    min-height: calc(var(--u) * 34px);
    padding: calc(var(--u) * 5px) calc(var(--u) * 7px);
    color: var(--vfd-on);
    background: var(--vfd-bg);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset 0 0 0 var(--px) #2f6b62;
    cursor: pointer;
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .cursor {
    display: inline-block;
    width: calc(var(--u) * 4px);
    height: calc(var(--u) * 7px);
    margin-left: calc(var(--u) * 2px);
    background: var(--vfd-on);
    vertical-align: calc(var(--u) * -0.5px);
    animation: blink 1s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
  }
  .readouts {
    display: grid;
    gap: calc(var(--u) * 3px);
  }
  .readout {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
  }
  .what {
    display: grid;
  }
  .sheet {
    appearance: none;
    border: 0;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    background: none;
    cursor: pointer;
  }
  /* A tap target on a phone, like every key. */
  :global(.gc.phone) .sheet {
    min-height: 44px;
  }
  .sheet:hover .what > span:first-child {
    text-decoration: underline;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .menu {
    align-self: start;
  }

  /* Phones and tablets: plate, wheels and menu on top, the display under them. */
  :global(.gc.stacked) .strip {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'plate readouts menu' 'vfd vfd vfd';
  }
  :global(.gc.stacked) .plate {
    grid-area: plate;
  }
  :global(.gc.stacked) .readouts {
    grid-area: readouts;
    justify-self: end;
  }
  :global(.gc.stacked) .menu {
    grid-area: menu;
  }
  :global(.gc.stacked) .vfd {
    grid-area: vfd;
    min-height: 0;
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
  /* Phones: too narrow for the plate, wheels and menu in one row. */
  :global(.gc.phone) .strip {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'plate menu' 'readouts readouts' 'vfd vfd';
  }
  :global(.gc.phone) .plate {
    justify-self: start;
  }
  :global(.gc.phone) .readouts {
    grid-auto-flow: column;
    justify-content: space-between;
    justify-self: stretch;
  }
  :global(.gc.phone) .vfd {
    min-height: 44px;
    align-content: center;
  }
  :global(.gc.phone) .readouts .dim {
    display: none;
  }
</style>
