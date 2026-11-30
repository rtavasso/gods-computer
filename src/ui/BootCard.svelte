<script lang="ts">
  import { Decimal, format } from '../core/bignum.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import type { Game } from './game.svelte.ts';

  let { game }: { game: Game } = $props();

  // The first universe is written from here; the rest from ~/universes.
  const boot = $derived.by(() => {
    void game.frame;
    const first = UNIVERSES[0]!;
    const cost = new Decimal(first.unlock.cycles);
    const have = game.state.computer.compute;
    return {
      cost: format(cost),
      have: format(have.min(cost)),
      pct: Math.min(100, cost.gt(0) ? have.div(cost).toNumber() * 100 : 100),
      can: have.gte(cost),
      id: first.id,
      file: first.file,
    };
  });
</script>

<section class="boot panel" aria-label="Universe" data-testid="boot">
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
</section>

<style>
  .boot {
    /* Never squeezed by the list of universes below it: a shrunk card spilled
       its button under the next panel, where taps couldn't reach it. */
    flex-shrink: 0;
    margin: auto;
    padding: 28px;
    max-width: 460px;
    width: 100%;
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
</style>
