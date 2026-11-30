<script lang="ts">
  import type { Game } from './game.svelte.ts';

  let { game, limit = 60 }: { game: Game; limit?: number } = $props();

  const entries = $derived.by(() => {
    void game.frame;
    const log = game.state.log;
    const out = [];
    for (let i = log.length - 1; i >= 0 && out.length < limit; i--) {
      const e = log[i]!;
      out.push({ key: `${i}-${e.t}`, kind: e.kind, text: e.text, at: clock(e.t) });
    }
    return out;
  });

  function clock(t: number): string {
    const s = Math.floor(t);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }
</script>

<section class="panel" aria-labelledby="log-h">
  <header><h2 id="log-h">git log</h2><span>changelog</span></header>
  <!-- Scrolling panel bodies take focus, so a keyboard can scroll them even when nothing in them is enabled yet (axe: scrollable-region-focusable). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <ol class="body log" aria-live="polite" tabindex="0" aria-labelledby="log-h">
    {#each entries as e (e.key)}
      <li class={e.kind}><span class="t num">{e.at}</span><span class="msg">{e.text}</span></li>
    {/each}
  </ol>
</section>

<style>
  .log {
    list-style: none;
    margin: 0;
    font-family: var(--mono);
    font-size: 12px;
    display: grid;
    gap: 6px;
    align-content: start;
  }
  li {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px;
    color: var(--dim);
  }
  .t {
    color: var(--faint);
  }
  .msg {
    word-break: break-word;
  }
  .commit .msg {
    color: var(--text);
  }
  .bug .msg {
    color: var(--warn);
  }
  .universe .msg {
    color: var(--str);
  }
</style>
