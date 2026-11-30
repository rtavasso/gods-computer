<script lang="ts">
  // The whole log, from the display at the top of the console.
  import LogPanel from '../LogPanel.svelte';
  import type { Game } from '../game.svelte.ts';
  import Dialog from './Dialog.svelte';

  let { game, onclose }: { game: Game; onclose: () => void } = $props();
</script>

<Dialog title="LOG" {onclose} wide>
  <div class="screen">
    <LogPanel {game} limit={120} />
  </div>
</Dialog>

<style>
  .screen {
    padding: calc(var(--u) * 3px);
    background: var(--pit);
    box-shadow: 0 0 0 var(--px) var(--ink);
    min-height: 0;
  }
  .screen :global(.panel) {
    border: 0;
  }
</style>
