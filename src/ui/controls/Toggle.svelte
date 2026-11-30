<script lang="ts">
  // The game's own on/off control (taste.md, 2026-11-30: no native
  // checkboxes in anything a player sees). A button that says its state.
  let { label, on = $bindable(), onchange }: { label: string; on: boolean; onchange?: (v: boolean) => void } = $props();
</script>

<button
  class="gc-toggle"
  type="button"
  aria-pressed={on}
  onclick={() => {
    on = !on;
    onchange?.(on);
  }}>
  <span class="gc-lamp" aria-hidden="true"></span>{label}
</button>
