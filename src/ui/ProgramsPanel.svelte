<script lang="ts">
  import { format } from '../core/bignum.ts';
  import {
    canRefactor,
    cyclesPerOutput,
    isRunning,
    memoryTotal,
    memoryUsed,
    outputRate,
    pipeFrom,
    refactorThreshold,
    rawComplexity,
    universeStatus,
    writeCheck,
  } from '../core/engine.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import type { Game } from './game.svelte.ts';

  let { game, onopen }: { game: Game; onopen?: (id: string) => void } = $props();

  /** The universe whose Refactor is waiting for a second press. */
  let confirming = $state<string | null>(null);

  const memory = $derived.by(() => {
    void game.frame;
    return { used: memoryUsed(game.state), total: memoryTotal(game.state) };
  });

  const rows = $derived.by(() => {
    void game.frame;
    const s = game.state;
    return UNIVERSES.map((sim) => {
      const slot = s.universes[sim.id]!;
      const status = universeStatus(s, sim.id);
      const running = isRunning(s, slot);
      const check = writeCheck(s, sim.id);
      const version = sim.versions[Math.min(sim.versions.length, slot.version) - 1]!;
      const next = sim.versions[slot.version] ?? null;
      let state: string;
      if (!slot.unlocked) state = 'not written';
      else if (status?.health === 'crashed') state = 'crashed';
      else if (s.focus === sim.id) state = 'open';
      else if (slot.background && slot.resident) state = 'background';
      else if (slot.background) state = 'stopped: no memory';
      else state = 'stopped';
      const piped = pipeFrom(s, sim.id);
      return {
        id: sim.id,
        file: sim.file,
        name: sim.name,
        tagline: sim.tagline,
        unlocked: slot.unlocked,
        focused: s.focus === sim.id,
        background: slot.background,
        resident: slot.resident,
        memory: sim.memory,
        state,
        health: status?.health ?? 'ok',
        detail: status?.detail ?? '',
        rate: running && !piped ? format(outputRate(s, slot).mul(cyclesPerOutput(s, sim)), { fraction: true }) : '0',
        piped: piped ? piped.to : null,
        version: slot.version,
        versionName: version.name,
        complexity: format(rawComplexity(s, sim.id), { fraction: true }),
        cap: version.cap,
        refactorAt: refactorThreshold(s, sim.id),
        canRefactor: slot.unlocked && canRefactor(s, sim.id),
        next: next ? { version: next.version, name: next.name, summary: next.summary } : null,
        writeCost: format(check.cycles),
        writeNeeds: check.missing && check.missing.startsWith('needs') ? `complexity ${format(check.complexity)}` : null,
        canWrite: check.ok,
        bgCost: format(sim.backgroundCost),
        canBg: s.computer.compute.gte(sim.backgroundCost),
        canResident: memoryUsed(s) + sim.memory <= memoryTotal(s),
      };
    });
  });

  function open(id: string) {
    game.act({ type: 'focus', universe: id });
    onopen?.(id);
  }

  function refactor(id: string) {
    if (confirming !== id) {
      confirming = id;
      return;
    }
    confirming = null;
    game.act({ type: 'refactor', universe: id });
  }
</script>

