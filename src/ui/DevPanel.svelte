<script lang="ts">
  import { Decimal } from '../core/bignum.ts';
  import { SAMPLES } from '../core/samples.ts';
  import type { Game } from './game.svelte.ts';

  let { game }: { game: Game } = $props();
  let open = $state(true);
  let sample = $state('');

  function add(n: number) {
    game.state.computer.compute = game.state.computer.compute.add(n);
    game.bump();
  }
  function times(n: number) {
    game.state.computer.compute = game.state.computer.compute.mul(n).max(new Decimal(n));
    game.bump();
  }
  function load() {
    const s = SAMPLES.find((x) => x.id === sample);
    if (!s) return;
    const built = s.build();
    game.replaceState(built.state);
    game.offline = built.offline ?? null;
  }
</script>

<aside class="dev" class:closed={!open} aria-label="Developer tools">
  <button class="toggle mono" type="button" aria-expanded={open} onclick={() => (open = !open)}>{open ? 'dev ▾' : 'dev ▸'}</button>
  {#if open}
    <div class="grid">
      <span class="lbl">warp (open)</span>
      <button type="button" onclick={() => game.warp(60)}>+1m</button>
      <button type="button" onclick={() => game.warp(600)}>+10m</button>
      <button type="button" onclick={() => game.warp(3600)}>+1h</button>
      <span class="lbl">away</span>
      <button type="button" onclick={() => game.warpOffline(3600)}>1h</button>
      <button type="button" onclick={() => game.warpOffline(8 * 3600)}>8h</button>
      <button type="button" onclick={() => game.warpOffline(3 * 86400)}>3d</button>
      <span class="lbl">cycles</span>
      <button type="button" onclick={() => add(1000)}>+1K</button>
      <button type="button" onclick={() => times(10)}>×10</button>
      <button type="button" onclick={() => times(1e6)}>×1M</button>
      <span class="lbl">state</span>
      <select bind:value={sample} aria-label="Load a sample state">
        <option value="">sample…</option>
        {#each SAMPLES as s (s.id)}<option value={s.id}>{s.title}</option>{/each}
      </select>
      <button type="button" disabled={!sample} onclick={load}>load</button>
      <button type="button" onclick={() => game.save()}>save</button>
    </div>
  {/if}
</aside>

<style>
  .dev {
    position: fixed;
    right: 8px;
    bottom: 76px;
    z-index: 55;
    background: #0b0c0e;
    border: 1px dashed var(--warn);
    border-radius: var(--radius);
    padding: 6px;
    font-family: var(--mono);
    font-size: 12px;
    max-width: 320px;
  }
  .toggle {
    appearance: none;
    background: none;
    border: none;
    color: var(--warn);
    cursor: pointer;
    padding: 2px 4px;
  }
  .grid {
    display: grid;
    /* minmax(0, …): a long sample title in the select must not widen the panel off screen. */
    grid-template-columns: auto repeat(3, minmax(0, 1fr));
    gap: 4px;
    align-items: center;
  }
  .lbl {
    color: var(--dim);
  }
  select {
    min-width: 0;
    width: 100%;
    text-overflow: ellipsis;
  }
  button,
  select {
    appearance: none;
    background: var(--panel-2);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 4px 6px;
    font-family: var(--mono);
    font-size: 12px;
    cursor: pointer;
  }
</style>
