<script lang="ts">
  // The machine (Riley: "The idle game should have its own susbsytems and
  // screen beyond just a game selector"): the computer's own insides, in the
  // console beside the universes, and base reality's first screen (D-039).
  // A big CLOCK key ticks cycles by hand; the CPU, the compiler and memory
  // are bought here; and the generator tiers stack up in a rack, each made by
  // the one above it: cores fork processes, processes spawn threads, threads
  // add FLOPS (D-042). Until a universe exists, a line at the top says how
  // close the FLOPS are to writing the first one.
  import { icon } from '../px/art.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import CardView from './CardView.svelte';
  import { machineView } from './machine-view.ts';
  import { tip } from './tip.ts';

  let { game }: { game: Game } = $props();

  const view = $derived.by(() => {
    void game.frame;
    return machineView(game.state);
  });

  /** Presses since this screen opened, so each one gets its own "+N". */
  let pressed = $state(0);

  function clock(): void {
    const r = game.act({ type: 'clock' });
    if (r.ok) pressed += 1;
  }

  function buy(id: string): void {
    const r = game.act({ type: 'buyTier', id });
    if (!r.ok && r.reason) game.flash(r.reason);
  }

  function write(id: string): void {
    const r = game.act({ type: 'write', universe: id });
    if (!r.ok && r.reason) game.flash(r.reason);
  }

  const LAMPS = 10;
</script>

