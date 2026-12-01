<script lang="ts">
  // Where the cycles come from (Riley: "we need to understand what cycles
  // are, or how we are earning them"): the FLOPS that mine them, what each
  // running universe holds instead (D-043: universes send up yield, never
  // cycles), the multipliers on all of it, and what cycles buy.
  import { gameColor } from '../px/kit.ts';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { CURRENCY_TIPS, ledger } from './board.ts';
  import { tip } from './tip.ts';

  let { game, onclose }: { game: Game; onclose: () => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    return ledger(game.state);
  });
</script>

<Dialog title="CYCLES" {onclose}>
  <p>{CURRENCY_TIPS.cycles}</p>
  <section aria-labelledby="ledger-in">
    <h3 class="head row-h" id="ledger-in"><span>EARNING NOW</span><span class="num">{view.total}</span></h3>
    {#if view.recompiling > 0}<p class="dim">Recompiling: the universes are paused for {Math.ceil(view.recompiling)} s.</p>{/if}
    <ul class="rows">
      {#each view.rows as r (r.id)}
        <li class:off={r.off}>
          <span class="chip" style:background={r.id === 'cpu' ? '#4cc3e0' : gameColor(r.id)} aria-hidden="true"></span>
          <span class="what"><span>{r.name}</span><span class="dim">{r.detail}</span></span>
          <span class="num">{r.rate}</span>
        </li>
      {/each}
    </ul>
    {#if view.mults.length}
      <p class="mults">
        On every cycle:
        {#each view.mults as m, i (m.name)}<span class="mult" use:tip={m.tip}>{m.name} {m.value}</span>{i < view.mults.length - 1 ? ', ' : ''}{/each}
      </p>
    {/if}
  </section>
  <section aria-labelledby="ledger-out">
    <h3 class="head" id="ledger-out">SPENT ON</h3>
    <ul class="spend">
      {#each view.spend as s (s)}<li>{s}</li>{/each}
    </ul>
  </section>
</Dialog>

<style>
  section {
    display: grid;
    gap: calc(var(--u) * 4px);
    padding-top: calc(var(--u) * 5px);
    border-top: var(--px) solid var(--cream-lo);
  }
  .row-h {
    display: flex;
    justify-content: space-between;
  }
  .rows,
  .spend {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 4px);
  }
  .rows li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: calc(var(--u) * 5px);
  }
  .rows li.off {
    color: var(--ink2);
  }
  .chip {
    width: calc(var(--u) * 6px);
    height: calc(var(--u) * 6px);
    margin-top: calc(var(--u) * 2px);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .what {
    display: grid;
  }
  .num {
    white-space: nowrap;
  }
  .mult {
    text-decoration: underline dotted;
    text-underline-offset: calc(var(--u) * 2px);
    cursor: help;
  }
  .spend li::before {
    content: '· ';
  }
</style>
