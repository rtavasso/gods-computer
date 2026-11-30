// Cooldown's icons: small line drawings, made here (no outside assets).
import type { HeroId, ItemId, Slot } from './data.sim.ts';

const svg = (body: string, color = 'currentColor') => `<svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:${color}">${body}</svg>`;

const ABILITY: Record<HeroId, readonly [string, string, string, string]> = {
  aster: [
    // Starbolt: a star with its trail.
    '<path d="M14 4l1.8 4 4.2.4-3.2 2.9 1 4.2-3.8-2.3-3.8 2.3 1-4.2-3.2-2.9 4.2-.4z"/><path d="M3 14l4-1.5M3 18.5l5-2.5M5 21.5l4-3"/>',
    // Gravity Well: rings closing in.
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="1.6"/>',
    // Phase Step: a blink.
    '<path d="M3 12h2.5M7.5 12h2.5"/><path d="M13 6.5l5.5 5.5-5.5 5.5"/><circle cx="18.5" cy="12" r="1"/>',
    // Supernova: a burst down a line.
    '<circle cx="7" cy="12" r="3"/><path d="M11 12h10M11 9l9-2.5M11 15l9 2.5M7 6V3M7 21v-3M2.5 8L1 6.5M2.5 16L1 17.5"/>',
  ],
  rook: [
    // Cleave: an arc of steel.
    '<path d="M4 17a11 11 0 0 1 16 0"/><path d="M6.5 13.5a7.5 7.5 0 0 1 11 0"/><path d="M12 20V9.5"/>',
    // Brace: a shield.
    '<path d="M12 3l7 3v5.5c0 4.6-3.3 7.8-7 9.5-3.7-1.7-7-4.9-7-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    // Charge: forward, hard.
    '<path d="M4 6l6 6-6 6M11 6l6 6-6 6"/><path d="M20 5v14"/>',
    // Shatter: down from the sky, and the ground breaks.
    '<path d="M12 2v10M8 8.5l4 4 4-4"/><path d="M3 19h18M7 19l-2 3M12 19v3M17 19l2 3"/>',
  ],
};

export function abilityIcon(hero: HeroId, slot: Slot): string {
  return svg(ABILITY[hero][slot]);
}

const ITEM: Record<ItemId | 'tonic', { body: string; color: string }> = {
  whetstone: { body: '<path d="M12 3l6.5 9L12 21l-6.5-9z"/><path d="M12 3v18"/>', color: '#e4b363' },
  focus: { body: '<path d="M12 3l7 4v10l-7 4-7-4V7z"/><path d="M12 8l3.5 2v4L12 16l-3.5-2v-4z"/>', color: '#b99bff' },
  charm: { body: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>', color: '#5fd3b0' },
  buckler: { body: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.6"/>', color: '#b8c2d0' },
  boots: { body: '<path d="M8 3h5v8.5l6 3.2V19H6z"/><path d="M6 15.5h7"/>', color: '#8ad1ff' },
  prism: { body: '<path d="M12 21V10"/><path d="M12 2.5l4.5 4.5-4.5 3.5L7.5 7z"/><path d="M9 21h6"/>', color: '#b99bff' },
  cleaver: { body: '<path d="M7 21l6-12"/><path d="M12.5 10c-4-1-6.5-4.5-5.5-7.5 4.3.2 9 2.6 10 6.3z"/>', color: '#e4b363' },
  bulwark: { body: '<path d="M5 3h14v9.5c0 4.4-3.3 6.8-7 8.5-3.7-1.7-7-4.1-7-8.5z"/><path d="M12 3v18M5 9.5h14"/>', color: '#b8c2d0' },
  tonic: { body: '<path d="M9 3h6M10 3v5.5l-4.6 8.4A2.2 2.2 0 0 0 7.3 20h9.4a2.2 2.2 0 0 0 1.9-3.1L14 8.5V3"/><path d="M7.5 14.5h9"/>', color: '#ff8f9a' },
};

export function itemIcon(id: ItemId | 'tonic'): string {
  const it = ITEM[id];
  return svg(it.body, it.color);
}

export const UI_ICONS = {
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  attack: svg('<path d="M14.5 4.5L20 4l-.5 5.5L9 20l-5-5z"/><path d="M7 13l4 4M4 20l2.5-2.5"/>'),
  farm: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7.5v9M9.5 10a2.5 2 0 0 1 5 0c0 2.5-5 1.5-5 4a2.5 2 0 0 0 5 0"/>'),
  shop: svg('<path d="M4 8h16l-1.5 12h-13z"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/>'),
  recall: svg('<path d="M12 3v9"/><path d="M7.5 6.5a7 7 0 1 0 9 0"/>'),
};

/** A hero's emblem for the select screen: the same shapes the lane draws. */
export function heroEmblem(hero: HeroId): string {
  const glyph =
    hero === 'aster'
      ? '<path d="M32 15l4.6 10.2 11.1 1-8.4 7.5 2.5 10.9L32 39l-9.8 5.6 2.5-10.9-8.4-7.5 11.1-1z" fill="#f4f6fb"/>'
      : '<rect x="21" y="21" width="22" height="22" rx="2" fill="#f4f6fb" transform="rotate(45 32 32)"/><rect x="28" y="28" width="8" height="8" fill="#2f6fdb" transform="rotate(45 32 32)"/>';
  return `<svg class="em" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="#2f6fdb" stroke="#8db8ff" stroke-width="3"/>${glyph}</svg>`;
}
