<script lang="ts">
  // The patch bay (D-032 §1, §3): one cable for each written universe, and
  // where it goes. CC compiles its output into cycles; BIN keeps it as the
  // universe's material, to build the computer's parts; a pipe sends it into
  // another universe and tunes one of that universe's constants.
  import { tip } from './tip.ts';
  import { gameColor } from '../px/kit.ts';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { patchBay, pipeTargets, portOptions } from './idle-view.ts';

  let { game, focus = null, onclose }: { game: Game; focus?: string | null; onclose: () => void } = $props();

  /** The cable being re-patched into a pipe: its source, then the target once picked. */
  let editing = $state<{ from: string; to: string | null } | null>(null);

  const bay = $derived.by(() => {
    void game.frame;
    return patchBay(game.state);
  });

  const targets = $derived.by(() => {
    void game.frame;
    return editing ? pipeTargets(game.state, editing.from) : [];
  });

  const ports = $derived.by(() => {
    void game.frame;
    return editing?.to ? portOptions(game.state, editing.from, editing.to) : [];
  });

  const ordered = $derived(focus ? [...bay.cables.filter((c) => c.id === focus), ...bay.cables.filter((c) => c.id !== focus)] : bay.cables);

  function route(id: string, to: 'compiler' | 'bin'): void {
    editing = null;
    game.act({ type: 'route', universe: id, to });
  }

  function connect(from: string, to: string, port: string): void {
    const r = game.act({ type: 'pipe', from, to, port });
    if (r.ok) editing = null;
    else if (r.reason) game.flash(r.reason);
  }
</script>

<Dialog title="PATCH BAY" {onclose} wide>
  <p class="note">{bay.note}</p>
  {#if bay.pipes.enabled}
    <p class="dim">Pipes {bay.pipes.used}/{bay.pipes.limit}. The Bus carries more.</p>
  {/if}
  <ul class="cables">
    {#each ordered as c (c.id)}
      <li class="cable" style:--cable={gameColor(c.id)} data-cable={c.id}>
        <div class="top">
          <span class="plug" aria-hidden="true"></span>
          <strong>{c.name}</strong>
          <span class="dim">{c.file}</span>
          <span class="stock" use:tip={'Material kept in its bin'}>{c.stock}</span>
        </div>
        <div class="jacks" role="group" aria-label={`Where ${c.name}'s stdout goes`}>
          <button class="key jack" class:on={c.route === 'compiler'} type="button" aria-pressed={c.route === 'compiler'} disabled={!bay.open} onclick={() => route(c.id, 'compiler')}>
            CC
          </button>
          <button class="key jack" class:on={c.route === 'bin'} type="button" aria-pressed={c.route === 'bin'} disabled={!bay.open} onclick={() => route(c.id, 'bin')}>
            BIN
          </button>
          <button
            class="key jack"
            class:on={c.route === 'pipe' || editing?.from === c.id}
            type="button"
            aria-pressed={c.route === 'pipe'}
            aria-expanded={editing?.from === c.id}
            disabled={!bay.open || !bay.pipes.enabled}
            onclick={() => (editing = editing?.from === c.id ? null : { from: c.id, to: c.pipe?.to ?? null })}
          >
            PIPE
          </button>
          <span class="flow">{c.flow}</span>
        </div>
        {#if c.pipe}
          <p class="piped">
            | {c.jack} tunes {c.pipe.port} +{c.pipe.grant}{#if c.pipe.past}{' '}<span class="badge">PAST EDGE</span>{/if}
          </p>
        {/if}
        {#if editing?.from === c.id}
          <div class="pick">
            <p class="dim">Pipe {c.name}'s stdout into:</p>
            <div class="row" role="group" aria-label="Target">
              {#each targets as t (t.id)}
                <button
                  class="key"
                  class:on={editing.to === t.id}
                  type="button"
                  aria-pressed={editing.to === t.id}
                  disabled={t.problem !== null}
                  use:tip={t.problem ?? `Pipe into ${t.name}`}
                  onclick={() => editing && (editing = { from: editing.from, to: t.id })}>{t.file}</button
                >
              {/each}
            </div>
            {#if editing.to}
              <p class="dim">And tune:</p>
              <ul class="ports">
                {#each ports as p (p.id)}
                  <li class="port" class:current={p.current}>
                    <div>
                      <strong>{p.name}</strong>
                      <span class="num">{p.now} → <span class:warn={p.past}>{p.tuned}</span></span>
                      {#if p.levels === 0}<span class="dim">(no flow to tune it yet)</span>{:else}<span class="dim">+{p.levels} lv</span>{/if}
                      {#if p.idle}<span class="dim">· {p.idle}</span>{/if}
                      {#if p.past}<span class="badge">PAST EDGE</span>{/if}
                    </div>
                    <p class="dim small">{p.description}</p>
                    <button class="key" class:gold={!p.current} type="button" disabled={p.current} onclick={() => editing?.to && connect(c.id, editing.to, p.id)}>
                      {p.current ? 'Tuning it' : `Tune ${p.name}`}
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
</Dialog>

<style>
  .note {
    color: var(--ink2);
  }
  .cables,
  .ports {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(var(--u) * 6px);
  }
  .cable {
    display: grid;
    gap: calc(var(--u) * 4px);
    padding: calc(var(--u) * 5px) calc(var(--u) * 6px) calc(var(--u) * 6px) calc(var(--u) * 9px);
    background: var(--paper);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset calc(var(--px) * 3) 0 0 var(--cable);
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
  .plug {
    width: calc(var(--u) * 7px);
    height: calc(var(--u) * 7px);
    background: var(--cable);
    box-shadow: 0 0 0 var(--px) var(--ink);
  }
  .stock {
    margin-left: auto;
    padding: 0 calc(var(--u) * 3px);
    background: var(--cream-md);
  }
  .jacks,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
  }
  .jack {
    min-width: calc(var(--u) * 30px);
  }
  .key.on {
    background: var(--pit);
    color: var(--vfd-on);
    box-shadow:
      0 0 0 var(--px) var(--ink),
      inset 0 var(--px) 0 var(--pit-lo);
  }
  .flow {
    color: var(--ink2);
  }
  .piped {
    color: var(--ink2);
  }
  .pick {
    display: grid;
    gap: calc(var(--u) * 4px);
    padding: calc(var(--u) * 5px);
    background: var(--cream);
    box-shadow: inset 0 0 0 var(--px) var(--cream-dk);
  }
  .port {
    display: grid;
    gap: calc(var(--u) * 3px);
    justify-items: start;
    padding: calc(var(--u) * 4px) calc(var(--u) * 5px);
    background: var(--paper);
    box-shadow: 0 0 0 var(--px) var(--cream-dk);
  }
  .port.current {
    box-shadow: 0 0 0 var(--px) var(--gold);
  }
  .port div {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--u) * 4px);
    align-items: baseline;
  }
  .warn {
    color: #9e2a24;
  }
  .small {
    font-size: inherit;
  }
</style>
