<script lang="ts">
  // One universe, opened from its cartridge (D-034, Riley: "clicking the
  // game, that opens a screen with the upgrades or the ability to click
  // play, so its all unified"). Play it, or let it run in the background
  // (D-037); what it makes and where that goes; its milestones; its
  // upgrades, constants included, in one list; and what it is connected to.
  // Each part shows only once it means something.
  import { gameColor } from '../px/kit.ts';
  import Toggle from '../controls/Toggle.svelte';
  import type { Game } from '../game.svelte.ts';
  import CardView from './CardView.svelte';
  import Dialog from './Dialog.svelte';
  import { gameScreen } from './board.ts';
  import { tip } from './tip.ts';
  import { pendingBuild } from './view.ts';

  let {
    game,
    id,
    onclose,
    onplay,
    onpatch,
  }: { game: Game; id: string; onclose: () => void; onplay: (id: string) => void; onpatch: (id: string) => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    return gameScreen(game.state, id, pendingBuild(game.state, game.draft), gameColor(id));
  });

  const LAMP: Record<string, string> = { green: '#3f8f52', amber: '#a8741a', red: '#b3261e', off: '#8c7656' };

  function background(on: boolean): void {
    const r = game.act({ type: 'setBackground', universe: id, on });
    if (!r.ok && r.reason) game.flash(r.reason);
  }

  function route(to: 'compiler' | 'bin'): void {
    if (view?.route?.now === to) return;
    const r = game.act({ type: 'route', universe: id, to });
    if (!r.ok && r.reason) game.flash(r.reason);
  }
</script>

