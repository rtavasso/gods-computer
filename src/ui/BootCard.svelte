<script lang="ts">
  // The empty bay on first boot: a blank cartridge and the one thing to do,
  // build the machine's FLOPS up to the first universe's requirement (D-042).
  import { format } from '../core/bignum.ts';
  import { flops, writeCheck } from '../core/engine.ts';
  import { UNIVERSES } from '../core/registry.ts';
  import { cartridge } from './px/art.ts';
  import Sprite from './px/Sprite.svelte';
  import type { Game } from './game.svelte.ts';

  let { game, compact = false }: { game: Game; compact?: boolean } = $props();

  // The first universe is written from here; the rest from the corkboard.
  const boot = $derived.by(() => {
    void game.frame;
    const first = UNIVERSES[0]!;
    const need = writeCheck(game.state, first.id).flops;
    const have = flops(game.state);
    return {
      need: format(need),
      have: format(Math.floor(Math.min(have, need))),
      pct: Math.min(100, need > 0 ? (have / need) * 100 : 100),
      can: writeCheck(game.state, first.id).ok,
      id: first.id,
      file: first.file,
    };
  });
</script>

<section class="boot" aria-label="Universe" data-testid="boot">
  <Sprite
    w={compact ? 60 : 86}
    h={compact ? 70 : 96}
    key={`blank-${compact}`}
    draw={(p) => cartridge(p, 0, 0, 'blank', '', compact ? { w: 60, h: 70, labelH: 38, name: false, blank: true } : { blank: true, name: false })}
  />
  <div class="words">
    <p class="prompt">$ ls ~/universes<br /><span class="faint">(empty)</span></p>
    <h1 class="head">Nothing exists yet.</h1>
    <p>God's computer is on, and its FLOPS mine cycles. Build it up on the machine: {boot.file} needs {boot.need} FLOPS to run.</p>
    <div class="bar" role="progressbar" aria-label={`FLOPS toward ${boot.file}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(boot.pct)}>
      <i style:width={`${boot.pct}%`}></i>
    </div>
    <p>{boot.have} / {boot.need} FLOPS</p>
    <button class="key gold write" type="button" disabled={!boot.can} onclick={() => game.act({ type: 'write', universe: boot.id })}>
      Write {boot.file} <span class="cost">{boot.need} FLOPS</span>
    </button>
  </div>
</section>

<style>
  .boot {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 12px);
    padding: calc(var(--u) * 10px);
    color: var(--cream-hi);
  }
  .words {
    display: grid;
    gap: calc(var(--u) * 5px);
    justify-items: start;
    max-width: calc(var(--u) * 260px);
  }
  .prompt {
    color: #7dff9a;
  }
  .faint {
    color: #c8bba0;
  }
  h1 {
    color: var(--gold);
  }
  .bar {
    width: 100%;
    height: calc(var(--u) * 5px);
    background: #141210;
    box-shadow: 0 0 0 var(--px) #5a4c3a;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--gold);
  }
  .write {
    margin-top: calc(var(--u) * 3px);
  }
  .cost {
    margin-left: calc(var(--u) * 4px);
  }
  :global(.gc.phone) .boot {
    flex-direction: column;
    align-items: flex-start;
  }
</style>