<section class="machine well" aria-labelledby="machine-h" data-testid="machine">
  <div class="titlebar">
    <h2 class="title" id="machine-h"><span class="head">THE MACHINE</span> <span class="hint">FLOPS mine cycles; cycles buy more FLOPS</span></h2>
  </div>

  {#if view.first}
    <div class="first" data-testid="first-goal">
      <p class="goal"><span class="head">NEXT</span> {view.first.file} needs {view.first.need} FLOPS to run</p>
      <div class="meter">
        <span class="bar" role="progressbar" aria-label={`FLOPS toward ${view.first.file}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(view.first.at * 100)}>
          <i style:width={`${view.first.at * 100}%`}></i>
        </span>
        <span class="num">{view.first.have}/{view.first.need}</span>
      </div>
      <button class="key" class:gold={view.first.ok} type="button" data-testid="write-first" disabled={!view.first.ok} onclick={() => write(view.first!.id)} use:tip={`Write ${view.first.name}. Nothing is spent: it holds ${view.first.need} FLOPS while it runs.`}>
        Write {view.first.file}
      </button>
    </div>
  {/if}

  <div class="top">
    <div class="clockwell">
      <button class="key gold clock" type="button" data-testid="clock" aria-label={`CLOCK: tick ${view.clock.cycles} cycles by hand`} onclick={clock} use:tip={'Each press ticks a second of the CPU by hand, and never less than one cycle.'}>
        <span class="word">CLOCK</span>
        <span class="gain">+{view.clock.cycles}</span>
      </button>
      {#if pressed > 0}
        {#key pressed}<span class="pop" aria-hidden="true">+{view.clock.cycles}</span>{/key}
      {/if}
    </div>
    <dl class="readout" aria-label="The machine’s readout">
      {#each view.readout as r (r.label)}
        <div class="cell" use:tip={r.tip}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      {/each}
      <div class="cell">
        <dt>PRESSES</dt>
        <dd data-testid="presses">{view.clock.presses}</dd>
      </div>
    </dl>
  </div>

  {#if view.hardware.length > 0}
    <div class="cards" aria-label="Hardware" role="group">
      {#each view.hardware as card (card.key)}<CardView {game} {card} />{/each}
    </div>
  {/if}

  <ol class="rack" aria-label="Generators, each made by the one above it">
    {#each [...view.tiers].reverse() as t (t.id)}
      <li class="tier" class:locked={t.locked !== null} data-tier={t.id}>
        <span class="chip" aria-hidden="true"><Sprite w={16} h={16} key={`chip-${t.locked ? 'off' : t.color}`} draw={(p) => icon(p, 0, 0, t.locked ? 'lock' : 'chip', t.locked ? '#a89a84' : t.color)} /></span>
        <div class="info">
          <div class="line">
            <span class="name">{t.name}</span>
            {#if !t.locked}<span class="running" style:color={t.color}>{t.running}</span>{/if}
          </div>
          <span class="about">{t.about}</span>
          {#if t.locked}
            <div class="meter">
              <span class="bar" role="progressbar" aria-label={`${t.name}: God’s complexity ${t.locked.progress}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(t.locked.at * 100)}>
                <i style:width={`${t.locked.at * 100}%`}></i>
              </span>
              <span class="num">{t.locked.text}</span>
            </div>
          {:else}
            <span class="lamps" aria-hidden="true">
              {#each { length: LAMPS } as _, i (i)}<i class:on={i < Math.ceil(Math.min(LAMPS, t.count))} style:--lamp={t.color}></i>{/each}
            </span>
            <span class="makes">{t.makes}{#if t.madeBy}<span class="by"> · {t.madeBy}</span>{/if}</span>
          {/if}
        </div>
        {#if !t.locked}
          <div class="order">
            {#if t.buy.enabled}<span class="badge">READY</span>{/if}
            <button class="key" class:gold={t.buy.enabled} type="button" data-testid={`buy-${t.id}`} disabled={!t.buy.enabled} onclick={() => buy(t.id)} use:tip={`${t.buy.cost} cycles for one more`}>
              {t.buy.label} {t.buy.cost}
            </button>
          </div>
        {/if}
      </li>
    {/each}
  </ol>
</section>

<style>
  .first {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: calc(var(--u) * 3px) calc(var(--u) * 6px);
    padding: calc(var(--u) * 4px) calc(var(--u) * 5px);
    color: var(--vfd-on);
    background: var(--vfd-bg);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .first .goal {
    grid-column: 1 / -1;
  }
  .first .head {
    color: var(--gold);
  }
  .first .meter {
    min-width: 0;
    color: var(--vfd-on);
  }
  .first .meter .bar {
    flex: 1 1 auto;
  }
  .first .meter .bar i {
    background: var(--vfd-on);
  }
  .machine {
    padding: calc(var(--u) * 5px);
    min-width: 0;
    display: grid;
    gap: calc(var(--u) * 6px);
    align-content: start;
  }
  .titlebar {
    display: flex;
    align-items: flex-start;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 4px);
    background: #342c24;
    box-shadow:
      0 0 0 var(--px) #1a1612,
      inset var(--px) var(--px) 0 #4a4136;
  }
  .title {
    display: flex;
    flex-wrap: wrap;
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

  .top {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: calc(var(--u) * 8px);
    align-items: stretch;
  }
  .clockwell {
    position: relative;
    display: grid;
    padding: calc(var(--u) * 4px);
    background: #1a1612;
    box-shadow: inset 0 0 0 var(--px) #4a4136;
  }
  .clock {
    display: grid;
    place-items: center;
    gap: calc(var(--u) * 2px);
    min-width: calc(var(--u) * 64px);
    min-height: calc(var(--u) * 40px);
    padding: calc(var(--u) * 4px) calc(var(--u) * 8px) calc(var(--u) * 6px);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset 0 calc(var(--px) * -4) 0 #b8862e,
      0 calc(var(--px) * 2) 0 var(--px) var(--ink);
  }
  .clock:active {
    transform: translateY(calc(var(--px) * 2));
  }
  .clock .word {
    font-size: 1.4em;
    letter-spacing: calc(var(--px) * 1);
  }
  .clock .gain {
    color: #5e4a1a;
  }
  .pop {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translateX(-50%);
    color: var(--vfd-on);
    text-shadow: var(--px) var(--px) 0 #1a1612;
    pointer-events: none;
    animation: rise 600ms steps(6) forwards;
  }
  @keyframes rise {
    from {
      opacity: 1;
      transform: translate(-50%, 0);
    }
    to {
      opacity: 0;
      transform: translate(-50%, calc(var(--u) * -14px));
    }
  }

  .readout {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(var(--u) * 52px), 1fr));
    gap: calc(var(--u) * 3px);
    margin: 0;
    padding: calc(var(--u) * 4px);
    background: #10140f;
    box-shadow:
      0 0 0 var(--px) #1a1612,
      inset var(--px) var(--px) 0 #000;
  }
  .cell {
    display: grid;
    align-content: start;
    gap: calc(var(--u) * 1px);
  }
  .cell dt {
    color: #4f7a55;
  }
  .cell dd {
    margin: 0;
    color: var(--vfd-on);
    text-shadow: 0 0 calc(var(--px) * 2) rgba(125, 255, 154, 0.45);
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(var(--u) * 150px), 1fr));
    gap: calc(var(--u) * 6px);
  }

  .rack {
    list-style: none;
    margin: 0;
    padding: calc(var(--u) * 3px);
    display: grid;
    gap: calc(var(--u) * 3px);
    background: #241e19;
    box-shadow:
      0 0 0 var(--px) #1a1612,
      inset var(--px) var(--px) 0 #120f0c;
  }
  .tier {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 4px) calc(var(--u) * 5px);
    background: #342c24;
    box-shadow:
      0 0 0 var(--px) #1a1612,
      inset var(--px) var(--px) 0 #4a4136;
  }
  .tier.locked {
    background: #2b251f;
  }
  .chip {
    line-height: 0;
  }
  .info {
    display: grid;
    gap: calc(var(--u) * 2px);
    min-width: 0;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: calc(var(--u) * 6px);
  }
  .name {
    color: var(--cream-hi);
  }
  .locked .name {
    color: #a89a84;
  }
  .about {
    color: #a89a84;
  }
  .makes {
    color: var(--vfd-on);
  }
  .by {
    color: #a89a84;
  }
  .lamps {
    display: flex;
    gap: calc(var(--u) * 2px);
  }
  .lamps i {
    width: calc(var(--u) * 4px);
    height: calc(var(--u) * 4px);
    background: #1a1612;
    box-shadow: inset 0 0 0 var(--px) #4a4136;
  }
  .lamps i.on {
    background: var(--lamp);
    box-shadow: 0 0 calc(var(--px) * 2) var(--lamp);
  }
  .meter {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
    color: #a89a84;
  }
  .meter .bar {
    flex: 0 1 calc(var(--u) * 80px);
    height: calc(var(--u) * 4px);
    background: #1a1612;
    box-shadow: inset 0 0 0 var(--px) #4a4136;
  }
  .meter .bar i {
    display: block;
    height: 100%;
    background: #a89a84;
  }
  .order {
    display: grid;
    justify-items: end;
    gap: calc(var(--u) * 2px);
  }

  :global(.gc.phone) .top {
    grid-template-columns: 1fr;
  }
  :global(.gc.phone) .tier {
    grid-template-columns: auto minmax(0, 1fr);
  }
  :global(.gc.phone) .order {
    grid-column: 1 / -1;
    justify-items: stretch;
    grid-template-columns: auto 1fr;
    align-items: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .pop {
      animation: none;
      opacity: 0;
    }
  }
</style>
