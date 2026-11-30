<script lang="ts">
  // One piece of pixel art: drawn at 1x into a small canvas and shown at the
  // screen's pixel scale (--u) with crisp, square pixels. With `key`, it is
  // drawn again only when the key changes; without, whenever what `draw`
  // reads changes.
  import { untrack } from 'svelte';
  import { pxCanvas, type Px } from './kit.ts';

  let {
    w,
    h,
    draw,
    key = undefined,
    label = undefined,
  }: {
    w: number;
    h: number;
    draw: (p: Px) => void;
    key?: string;
    /** Spoken name; without one the art is decoration. */
    label?: string;
  } = $props();

  let canvas: HTMLCanvasElement;

  $effect(() => {
    if (key !== undefined) {
      void key;
      void w;
      void h;
      untrack(() => {
        const p = pxCanvas(canvas, w, h);
        if (p) draw(p);
      });
      return;
    }
    const p = pxCanvas(canvas, w, h);
    if (p) draw(p);
  });
</script>

<canvas
  bind:this={canvas}
  class="sprite"
  style:width={`calc(var(--u) * ${w}px)`}
  style:height={`calc(var(--u) * ${h}px)`}
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
></canvas>

<style>
  .sprite {
    display: block;
    flex: none;
    image-rendering: pixelated;
    image-rendering: crisp-edges;
  }
</style>
