<script lang="ts">
  // The complexity sheet (D-032 §5): what God wants, on graph paper. His
  // complexity is the best each universe reached this run; each row is one
  // universe, what it adds against the most it could, and the part its
  // growth lets you build. Reflection opens at 250.
  import { format } from '../../core/bignum.ts';
  import { gameColor } from '../px/kit.ts';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { complexitySheet } from './idle-view.ts';

  let { game, onclose, onmirror }: { game: Game; onclose: () => void; onmirror: () => void } = $props();

  const sheet = $derived.by(() => {
    void game.frame;
    return complexitySheet(game.state);
  });

  const pct = (n: number, of: number) => `${of > 0 ? Math.min(100, (n / of) * 100) : 0}%`;
</script>

<Dialog title="COMPLEXITY" {onclose} wide>
  <div class="paper">
    <div class="total">
      <p><strong class="big">{format(Math.floor(sheet.god))}</strong> <span class="dim">of {format(sheet.most)} God could want from these universes</span></p>
      <div
        class="track"
        role="progressbar"
        aria-label="God's complexity"
        aria-valuemin="0"
        aria-valuemax={sheet.most}
        aria-valuenow={Math.floor(sheet.god)}
      >
        <i style:width={pct(sheet.god, sheet.most)}></i>
        <b class="mark" style:left={pct(sheet.reflectAt, sheet.most)} title="Reflection"></b>
      </div>
      <p class="dim">
        {#if sheet.canReflect}Reflection is open.{:else}Reflection opens at {sheet.reflectAt}.{/if}
        {#if sheet.next}{sheet.next.name} is written at {format(sheet.next.at)}.{/if}
        {#if sheet.best > sheet.god}Best ever: {format(Math.floor(sheet.best))}.{/if}
      </p>
      {#if sheet.canReflect}
        <div><button class="key gold" type="button" onclick={onmirror}>Look in the mirror</button></div>
      {/if}
    </div>
    <ul class="rows">
      {#each sheet.rows as r (r.id)}
        <li class:sealed={!r.written} style:--c={gameColor(r.id)}>
          <div class="line">
            <strong>{r.name}</strong>
            {#if r.written}
              <span class="dim">v{r.version} · {r.own} in its own terms</span>
              <span class="num">+{format(Math.floor(r.adds))}/{r.most}</span>
            {:else}
              <span class="dim">written at complexity {format(r.unlockAt)}</span>
              <span class="num">0/{r.most}</span>
            {/if}
          </div>
          <div class="track thin" role="progressbar" aria-label={`${r.name} adds`} aria-valuemin="0" aria-valuemax={r.most} aria-valuenow={Math.floor(r.adds)}>
            <i style:width={pct(r.adds, r.most)}></i>
          </div>
          {#if r.part}<p class="dim">{r.part}</p>{/if}
        </li>
      {/each}
    </ul>
  </div>
</Dialog>

<style>
  .paper {
    display: grid;
    gap: calc(var(--u) * 8px);
    padding: calc(var(--u) * 7px);
    background-color: var(--paper);
    background-image:
      linear-gradient(#d8e4ee 0 var(--px), transparent 0),
      linear-gradient(90deg, #d8e4ee 0 var(--px), transparent 0);
    background-size: calc(var(--u) * 8px) calc(var(--u) * 8px);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .total {
    display: grid;
    gap: calc(var(--u) * 4px);
  }
  .big {
    font-family: 'GC Head', var(--mono);
    font-size: calc(var(--u) * 13px);
  }
  .track {
    position: relative;
    height: calc(var(--u) * 8px);
    background: var(--paper-lo);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .track.thin {
    height: calc(var(--u) * 4px);
  }
  .track i {
    display: block;
    height: 100%;
    background: var(--c, var(--gold));
  }
  .mark {
    position: absolute;
    top: calc(var(--u) * -3px);
    bottom: calc(var(--u) * -3px);
    width: calc(var(--px) * 2);
    background: #9e2a24;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 6px);
  }
  .rows li {
    display: grid;
    gap: calc(var(--u) * 2px);
  }
  .rows li.sealed {
    opacity: 0.7;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--u) * 5px);
    align-items: baseline;
  }
  .line .num {
    margin-left: auto;
  }
</style>
