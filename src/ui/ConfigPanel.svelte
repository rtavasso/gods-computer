<script lang="ts">
  import { format } from '../core/bignum.ts';
  import { isStable } from '../core/constants.ts';
  import { constantCost, effectiveLevel, exposeCheck, exposedConstants, pipeInto } from '../core/engine.ts';
  import { UNIVERSES, universeById } from '../core/registry.ts';
  import type { Game } from './game.svelte.ts';
  import { tip } from './computer/tip.ts';

  /** `universe`: whose config.h (default: the open one, else the first written). */
  let { game, universe = null }: { game: Game; universe?: string | null } = $props();

  const view = $derived.by(() => {
    void game.frame;
    const s = game.state;
    const id = universe ?? s.focus ?? UNIVERSES.find((u) => s.universes[u.id]?.unlocked)?.id ?? null;
    const sim = id ? universeById(id) : undefined;
    const slot = id ? s.universes[id] : undefined;
    if (!sim || !slot || !slot.unlocked) return null;
    const pipe = pipeInto(s, sim.id);
    const from = pipe ? universeById(pipe.from) : undefined;
    const shown = exposedConstants(s, sim.id);
    const hidden = sim.constants.length - shown.length;
    const ex = exposeCheck(s, sim.id);
    return {
      id: sim.id,
      file: sim.file,
      hidden: hidden > 0 ? `${hidden} more ${hidden === 1 ? 'constant hides' : 'constants hide'} in ${sim.file}. ${ex.surfaced ? 'The next has surfaced: expose it on this screen.' : `The next surfaces as ${sim.name} runs, or at complexity ${format(ex.at)}.`}` : null,
      rows: shown.map((c) => {
        const cs = slot.constants[c.id]!;
        const level = effectiveLevel(s, sim.id, c);
        const value = c.value(level);
        const maxed = cs.level >= c.maxLevel;
        const cost = constantCost(s, c, cs.level);
        const show = (v: number) => (c.display ? c.display(v) : fmtVal(v));
        return {
          id: c.id,
          name: c.name,
          description: c.description,
          value: show(value),
          stable: isStable(c, value),
          edge: c.stable ? `stable ${c.stable.min}–${c.stable.max}` : null,
          setting: cs.setting,
          level: cs.level,
          tuned: level > cs.setting && from ? `+${level - cs.setting} from ${from.file.replace(/\.\w+$/, '')}'s stdin` : null,
          canDown: cs.setting > 0,
          canUp: cs.setting < cs.level,
          next: maxed ? null : fmtVal(c.value(cs.level + 1)),
          nextStable: maxed ? true : isStable(c, c.value(cs.level + 1)),
          cost: format(cost),
          can: !maxed && s.computer.compute.gte(cost),
          maxed,
        };
      }),
    };
  });

  function fmtVal(v: number): string {
    if (Number.isInteger(v)) return v < 1e6 ? String(v) : format(v);
    return String(Math.round(v * 100) / 100);
  }

  function set(constant: string, setting: number) {
    if (!view) return;
    game.act({ type: 'setConstant', universe: view.id, constant, setting });
  }
</script>

<section class="panel" aria-labelledby="cfg-h">
  <header>
    <h2 id="cfg-h">{view ? `${view.file.replace(/\.\w+$/, '')}/config.h` : 'config.h'}</h2>
    <span>constants</span>
  </header>
  <!-- Scrolling panel bodies take focus, so a keyboard can scroll them even when nothing in them is enabled yet (axe: scrollable-region-focusable). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="body code" tabindex="0" aria-labelledby="cfg-h">
    {#if !view}
      <p class="comment">// Nothing to configure yet. Write a program first.</p>
    {:else}
      {#each view.rows as r (r.id)}
        <div class="row" class:unstable={!r.stable} data-testid={`const-${r.id}`}>
          <div class="comment">// {r.description}</div>
          <div class="def">
            <span class="kw">#define</span>
            <span class="name">{r.name}</span>
            <span class="val num">{r.value}</span>
            {#if r.tuned}<span class="tuned">// {r.tuned}</span>{/if}
            {#if !r.stable}<span class="flag">// past the stable range</span>{/if}
          </div>
          <div class="controls">
            {#if r.level > 0}
              <div class="dial" role="group" aria-label={`Set ${r.name}`}>
                <button type="button" class="buy step" disabled={!r.canDown} aria-label={`Lower ${r.name}`} onclick={() => set(r.id, r.setting - 1)}>−</button>
                <span class="num pos" use:tip={'The level it runs at, of the levels bought. Lower it if a higher level hurts.'}>lv {r.setting}/{r.level}</span>
                <button type="button" class="buy step" disabled={!r.canUp} aria-label={`Raise ${r.name}`} onclick={() => set(r.id, r.setting + 1)}>+</button>
              </div>
            {/if}
            <button
              type="button"
              class="buy"
              disabled={!r.can}
              onclick={() => game.act({ type: 'buyConstant', universe: view.id, constant: r.id })}
            >
              {#if r.maxed}max{:else}Edit to <span class="num" class:warnv={!r.nextStable}>{r.next}</span> <span class="cost">for {r.cost} cycles</span>{/if}
            </button>
          </div>
          {#if r.edge}<div class="edge comment">// {r.edge}</div>{/if}
        </div>
      {/each}
      {#if view.hidden}<p class="comment" data-testid="const-hidden">// {view.hidden}</p>{/if}
    {/if}
  </div>
</section>

<style>
  .code {
    font-family: var(--mono);
    font-size: 13px;
    display: grid;
    gap: 14px;
  }
  .comment {
    color: var(--comment);
  }
  .row {
    display: grid;
    gap: 6px;
    padding-left: 8px;
    border-left: 2px solid transparent;
  }
  .row.unstable {
    border-left-color: var(--warn);
  }
  .def {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: baseline;
  }
  .kw {
    color: var(--kw);
  }
  .tuned {
    color: var(--kw);
    font-style: italic;
  }
  .name {
    color: var(--text);
    font-weight: 700;
  }
  .val {
    color: var(--num);
    word-break: break-word;
  }
  .flag {
    color: var(--warn);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .dial {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .step {
    padding: 0;
    font-size: 16px;
  }
  .pos {
    min-width: 44px;
    text-align: center;
    color: var(--dim);
    font-size: 12px;
  }
  .warnv {
    color: var(--warn);
  }
  .edge {
    font-size: 12px;
  }
</style>
