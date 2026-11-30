<script lang="ts">
  import { format } from '../core/bignum.ts';
  import { upgradeCost, upgradeLevel, visibleUpgrades } from '../core/engine.ts';
  import type { Game } from './game.svelte.ts';

  let { game }: { game: Game } = $props();

  const rows = $derived.by(() => {
    void game.frame;
    const s = game.state;
    return visibleUpgrades(s).map((u) => {
      const level = upgradeLevel(s, u.id);
      const cost = upgradeCost(s, u, level);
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
  <!-- Scrolling panel bodies take focus, so a keyboard can scroll them even when nothing in them is enabled yet (axe: scrollable-region-focusable). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="body list" tabindex="0" aria-labelledby="hw-h">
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
