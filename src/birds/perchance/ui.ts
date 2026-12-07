// Perchance's own UI state and the pieces its screens are built from: laid-out
// nodes with draw functions and hit areas (like Avian's), the environment a
// screen is built in, and the bet slip's selection.

import type { G } from '../avian/draw.ts';
import type { ImageSource } from '../avian/model.ts';
import type { TextKit } from '../avian/text.ts';
import type { Anim } from '../avian/ui.ts';
import type { PerchanceAction, PerchanceModel } from '../contract.ts';

export type PTab = 'cams' | 'bets';
export const P_TABS: readonly PTab[] = ['cams', 'bets'];

/** A screen pushed over a tab's root: one cam's page. */
export interface PSub {
  kind: 'cam';
  camId: string;
}

/** The open bet slip: a pick and the chosen stake. */
export interface Slip {
  marketId: string;
  outcomeId: string;
  stake: number | null;
}

export interface PToast {
  head: string;
  sub: string;
  tone: 'won' | 'lost' | 'info';
  at: number;
  /** Tapping it opens this tab. */
  target?: PTab;
}

export interface PUi {
  tab: PTab;
  stack: Record<PTab, PSub[]>;
  sheet: Slip | null;
  toast: PToast | null;
  /** The stake last bet, offered first next time (if it's still on offer). */
  lastStake: number | null;
}

export function newPUi(): PUi {
  return { tab: 'cams', stack: { cams: [], bets: [] }, sheet: null, toast: null, lastStake: null };
}

export interface PHit {
  id: string;
  action?: PerchanceAction;
  run?: () => void;
  press?: 'scale' | 'fade' | 'none';
  r?: number;
  disabled?: boolean;
}

export interface PNode {
  x: number;
  y: number;
  w: number;
  h: number;
  draw?: (g: G, pressed: boolean) => void;
  hit?: PHit;
}

export interface PScreen {
  key: string;
  height: number;
  nodes: PNode[];
  /** Header title; null shows the wordmark. */
  title: string | null;
  back?: boolean;
}

export interface PEnv {
  model: PerchanceModel;
  ui: PUi;
  text: TextKit;
  anim: Anim;
  images: ImageSource;
  width: number;
  viewportH: number;
  emit(a: PerchanceAction): void;
  push(sub: PSub): void;
  back(): void;
  go(tab: PTab): void;
  invalidate(): void;
  toast(head: string, sub: string, tone: PToast['tone'], target?: PTab): void;
  openSlip(marketId: string, outcomeId: string): void;
}
