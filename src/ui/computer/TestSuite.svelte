<script lang="ts">
  // The test suite (D-036): every test there is, the computer's and each
  // written game's, passed or not. Each passing test makes cycles 1% faster
  // for good, so this is where God sees what is left to prove. A game's
  // tests show once it is written; the rest are only counted.
  import { format } from '../../core/bignum.ts';
  import { TEST_BONUS } from '../../core/economy/defs.ts';
  import { allTests } from '../../core/engine.ts';
  import { UNIVERSES } from '../../core/registry.ts';
  import { gameColor } from '../px/kit.ts';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';

  let { game, onclose }: { game: Game; onclose: () => void } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const all = allTests(s);
    const passing = all.filter((t) => t.passed).length;
    const groups = [
      { id: 'computer', name: 'The computer', color: '#4cc3e0', tests: all.filter((t) => t.game === null) },
      ...UNIVERSES.filter((u) => s.universes[u.id]?.unlocked).map((u) => ({ id: u.id, name: u.name, color: gameColor(u.id), tests: all.filter((t) => t.game === u.id) })),
    ].filter((g) => g.tests.length > 0);
    const shown = groups.reduce((n, g) => n + g.tests.length, 0);
    return {
      passing,
      total: all.length,
      mult: format(1 + TEST_BONUS * passing, { fraction: true }),
      groups: groups.map((g) => ({ ...g, passing: g.tests.filter((t) => t.passed).length })),
      hidden: all.length - shown,
    };
  });
</script>

<Dialog title="TESTS" {onclose} wide>
  <div class="suite">
    <p class="total">
      <strong class="big">{view.passing}</strong> of {view.total} passing
      <span class="dim">· ×{view.mult} cycles, {Math.round(TEST_BONUS * 100)}% for each, kept forever</span>
    </p>
    <div class="track" role="progressbar" aria-label="Tests passing" aria-valuemin="0" aria-valuemax={view.total} aria-valuenow={view.passing}>
      <i style:width={`${view.total > 0 ? (view.passing / view.total) * 100 : 0}%`}></i>
    </div>
    {#each view.groups as g (g.id)}
      <section class="group" style:--c={g.color} aria-labelledby={`ts-${g.id}`}>
        <h3 class="head" id={`ts-${g.id}`}>{g.name} <span class="dim">{g.passing}/{g.tests.length}</span></h3>
        <ul>
          {#each g.tests as t (t.id)}
            <li class:pass={t.passed} data-testid={`test-${t.id}`}>
              <span class="lamp" aria-hidden="true"></span>
              <span class="word">{t.passed ? 'PASS' : '····'}</span>
              <div>
                <strong>{t.name}</strong>
                <p class="dim">{t.about}</p>
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
    {#if view.hidden > 0}
      <p class="dim">{view.hidden} more {view.hidden === 1 ? 'test comes' : 'tests come'} with games still to write.</p>
    {/if}
  </div>
</Dialog>

<style>
  .suite {
    display: grid;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 4px);
  }
  .big {
    font-family: 'GC Head', var(--mono);
    font-size: calc(var(--u) * 13px);
  }
  .track {
    height: calc(var(--u) * 6px);
    background: var(--paper-lo);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .track i {
    display: block;
    height: 100%;
    background: #3f8f52;
  }
  .group {
    display: grid;
    gap: calc(var(--u) * 3px);
  }
  .group .head {
    margin: 0;
    font: inherit;
    padding-left: calc(var(--u) * 3px);
    border-left: calc(var(--px) * 3) solid var(--c);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 3px);
  }
  li {
    display: flex;
    align-items: flex-start;
    gap: calc(var(--u) * 4px);
    padding: calc(var(--u) * 3px) calc(var(--u) * 4px);
    background: #ece5d4;
  }
  li.pass {
    background: var(--paper);
  }
  .lamp {
    flex: 0 0 auto;
    width: calc(var(--u) * 5px);
    height: calc(var(--u) * 5px);
    margin-top: calc(var(--u) * 2px);
    background: #8c7656;
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  li.pass .lamp {
    background: #3f8f52;
  }
  .word {
    flex: 0 0 auto;
    width: calc(var(--u) * 22px);
    font-family: var(--mono);
    color: var(--ink2);
  }
  li.pass .word {
    color: #2c6b3b;
  }
  li p {
    margin: 0;
  }
</style>
