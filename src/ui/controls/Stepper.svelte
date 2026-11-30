<script lang="ts">
  // The game's own number control (taste.md, 2026-11-30: no native browser
  // sliders or number boxes in anything a player sees). Lower and raise
  // buttons around a readout; hold a button to keep stepping. Styling comes
  // from theme.css so the chosen identity replaces it in one place.
  let {
    label,
    value = $bindable(),
    min,
    max,
    step = 1,
    format = (v: number) => String(v),
    onchange,
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    format?: (v: number) => string;
    onchange?: (v: number) => void;
  } = $props();

  const decimals = $derived((String(step).split('.')[1] ?? '').length);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;

  function nudge(dir: 1 | -1): boolean {
    const raw = Math.round((value + dir * step) / step) * step;
    const next = Math.min(max, Math.max(min, Number(raw.toFixed(decimals))));
    if (next === value) return false;
    value = next;
    onchange?.(next);
    return true;
  }

  function hold(dir: 1 | -1) {
    stop();
    held = false;
    const repeat = (delay: number) => {
      timer = setTimeout(() => {
        held = true;
        if (nudge(dir)) repeat(60);
      }, delay);
    };
    repeat(400);
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function tap(dir: 1 | -1) {
    // A hold already stepped; the click that ends it doesn't step again.
    if (held) {
      held = false;
      return;
    }
    nudge(dir);
  }
</script>

<span class="gc-stepper" role="group" aria-label={label}>
  <button
    class="gc-step"
    type="button"
    aria-label={`Lower ${label}`}
    disabled={value <= min}
    onclick={() => tap(-1)}
    onpointerdown={() => hold(-1)}
    onpointerup={stop}
    onpointerleave={stop}
    onpointercancel={stop}>−</button>
  <output class="gc-readout num" aria-live="off">{format(value)}</output>
  <button
    class="gc-step"
    type="button"
    aria-label={`Raise ${label}`}
    disabled={value >= max}
    onclick={() => tap(1)}
    onpointerdown={() => hold(1)}
    onpointerup={stop}
    onpointerleave={stop}
    onpointercancel={stop}>+</button>
</span>
