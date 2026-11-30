// Tickworld's view (placeholder while the renderer is built).
import type { UniverseView, ViewApi } from '../view.ts';

export default function createView(): UniverseView {
  let el: HTMLElement | null = null;
  return {
    mount(host: HTMLElement, _api: ViewApi) {
      el = document.createElement('div');
      el.textContent = 'Tickworld';
      host.appendChild(el);
    },
    unmount() {
      el?.remove();
      el = null;
    },
  };
}
