<script lang="ts">
  import { format } from '../core/bignum.ts';
  import { cyclesPerSec } from '../core/engine.ts';
  import type { Game } from './game.svelte.ts';

  let { game, onmenu }: { game: Game; onmenu: () => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    return {
      cycles: format(game.state.computer.compute),
      rate: format(cyclesPerSec(game.state), { fraction: true }),
    };
  });
</script>

<header class="top">
  <div class="brand"><span class="led" aria-hidden="true"></span><span>God's Computer</span></div>
  <div class="res" data-testid="cycles">
    <span class="label">cycles</span>
    <span class="num val">{view.cycles}</span>
    <span class="num rate">+{view.rate}/s</span>
  </div>
  <button class="menu" type="button" onclick={onmenu}>Menu</button>
</header>

<style>
  .top {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 6px 12px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--mono);
    font-weight: 700;
    font-size: 14px;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
  .led {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    background: var(--cycles);
  }
  .res {
    margin-left: auto;
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .label {
    font-family: var(--mono);
    font-size: 12px;
    color: var(--dim);
  }
  .val {
    font-size: 20px;
    font-weight: 700;
    color: var(--cycles);
  }
  .rate {
    font-size: 13px;
    color: var(--dim);
  }
  .menu {
    appearance: none;
    min-height: 44px;
    min-width: 44px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel-2);
    font-family: var(--mono);
    font-size: 13px;
    cursor: pointer;
  }
  @media (max-width: 480px) {
    .brand span:last-child {
      display: none;
    }
    .val {
      font-size: 18px;
    }
  }
</style>
