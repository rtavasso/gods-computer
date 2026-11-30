<script lang="ts">
  import { untrack } from 'svelte';
  import type { Device } from './device.ts';
  import type { Game } from './game.svelte.ts';

  let { game, device, onclose }: { game: Game; device: Device; onclose: () => void } = $props();

  // This device's settings (never in the save).
  const start = untrack(() => device.get());
  let volume = $state(Math.round(start.volume * 100));
  let muted = $state(start.muted);
  let offset = $state(start.audioOffsetMs);
  $effect(() => {
    device.set({ volume: volume / 100, muted, audioOffsetMs: Number(offset) || 0 });
  });

  let exportText = $state('');
  let importText = $state('');
  let importError = $state<string | null>(null);
  let confirmReset = $state(false);
  let copied = $state(false);

  function doExport() {
    exportText = game.exportText();
    copied = false;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(exportText);
      copied = true;
    } catch {
      copied = false;
    }
  }

  function doImport() {
    importError = game.importText(importText);
    if (!importError) onclose();
  }

  function doReset() {
    if (!confirmReset) {
      confirmReset = true;
      return;
    }
    game.reset();
    onclose();
  }
</script>

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="modal" role="dialog" aria-modal="true" aria-labelledby="menu-h">
  <header>
    <h2 id="menu-h">Menu</h2>
    <button class="buy" type="button" onclick={onclose}>Close</button>
  </header>

  <section>
    <h3>Save</h3>
    <p class="dim">
      {#if game.storage.persistent}The game saves itself every 10 seconds in this browser.{:else}This page can't keep saves, so export your save before you leave.{/if}
    </p>
    <div class="row">
      <button class="buy" type="button" onclick={() => { game.save(); game.flash('Saved.'); }}>Save now</button>
      <button class="buy" type="button" onclick={doExport}>Export save</button>
    </div>
    {#if exportText}
      <textarea readonly rows="3" aria-label="Exported save text">{exportText}</textarea>
      <button class="buy" type="button" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
    {/if}
  </section>

  <section>
    <h3>Sound on this device</h3>
    <div class="row">
      <label class="field">Volume <input type="range" min="0" max="100" step="5" bind:value={volume} aria-label="Volume" /> <span class="num">{volume}%</span></label>
      <label class="field"><input type="checkbox" bind:checked={muted} /> Mute</label>
    </div>
    <label class="field">
      Audio delay
      <input type="number" min="-500" max="500" step="5" bind:value={offset} aria-label="Audio delay in milliseconds" class="ms" /> ms
    </label>
    <p class="dim small">If sounds reach you late (Bluetooth headphones, some TVs), rhythm games use this to judge you fairly. Kept on this device, not in the save.</p>
  </section>

  <section>
    <h3>Import</h3>
    <textarea rows="3" placeholder="Paste a save (GC1:…)" aria-label="Save text to import" bind:value={importText}></textarea>
    {#if importError}<p class="bad">{importError}</p>{/if}
    <button class="buy" type="button" disabled={!importText.trim()} onclick={doImport}>Load this save</button>
  </section>

  <section>
    <h3>Start over</h3>
    <p class="dim">Wipes this save. Export first if you want to keep it.</p>
    <button class="buy danger" type="button" onclick={doReset}>{confirmReset ? 'Tap again to wipe everything' : 'Wipe save'}</button>
  </section>

  <p class="mono foot">God's Computer · preview build {__BUILD__}</p>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    z-index: 50;
  }
  .modal {
    position: fixed;
    z-index: 51;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(460px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 16px;
    display: grid;
    gap: 16px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2,
  h3 {
    margin: 0;
  }
  h3 {
    font-size: 14px;
    margin-bottom: 6px;
  }
  section {
    display: grid;
    gap: 8px;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  textarea {
    width: 100%;
    font-family: var(--mono);
    font-size: 12px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 8px;
    resize: vertical;
  }
  .dim {
    margin: 0;
    color: var(--dim);
    font-size: 13px;
  }
  .bad {
    margin: 0;
    color: var(--bad);
  }
  .danger {
    border-color: var(--bad);
    color: var(--bad);
  }
  .field {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    font-size: 14px;
  }
  .field input[type='checkbox'] {
    width: 20px;
    height: 20px;
  }
  .ms {
    width: 80px;
    min-height: 36px;
    font-family: var(--mono);
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 4px 8px;
  }
  .small {
    font-size: 12px;
  }
  .foot {
    margin: 0;
    color: var(--faint);
    font-size: 11px;
  }
</style>
