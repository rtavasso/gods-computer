<script lang="ts">
  // One pinned card: an upgrade, an install, a part or the mirror, with its
  // one button. Shared by the computer's board and each universe's screen.
  import { icon, pin } from '../px/art.ts';
  import Sprite from '../px/Sprite.svelte';
  import type { Game } from '../game.svelte.ts';
  import Stepper from '../controls/Stepper.svelte';
  import Toggle from '../controls/Toggle.svelte';
  import type { Card } from './board.ts';
  import { tip } from './tip.ts';

  let { game, card, onmirror = () => {} }: { game: Game; card: Card; onmirror?: () => void } = $props();

  /** A refactor waits for a second press. */
  let confirming = $state(false);

  function act(): void {
    switch (card.kind) {
      case 'constant':
        game.act({ type: 'buyConstant', universe: card.universe!, constant: card.constant! });
        return;
      case 'automator':
        return;
      case 'prayer':
        game.act({ type: 'answer', n: card.n! });
        return;
      case 'refactor':
        if (!confirming) {
          confirming = true;
          return;
        }
        confirming = false;
        game.act({ type: 'refactor', universe: card.universe! });
        return;
      case 'expose':
        game.act({ type: 'expose', universe: card.universe! });
        return;
      case 'hardware':
        game.act({ type: 'buyUpgrade', id: card.upgrade! });
        return;
      case 'part':
        game.act({ type: 'buyPart', id: card.part! });
        return;
      case 'widen':
        game.act({ type: 'widen', universe: card.universe! });
        return;
      case 'reflect':
        onmirror();
        return;
    }
  }
</script>

<article class="card" class:ready={card.badge === 'READY'} class:dim={card.dim} data-card={card.key} data-testid={card.constant ? `const-${card.constant}` : undefined}>
  <span class="pin" aria-hidden="true"><Sprite w={6} h={6} key={card.color} draw={(p) => pin(p, 3, 3, card.color)} /></span>
  <Sprite w={16} h={16} key={`${card.icon}-${card.color}`} draw={(p) => icon(p, 0, 0, card.icon, card.color)} />
  <div class="body">
    <div class="top">
      <h4 use:tip={card.tip} class:has-tip={!!card.tip}>{card.title}</h4>
      {#if card.badge}<span class="badge" class:on={card.badge === 'ON'}>{card.badge}</span>{/if}
    </div>
    <p class="sub">{card.sub}</p>
    {#if card.define}
      <p class="define" class:unstable={card.define.unstable}><span class="kw">#define</span> {card.define.name} <span class="num">{card.define.value}</span></p>
    {/if}
    {#if card.dial}
      <div class="dial" use:tip={'The level it runs at, of the levels bought. Lower it if a higher level hurts.'}>
        <span class="dim">runs at</span>
        <Stepper
          label={card.title}
          value={card.dial.setting}
          min={0}
          max={card.dial.level}
          format={(v) => `lv ${v}/${card.dial!.level}`}
          onchange={(v) => game.act({ type: 'setConstant', universe: card.universe!, constant: card.constant!, setting: v })}
        />
      </div>
    {/if}
    {#if card.toggle}
      <div class="acts">
        <Toggle label={card.toggle.label} on={card.toggle.on} onchange={(v) => game.act({ type: 'setAutomator', id: card.automator!, on: v })} />
      </div>
    {/if}
    {#if card.action}
      {#if card.kind === 'refactor' && confirming}
        <p class="warn">It starts over from nothing, with its constants reset. It keeps what God learned: ×1.25 output for each refactor.</p>
      {/if}
      <div class="acts">
        <button
          class="key"
          class:gold={card.action.enabled && card.kind !== 'hardware' && !(card.kind === 'reflect' && card.badge !== 'READY')}
          data-act={card.kind}
          type="button"
          disabled={!card.action.enabled}
          use:tip={card.action.tip}
          onclick={act}
        >
          {card.kind === 'refactor' && confirming ? 'Refactor now' : card.action.label}
        </button>
        {#if card.kind === 'refactor' && confirming}
          <button class="key" type="button" onclick={() => (confirming = false)}>Cancel</button>
        {/if}
      </div>
    {/if}
    {#if card.progress}
      <div class="meter">
        <span class="bar" role="progressbar" aria-label={`${card.title}: ${card.progress.text}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(card.progress.at * 100)}>
          <i style:width={`${card.progress.at * 100}%`} style:background={card.color}></i>
        </span>
        <span class="num">{card.progress.text}</span>
      </div>
    {/if}
    {#if card.note}<p class="dim">{card.note}</p>{/if}
  </div>
</article>

<style>
  .card {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: calc(var(--u) * 6px);
    padding: calc(var(--u) * 6px) calc(var(--u) * 6px) calc(var(--u) * 6px) calc(var(--u) * 5px);
    background: #ece5d4;
    box-shadow: calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
  }
  .card.ready {
    background: var(--paper);
    box-shadow:
      0 0 0 var(--px) var(--gold),
      calc(var(--px) * 2) calc(var(--px) * 2) 0 #8a6a3e;
  }
  .card.dim {
    background: #e2d9c4;
  }
  .pin {
    position: absolute;
    top: calc(var(--u) * -3px);
    left: 50%;
    transform: translateX(-50%);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: calc(var(--u) * 2px);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: calc(var(--u) * 4px);
  }
  h4 {
    margin: 0;
    font: inherit;
  }
  h4.has-tip {
    cursor: help;
    text-decoration: underline dotted;
    text-underline-offset: calc(var(--u) * 2px);
  }
  .sub {
    color: var(--ink2);
  }
  .warn {
    color: #7a2620;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--u) * 5px);
    margin-top: calc(var(--u) * 3px);
  }
  .meter {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 5px);
    margin-top: calc(var(--u) * 3px);
  }
  .bar {
    flex: 1;
    height: calc(var(--u) * 5px);
    background: #c8bba0;
  }
  .bar i {
    display: block;
    height: 100%;
  }
  .num {
    white-space: nowrap;
  }
  .define {
    font-family: var(--mono);
    color: var(--ink);
  }
  .define .kw {
    color: #7a4a0a;
  }
  .define.unstable .num {
    color: #9e2a24;
  }
  .dial {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 4px);
    margin-top: calc(var(--u) * 2px);
  }
</style>
