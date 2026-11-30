// A tooltip in the computer's own lettering (Riley: "helpful tooltips on
// hover"), not the browser's. `use:tip={'What this is'}` shows it after a
// short hover with a mouse, or while a key has keyboard focus; touch never
// shows it, since a tap is a press. It is placed under the element (above,
// if there is no room) and kept inside the window.

const DELAY_MS = 280;

let shared: HTMLDivElement | null = null;
let owner: HTMLElement | null = null;

function show(node: HTMLElement, text: string): void {
  const root = (node.closest('.gc') as HTMLElement | null) ?? document.body;
  if (!shared || !shared.isConnected || shared.parentElement !== root) {
    shared?.remove();
    shared = document.createElement('div');
    shared.className = 'tip';
    shared.id = 'gc-tip';
    shared.setAttribute('role', 'tooltip');
    root.appendChild(shared);
  }
  owner = node;
  shared.textContent = text;
  shared.style.visibility = 'hidden';
  shared.style.left = '0px';
  shared.style.top = '0px';
  shared.hidden = false;
  const r = node.getBoundingClientRect();
  const t = shared.getBoundingClientRect();
  const gap = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = r.left + r.width / 2 - t.width / 2;
  left = Math.max(4, Math.min(vw - t.width - 4, left));
  let top = r.bottom + gap;
  if (top + t.height > vh - 4) top = Math.max(4, r.top - gap - t.height);
  shared.style.left = `${Math.round(left)}px`;
  shared.style.top = `${Math.round(top)}px`;
  shared.style.visibility = '';
  node.setAttribute('aria-describedby', 'gc-tip');
}

function hide(node: HTMLElement): void {
  if (owner !== node) return;
  owner = null;
  node.removeAttribute('aria-describedby');
  if (shared) shared.hidden = true;
}

export function tip(node: HTMLElement, text: string | null | undefined) {
  let current = text ?? '';
  let timer = 0;
  const enter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !current) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => show(node, current), DELAY_MS);
  };
  const leave = () => {
    window.clearTimeout(timer);
    hide(node);
  };
  const focus = () => {
    if (current && node.matches(':focus-visible')) show(node, current);
  };
  node.addEventListener('pointerenter', enter);
  node.addEventListener('pointerleave', leave);
  node.addEventListener('pointerdown', leave);
  node.addEventListener('focus', focus);
  node.addEventListener('blur', leave);
  return {
    update(next: string | null | undefined) {
      current = next ?? '';
      if (owner === node) {
        if (current && shared) shared.textContent = current;
        else hide(node);
      }
    },
    destroy() {
      leave();
      node.removeEventListener('pointerenter', enter);
      node.removeEventListener('pointerleave', leave);
      node.removeEventListener('pointerdown', leave);
      node.removeEventListener('focus', focus);
      node.removeEventListener('blur', leave);
    },
  };
}
