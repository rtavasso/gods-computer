<script lang="ts">
  import { Decimal, format } from '../core/bignum.ts';
  import { BACKGROUND_COST, WRITE_COST } from '../core/computer.ts';
  import { cyclesPerOutput, isRunning, universeStatus } from '../core/engine.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import type { Game } from './game.svelte.ts';

  let { game, onopen }: { game: Game; onopen?: (id: string) => void } = $props();

  const rows = $derived.by(() => {
    void game.frame;
    const s = game.state;
    return UNIVERSES.map((sim) => {
      const slot = s.universes[sim.id]!;
      const status = universeStatus(s, sim.id);
      const running = isRunning(s, slot);
      const writeCost = new Decimal(WRITE_COST[sim.id] ?? 0);
      const bgCost = new Decimal(BACKGROUND_COST[sim.id] ?? 0);
      let state: string;
      if (!slot.unlocked) state = 'not written';
      else if (status?.health === 'crashed') state = 'crashed';
      else if (s.focus === sim.id) state = slot.background ? 'open · background' : 'open';
      else state = slot.background ? 'background' : 'stopped';
      return {
        id: sim.id,
        file: sim.file,
        name: sim.name,
        tagline: sim.tagline,
        unlocked: slot.unlocked,
        focused: s.focus === sim.id,
        background: slot.background,
        state,
        health: status?.health ?? 'ok',
        rate: running && status ? format(status.outputPerSec.mul(cyclesPerOutput(s)), { fraction: true }) : '0',
        writeCost: format(writeCost),
        canWrite: s.computer.compute.gte(writeCost),
        bgCost: format(bgCost),
        canBg: s.computer.compute.gte(bgCost),
      };
    });
  });

  function open(id: string) {
    game.act({ type: 'focus', universe: id });
    onopen?.(id);
  }
</script>

<section class="panel" aria-labelledby="programs-h">
  <header><h2 id="programs-h">~/universes</h2><span>programs</span></header>
  <div class="body">
    {#each rows as r (r.id)}
      <article class="prog" class:focused={r.focused}>
        <div class="line1">
          <span class="file mono">{r.file}</span>
          <span class="state mono" class:bad={r.health === 'crashed'} class:warn={r.health === 'fragile'}>{r.state}</span>
        </div>
        <div class="name">{r.name}</div>
        {#if !r.unlocked}
          <p class="tag">{r.tagline}</p>
          <button class="buy primary" type="button" disabled={!r.canWrite} onclick={() => game.act({ type: 'write', universe: r.id })}>
            Write {r.file} <span class="cost">{r.writeCost} cycles</span>
          </button>
        {:else}
          <div class="meta num">+{r.rate} cycles/s idle</div>
          <div class="actions">
            {#if !r.focused}
              <button class="buy" type="button" onclick={() => open(r.id)}>Open</button>
            {/if}
            {#if !r.background}
              <button class="buy" type="button" disabled={!r.canBg} onclick={() => game.act({ type: 'buyBackground', universe: r.id })}
                title="Keeps it running when it isn't open, and while you're away">
                Run in background <span class="cost">{r.bgCost} cycles</span>
              </button>
            {/if}
          </div>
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
  .more {
    margin: 12px 2px 0;
    font-size: 12px;
    color: var(--comment);
  }
</style>