{#if view}
  <Dialog title={view.name.toUpperCase()} {onclose} wide>
    <div class="top" style:--col={gameColor(id)}>
      <p class="file"><span class="chip" aria-hidden="true"></span>{view.file} v{view.version} · {view.status}</p>
      {#if view.detail && view.health !== 'ok'}<p class:bad={view.health === 'crashed'} class:warn={view.health === 'fragile'}>{view.detail}</p>{/if}
      <div class="acts">
        <button class="key gold" type="button" onclick={() => onplay(id)}>{view.run === 'open' ? 'Back to' : 'Play'} {view.name}</button>
        {#if view.run === 'open'}
          <button class="key" type="button" onclick={() => game.act({ type: 'focus', universe: null })} use:tip={'Stops it, unless it runs in the background'}>Close program</button>
        {/if}
      </div>
      {#if view.background?.installed}
        {@const bg = view.background}
        <div class="bg" data-testid="background">
          <Toggle label="Run in the background" on={bg.on} disabled={!bg.fits} onchange={background} />
          <span class="mem" use:tip={'Memory: how many games can run in the background at once. RAM, a part, adds more.'}>
            <span class="bar" role="progressbar" aria-label={`Memory ${bg.used} of ${bg.total}`} aria-valuemin="0" aria-valuemax={bg.total} aria-valuenow={bg.used}>
              {#each Array.from({ length: bg.total }, (_, i) => i) as i (i)}<i class:used={i < bg.used}></i>{/each}
            </span>
            <span class="num">memory {bg.used}/{bg.total}</span>
          </span>
          <span class="dim">{bg.on ? 'It keeps running when it isn’t open, and while you’re away.' : bg.fits ? `Takes ${bg.size} memory.` : `Needs ${bg.size} memory: switch another game off first.`}</span>
        </div>
      {:else if view.background}
        <p class="dim">{view.background.line}</p>
      {/if}
    </div>

    <section class="part" aria-labelledby="gs-makes">
      <h3 class="head" id="gs-makes">OUTPUT</h3>
      <p use:tip={view.makes.tip} class="has-tip">{view.makes.line}</p>
      {#if view.route}
        <div class="jacks" role="group" aria-label={`Where ${view.name}'s output goes`}>
          <button class="key" class:on={view.route.now === 'compiler'} type="button" aria-pressed={view.route.now === 'compiler'} onclick={() => route('compiler')} use:tip={'Compile its output into cycles.'}>Cycles</button>
          <button class="key" class:on={view.route.now === 'bin'} type="button" aria-pressed={view.route.now === 'bin'} onclick={() => route('bin')} use:tip={'Keep its output in its bin, as material for parts and universes.'}>Bin</button>
          {#if view.route.pipes}
            <button class="key" class:on={view.route.now === 'pipe'} type="button" aria-pressed={view.route.now === 'pipe'} aria-haspopup="dialog" onclick={() => onpatch(id)} use:tip={'Send its output into another universe, to tune one of its constants. Opens the patch bay.'}>Pipe…</button>
          {/if}
          <span class="dim">{view.route.stock}</span>
        </div>
      {/if}
      <div class="rungs has-tip" use:tip={view.rungs.tip}>
        <span class="ladder" role="progressbar" aria-label={`Milestones: ${view.rungs.line}`} aria-valuemin="0" aria-valuemax={view.rungs.of} aria-valuenow={view.rungs.reached}>
          {#each Array.from({ length: view.rungs.of }, (_, i) => i) as i (i)}
            <i class:got={i < view.rungs.reached}>{#if i === view.rungs.reached}<b style:width={`${view.rungs.at * 100}%`}></b>{/if}</i>
          {/each}
        </span>
        <span>{view.rungs.line}</span>
      </div>
      <p class="dim has-tip" use:tip={view.grows.tip}>{view.grows.line}</p>
    </section>

    <section class="part" aria-labelledby="gs-up">
      <h3 class="head" id="gs-up">UPGRADES</h3>
      <div class="cards">
        {#each view.cards as card (card.key)}<CardView {game} {card} />{/each}
      </div>
    </section>

    {#if view.links.length}
      <section class="part" aria-labelledby="gs-links">
        <h3 class="head" id="gs-links">CONNECTIONS</h3>
        <ul class="links">
          {#each view.links as l (l.text)}
            <li use:tip={l.tip} class="has-tip">
              {#if l.lamp}<span class="lamp" style:background={LAMP[l.lamp]} aria-hidden="true"></span>{/if}{l.text}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </Dialog>
{/if}

<style>
  .top {
    display: grid;
    gap: calc(var(--u) * 4px);
  }
  .file {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
    color: var(--ink2);
  }
  .chip {
    width: calc(var(--u) * 6px);
    height: calc(var(--u) * 6px);
    background: var(--col);
    box-shadow: 0 0 0 var(--px) var(--ink);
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
  }
  .part {
    display: grid;
    gap: calc(var(--u) * 4px);
    padding-top: calc(var(--u) * 5px);
    border-top: var(--px) solid var(--cream-lo);
  }
  .part .head {
    color: var(--ink2);
  }
  .has-tip {
    cursor: help;
  }
  .jacks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
  .key.on {
    background: var(--gold);
  }
  .cards {
    display: grid;
    gap: calc(var(--u) * 6px);
  }
  .bg {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 6px);
  }
  .mem {
    display: inline-flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
    cursor: help;
  }
  .mem .bar {
    display: inline-flex;
    gap: var(--px);
  }
  .mem .bar i {
    width: calc(var(--u) * 6px);
    height: calc(var(--u) * 8px);
    background: #c8bba0;
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .mem .bar i.used {
    background: var(--col);
  }
  .rungs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
  .ladder {
    display: inline-flex;
    gap: calc(var(--u) * 2px);
  }
  .ladder i {
    position: relative;
    width: calc(var(--u) * 10px);
    height: calc(var(--u) * 5px);
    background: #c8bba0;
    overflow: hidden;
  }
  .ladder i.got {
    background: var(--col);
  }
  .ladder b {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--col);
    opacity: 0.55;
  }
  .links {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 3px);
  }
  .links li {
    display: flex;
    align-items: baseline;
    gap: calc(var(--u) * 4px);
  }
  .lamp {
    flex: 0 0 auto;
    width: calc(var(--u) * 6px);
    height: calc(var(--u) * 6px);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
</style>
