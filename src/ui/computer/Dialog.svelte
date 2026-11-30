<script lang="ts">
  // A pixel-framed dialog over the computer. Escape or the Close key shuts
  // it (and stops Escape from also leaving the computer).
  import { onMount, type Snippet } from 'svelte';

  let { title, onclose, wide = false, children }: { title: string; onclose: () => void; wide?: boolean; children: Snippet } = $props();

  let box: HTMLDivElement;
  const id = `dlg-${Math.random().toString(36).slice(2, 8)}`;

  onMount(() => {
    const before = document.activeElement as HTMLElement | null;
    box.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onclose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  });
</script>

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="dlg raised" class:wide role="dialog" aria-modal="true" aria-labelledby={id} bind:this={box}>
  <header>
    <h2 class="head" {id}>{title}</h2>
    <button class="key" type="button" onclick={onclose}>Close</button>
  </header>
  <div class="inside">
    {@render children()}
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: rgba(26, 22, 18, 0.6);
  }
  .dlg {
    position: fixed;
    z-index: 51;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(calc(var(--u) * 300px), calc(100vw - 16px));
    max-height: calc(100vh - 16px);
    display: flex;
    flex-direction: column;
    padding: calc(var(--u) * 6px);
    gap: calc(var(--u) * 6px);
  }
  .dlg.wide {
    width: min(calc(var(--u) * 380px), calc(100vw - 16px));
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: calc(var(--u) * 6px);
  }
  .inside {
    overflow: auto;
    min-height: 0;
    display: grid;
    gap: calc(var(--u) * 6px);
  }
</style>
