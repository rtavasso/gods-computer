<script lang="ts">
  import { format } from '../core/bignum.ts';
  import { COMPUTER_UPGRADES } from '../core/computer.ts';
  import { upgradeLevel } from '../core/engine.ts';
  import type { Game } from './game.svelte.ts';

  let { game }: { game: Game } = $props();

  const rows = $derived.by(() => {
    void game.frame;
    const s = game.state;
    return COMPUTER_UPGRADES.map((u) => {
      const level = upgradeLevel(s, u.id);
      const cost = u.cost(level);
      const maxed = level >= u.maxLevel;
      return {
        id: u.id,
        name: u.name,
        description: u.description,
        level,
        now: u.effect(level),
        next: maxed ? null : u.effect(level + 1),
        cost: format(cost),
        can: !maxed && s.computer.compute.gte(cost),
        maxed,
      };
    });
  });
</script>

<section class="panel" aria-labelledby="hw-h">
  <header><h2 id="hw-h">/dev/hardware</h2><span>the computer</span></header>
  <div class="body list">
    {#each rows as r (r.id)}
      <article class="up">
        <div class="head"><strong>{r.name}</strong><span class="lvl mono">lv {r.level}</span></div>
        <p>{r.description}</p>
        <div class="foot">
          <span class="num eff">{r.now}{#if r.next}<span class="arrow"> → </span><span class="next">{r.next}</span>{/if}</span>
          <button class="buy" type="button" disabled={!r.can} onclick={() => game.act({ type: 'buyUpgrade', id: r.id })}>
            {#if r.maxed}max{:else}Upgrade <span class="cost">{r.cost}</span>{/if}
          </button>
        </div>
      </article>
    {/each}
  </div>
</section>

<style>
  .list {
    display: grid;
    gap: 8px;
  }
  .up {
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel-2);
    display: grid;
    gap: 4px;
  }
  .head {
    display: flex;
    justify-content: space-between;
  }
  .lvl {
    color: var(--dim);
    font-size: 12px;
  }
  p {
    margin: 0;
    color: var(--dim);
    font-size: 13px;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .eff {
    font-size: 12px;
    color: var(--dim);
  }
  .next {
    color: var(--good);
  }
  .arrow {
    color: var(--faint);
  }
</style>
