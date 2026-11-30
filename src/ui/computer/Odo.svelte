<script lang="ts">
  // Number wheels in a dark window, drawn in the pixel lettering.
  let { value }: { value: string } = $props();
</script>

<span class="odo" aria-hidden="true">{#each value as ch, i (i)}<span class:sep={ch === ',' || ch === '.'}>{ch}</span>{/each}</span>

<style>
  .odo {
    display: inline-flex;
    flex: none;
    padding: calc(var(--u) * 1px);
    background: #141210;
    box-shadow: 0 0 0 var(--px) var(--pit-lo);
    justify-content: flex-end;
  }
  .odo > span {
    width: calc(var(--u) * 8px);
    margin-right: var(--px);
    padding: calc(var(--u) * 3px) 0;
    text-align: center;
    color: var(--cream-hi);
    background: linear-gradient(
      #3b342c 0 var(--px),
      #312b25 var(--px) calc(var(--px) * 2),
      #26211d calc(var(--px) * 2) calc(100% - var(--px) * 2),
      #151210 calc(100% - var(--px) * 2) calc(100% - var(--px)),
      #0d0b0a calc(100% - var(--px))
    );
  }
  .odo > span:last-child {
    margin-right: 0;
  }
  .odo > span.sep {
    width: calc(var(--u) * 4px);
    background: transparent;
    color: var(--cream-md);
  }
</style>
