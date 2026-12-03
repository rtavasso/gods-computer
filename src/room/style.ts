// Which look the cutscene is drawn in (Riley, 3 Dec: "generate multiple
// versions of the cutscene styles for me to see what I like, in addition to
// the pixel art"). 'pixel' is the dithered pixel art; 'paint' is the painted
// variant (paint.ts). ?style=paint or ?style=pixel on any page that shows the
// room picks one and remembers it in the browser; without it, the last one
// picked is used, and the pixel art before anything was picked.

export const STYLES = ['pixel', 'paint'] as const;
export type CutsceneStyle = (typeof STYLES)[number];

export const STYLE_KEY = 'gods-style';

function isStyle(v: string | null | undefined): v is CutsceneStyle {
  return v === 'pixel' || v === 'paint';
}

/** The style a page asked for (`search` is location.search) or remembered; remembers an asked-for one. */
export function chooseStyle(search: string, store: Pick<Storage, 'getItem' | 'setItem'> | null): CutsceneStyle {
  const asked = new URLSearchParams(search).get('style');
  if (isStyle(asked)) {
    try {
      store?.setItem(STYLE_KEY, asked);
    } catch {
      // private mode: the choice lasts for this page only
    }
    return asked;
  }
  let kept: string | null = null;
  try {
    kept = store?.getItem(STYLE_KEY) ?? null;
  } catch {
    kept = null;
  }
  return isStyle(kept) ? kept : 'pixel';
}

/** The style for this page: its ?style=, else the remembered one, else pixel. */
export function pageStyle(): CutsceneStyle {
  let store: Storage | null = null;
  try {
    store = window.localStorage;
  } catch {
    store = null;
  }
  return chooseStyle(location.search, store);
}
