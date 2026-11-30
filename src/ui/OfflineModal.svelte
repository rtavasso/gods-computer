<script lang="ts">
  import { format, formatDuration } from '../core/bignum.ts';
  import type { OfflineReport } from '../core/offline.ts';

  let { report, onclose }: { report: OfflineReport; onclose: () => void } = $props();
</script>

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="modal" role="dialog" aria-modal="true" aria-labelledby="away-h" data-testid="offline-report">
  <p class="mono prompt">$ uptime</p>
  <h2 id="away-h">You were away {formatDuration(report.awaySeconds)}.</h2>
  <ul>
    <li><span class="num big">+{format(report.cycles)}</span> cycles</li>
    {#each report.outputs as o (o.id)}
      <li>{o.name} printed <span class="num">{format(o.amount)}</span> {o.unit} in the background.</li>
    {/each}
    {#if report.outputs.length === 0}
      <li class="dim">No universe was running in the background, so only the CPU idled.</li>
    {/if}
    {#each report.crashed as name (name)}
      <li class="bad">{name} crashed while you were away. Restart it to get it running again.</li>
    {/each}
    {#if report.capped}
      <li class="dim">Only the first {formatDuration(report.simulatedSeconds)} counted.</li>
    {/if}
  </ul>
  <button class="buy primary" type="button" onclick={onclose}>Back to work</button>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    z-index: 60;
  }
  .modal {
    position: fixed;
    z-index: 61;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(420px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 18px;
    display: grid;
    gap: 10px;
  }
  .prompt {
    margin: 0;
    color: var(--good);
    font-size: 13px;
  }
  h2 {
    margin: 0;
    font-size: 20px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 6px;
  }
  .big {
    font-size: 22px;
    font-weight: 700;
    color: var(--cycles);
  }
  .dim {
    color: var(--dim);
  }
  .bad {
    color: var(--bad);
  }
</style>
