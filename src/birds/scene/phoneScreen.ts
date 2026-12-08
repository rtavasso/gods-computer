// What the phone's screen shows while it's down or close: the phone (step 6:
// a home screen with Avian and, once installed, Perchance; src/birds/phone)
// when it's there, else the Avian app on its own as before. One face for
// game.ts either way: the canvas that is the screen's texture, the taps in,
// and each app's actions out, routed to the loop (Avian's to act(),
// Perchance's to perchanceAct()). The Avian app inside stays reachable for
// the dev tools and tests (window.__birds.app).
import type { PerchanceAction, PerchanceModel, PhoneAppId, PhoneOs, PhoneOsOptions } from '../contract.ts';
import type { AvianAction, AvianModel, ImageSource } from '../avian/model.ts';
import { createAvianApp, type AvianApp, type HitTarget } from '../avian/app.ts';

export type PhoneOsFactory = (opts: PhoneOsOptions) => PhoneOs;

export interface PhoneScreen {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  /** The Avian app (inside the phone, or on its own). */
  readonly avian: AvianApp;
  /** The phone with its home screen, when it has landed. */
  readonly os: PhoneOs | null;
  setActive(active: boolean): void;
  pointerDown(x: number, y: number): void;
  pointerMove(x: number, y: number): void;
  pointerUp(x: number, y: number): void;
  wheel(dy: number): void;
  /** Feed the models; true if the screen redrew. Perchance's model is only asked for when the phone has it. */
  update(avian: AvianModel, perchance: () => PerchanceModel, dt: number): boolean;
  /** What the taps asked for since the last call, per app. */
  takeActions(): { avian: AvianAction[]; perchance: PerchanceAction[] };
  /** Show the home screen or an app (dev URLs); the Avian app alone ignores all but 'avian'. */
  open(app: PhoneAppId): void;
  /** Samples: that screen now, with no banner from the jump between states. */
  show(app: PhoneAppId): void;
  hitTargets(): HitTarget[];
}

export interface PhoneScreenOptions {
  images: ImageSource;
  scale?: number;
  /** The phone's maker (src/birds/phone createPhoneOs), or null before it lands. */
  factory?: PhoneOsFactory | null;
  /** Called once if the phone's maker throws (the Avian app stands in). */
  warn?(msg: string): void;
}

export function createPhoneScreen(opts: PhoneScreenOptions): PhoneScreen {
  const scale = opts.scale ?? 2;
  let os: PhoneOs | null = null;
  if (opts.factory) {
    try {
      os = opts.factory({ images: opts.images, scale });
    } catch (e) {
      (opts.warn ?? ((m: string) => console.warn(m)))(`[birds] the phone's home screen failed to start (${String(e)}): Avian stands in`);
      os = null;
    }
  }
  if (os) {
    const phone = os;
    return {
      canvas: phone.canvas,
      avian: phone.avian,
      os: phone,
      setActive: (a) => phone.setActive(a),
      pointerDown: (x, y) => phone.pointerDown(x, y),
      pointerMove: (x, y) => phone.pointerMove(x, y),
      pointerUp: (x, y) => phone.pointerUp(x, y),
      wheel: (dy) => phone.wheel(dy),
      update: (avian, perchance, dt) => phone.update({ avian, perchance: perchance() }, dt),
      takeActions: () => {
        const a = phone.takeActions();
        return { avian: a.avian ?? [], perchance: a.perchance ?? [] };
      },
      open: (app) => phone.open(app),
      show: (app) => (phone.show ? phone.show(app) : phone.open(app)),
      hitTargets: () => phone.hitTargets(),
    };
  }
  const app = createAvianApp({ images: opts.images, scale });
  return {
    canvas: app.canvas,
    avian: app,
    os: null,
    setActive: (a) => app.setActive(a),
    pointerDown: (x, y) => app.pointerDown(x, y),
    pointerMove: (x, y) => app.pointerMove(x, y),
    pointerUp: (x, y) => app.pointerUp(x, y),
    wheel: (dy) => app.wheel(dy),
    update: (avian, _perchance, dt) => app.update(avian, dt),
    takeActions: () => ({ avian: app.takeActions(), perchance: [] }),
    open: () => undefined,
    show: () => undefined,
    hitTargets: () => app.hitTargets(),
  };
}