<section class="panel" aria-labelledby="programs-h">
  <header><h2 id="programs-h">~/universes</h2><span class="num">memory {memory.used}/{memory.total}</span></header>
  <!-- Scrolling panel bodies take focus, so a keyboard can scroll them even when nothing in them is enabled yet (axe: scrollable-region-focusable). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="body" tabindex="0" aria-labelledby="programs-h">
    {#each rows as r (r.id)}
      <article class="prog" class:focused={r.focused} data-universe={r.id}>
        <div class="line1">
          <span class="file mono">{r.file}{#if r.unlocked}<span class="ver"> v{r.version}</span>{/if}</span>
          <span class="state mono" class:bad={r.health === 'crashed'} class:warn={r.health === 'fragile'}>{r.state}</span>
        </div>
        <div class="name">{r.name}</div>
        {#if !r.unlocked}
          <p class="tag">{r.tagline}</p>
          <button class="buy primary" type="button" disabled={!r.canWrite} onclick={() => game.act({ type: 'write', universe: r.id })}>
            Write {r.file} <span class="cost">{r.writeCost} cycles</span>
          </button>
          {#if r.writeNeeds}<p class="needs mono">needs {r.writeNeeds}</p>{/if}
        {:else}
          <div class="meta num">
            {#if r.piped}stdout → {r.piped}{:else}+{r.rate} cycles/s{/if}
            <span class="sep">·</span>complexity {r.complexity}/{r.cap}
          </div>
          {#if r.detail}<div class="meta">{r.detail}</div>{/if}
          <div class="actions">
            {#if r.focused}
              <button class="buy primary" type="button" onclick={() => onopen?.(r.id)}>Play</button>
              <button class="buy" type="button" onclick={() => game.act({ type: 'focus', universe: null })}
                title="Stops it, unless it runs in the background">Close</button>
            {:else}
              <button class="buy" type="button" onclick={() => open(r.id)}>Open</button>
            {/if}
            {#if !r.background}
              <button class="buy" type="button" disabled={!r.canBg} onclick={() => game.act({ type: 'buyBackground', universe: r.id })}
                title="Keeps it running when it isn't open, and while you're away">
                Run in background <span class="cost">{r.bgCost} cycles</span>
              </button>
            {:else if r.resident}
              <button class="buy" type="button" onclick={() => game.act({ type: 'setResident', universe: r.id, on: false })}
                title="Frees its memory; it stops when it isn't open">
                Stop in background <span class="cost">frees {r.memory} memory</span>
              </button>
            {:else}
              <button class="buy" type="button" disabled={!r.canResident} onclick={() => game.act({ type: 'setResident', universe: r.id, on: true })}>
                Run in background <span class="cost">{r.memory} memory</span>
              </button>
            {/if}
          </div>
          {#if r.canRefactor}
            <div class="refactor" class:armed={confirming === r.id}>
              {#if confirming === r.id}
                <p>
                  {#if r.next}v{r.next.version} "{r.next.name}": {r.next.summary}{:else}A patch: same rules, a harder start.{/if}
                  {r.name} starts over from nothing, with its constants reset. It keeps what God learned: ×1.25 output for each refactor.
                </p>
              {/if}
              <div class="actions">
                <button class="buy primary" type="button" onclick={() => refactor(r.id)}>
                  {#if confirming === r.id}Refactor now{:else}Refactor {r.file}{#if r.next}<span class="cost">→ v{r.next.version}</span>{/if}{/if}
                </button>
                {#if confirming === r.id}<button class="buy" type="button" onclick={() => (confirming = null)}>Cancel</button>{/if}
              </div>
            </div>
          {:else}
            <div class="meta dim">refactor at complexity {format(r.refactorAt)}</div>
          {/if}
        {/if}
      </article>
    {/each}
    <p class="more mono">// more universes: not written yet</p>
  </div>
</section>

<style>
  .prog {
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel-2);
    display: grid;
    gap: 6px;
  }
  .prog.focused {
    border-color: var(--cycles);
  }
  .line1 {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
  }
  .file {
    color: var(--kw);
  }
  .state {
    color: var(--dim);
  }
  .state.bad {
    color: var(--bad);
    font-weight: 700;
  }
  .state.warn {
    color: var(--warn);
  }
  .name {
    font-weight: 600;
  }
  .tag {
    margin: 0;
    color: var(--dim);
    font-size: 13px;
  }
  .meta {
    font-size: 12px;
    color: var(--dim);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .ver {
    color: var(--dim);
  }
  .sep {
    margin: 0 6px;
  }
  .dim {
    color: var(--dim);
  }
  .needs {
    margin: 0;
    font-size: 12px;
    color: var(--warn);
  }
  .refactor {
    display: grid;
    gap: 6px;
  }
  .refactor p {
    margin: 0;
    font-size: 13px;
  }
  .refactor.armed {
    padding: 8px;
    border: 1px dashed var(--cycles);
    border-radius: var(--radius);
  }
  .more {
    margin: 12px 2px 0;
    font-size: 12px;
    color: var(--comment);
  }
</style>
