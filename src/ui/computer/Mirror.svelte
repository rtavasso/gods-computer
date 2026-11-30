<script lang="ts">
  // The mirror (D-032 §6): Reflection. God looks at everything he has made,
  // and begins again, wiser. It shows what a Reflection would pay now, what
  // it resets and what it keeps, and God's own constants to spend insight
  // on. Reflecting takes two presses.
  import { format } from '../../core/bignum.ts';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { mirror } from './idle-view.ts';

  let { game, onclose }: { game: Game; onclose: () => void } = $props();

  let confirming = $state(false);

  const m = $derived.by(() => {
    void game.frame;
    return mirror(game.state);
  });

  function reflect(): void {
    if (!confirming) {
      confirming = true;
      return;
    }
    confirming = false;
    const r = game.act({ type: 'reflect' });
    if (!r.ok && r.reason) game.flash(r.reason);
  }
</script>

<Dialog title="THE MIRROR" {onclose} wide>
  <div class="glass">
    {#if m.can}
      <p>Reflecting now pays <strong class="big">{m.gain}</strong> insight{#if m.nextAt}{' '}<span class="dim">(one more at complexity {format(m.nextAt)})</span>{/if}.</p>
    {:else}
      <p>God can reflect once his complexity reaches {m.reflectAt}. <span class="dim">Now {format(Math.floor(m.god))}.</span></p>
    {/if}
    <div class="cols">
      <div>
        <h3 class="label">STARTS OVER</h3>
        <ul>{#each m.resets as r (r)}<li>{r}</li>{/each}</ul>
      </div>
      <div>
        <h3 class="label">KEEPS</h3>
        <ul>{#each m.keeps as k (k)}<li>{k}</li>{/each}</ul>
      </div>
    </div>
    {#if m.can}
      <div class="go">
        {#if confirming}<p class="warn">Everything above starts over. Press again to reflect.</p>{/if}
        <button class="key gold" type="button" onclick={reflect}>{confirming ? `Reflect for ${m.gain} insight` : 'Reflect'}</button>
        {#if confirming}<button class="key" type="button" onclick={() => (confirming = false)}>Not yet</button>{/if}
      </div>
    {/if}
  </div>
  <section class="taught" aria-labelledby="taught-h">
    <h3 id="taught-h" class="head">EACH REFLECTION TEACHES HIM</h3>
    <ol class="ms">
      {#each m.milestones as ms (ms.id)}
        <li class:got={ms.reached} data-testid={`reflection-${ms.n}`}>
          <span class="n">{ms.n}</span>
          <div>
            <strong>{ms.label}</strong>{#if ms.reached}<span class="sr"> (learned)</span>{/if}
            <p class="dim">{ms.about}</p>
          </div>
        </li>
      {/each}
    </ol>
  </section>
  <section class="self" aria-labelledby="self-h">
    <h3 id="self-h" class="head">~/.god/self</h3>
    <p class="dim">{m.insight} insight to spend{#if m.reflections > 0}{' · '}{m.reflections} {m.reflections === 1 ? 'Reflection' : 'Reflections'} so far{/if}</p>
    <ul class="meta">
      {#each m.meta as r (r.id)}
        <li>
          <div class="line">
            <strong>{r.name}</strong>
            <span class="num dim">lv {r.level}/{r.max}</span>
          </div>
          <p class="dim">{r.description}</p>
          <div class="line">
            <span>{r.effect}{#if r.next}{' → '}{r.next}{/if}</span>
            <button class="key" class:gold={r.can} type="button" disabled={!r.can} onclick={() => game.act({ type: 'buyMeta', id: r.id })}>
              {r.cost === null ? 'Max' : `${r.cost} insight`}
            </button>
          </div>
        </li>
      {/each}
    </ul>
  </section>
</Dialog>

<style>
  .taught {
    display: grid;
    gap: calc(var(--u) * 4px);
    padding: calc(var(--u) * 4px) calc(var(--u) * 6px);
  }
  .ms {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 4px);
  }
  .ms li {
    display: flex;
    gap: calc(var(--u) * 5px);
    align-items: flex-start;
    opacity: 0.6;
  }
  .ms li.got {
    opacity: 1;
  }
  .ms .n {
    flex: 0 0 auto;
    display: inline-grid;
    place-items: center;
    width: calc(var(--u) * 10px);
    height: calc(var(--u) * 10px);
    background: var(--paper-lo);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .ms li.got .n {
    background: var(--gold);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .glass {
    display: grid;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 7px);
    background: linear-gradient(160deg, #dff3f6 0 40%, #c4e2ea 40% 55%, #dff3f6 55%);
    box-shadow:
      0 0 0 calc(var(--px) * 3) #b8862e,
      0 0 0 calc(var(--px) * 4) var(--ink);
    margin: calc(var(--u) * 4px);
  }
  .big {
    font-family: 'GC Head', var(--mono);
    font-size: calc(var(--u) * 13px);
  }
  .cols {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(var(--u) * 120px), 1fr));
    gap: calc(var(--u) * 6px);
  }
  .label {
    font: inherit;
    color: var(--ink2);
  }
  ul {
    margin: calc(var(--u) * 2px) 0 0;
    padding-left: calc(var(--u) * 10px);
  }
  .go {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
  .warn {
    color: #7a2620;
    flex-basis: 100%;
  }
  .self {
    display: grid;
    gap: calc(var(--u) * 4px);
  }
  .meta {
    list-style: none;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 5px);
  }
  .meta li {
    display: grid;
    gap: calc(var(--u) * 2px);
    padding: calc(var(--u) * 4px) calc(var(--u) * 5px);
    background: var(--paper);
    box-shadow: 0 0 0 var(--px) var(--cream-dk);
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
</style>
