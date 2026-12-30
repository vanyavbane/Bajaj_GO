/* =========================================================================
 * REACT SCREEN HOST
 * -------------------------------------------------------------------------
 * Монтирует React + shadcn/ui экраны в #overlay синхронно (flushSync),
 * чтобы переходы screenTransition.ts видели свежий DOM в том же кадре,
 * и чисто размонтирует их при переключении на старые Lit-экраны или в заезд.
 * ========================================================================= */
import './theme.css';
import type * as React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

export function mountReactScreen(overlay: HTMLElement, element: React.ReactNode): void {
  if (!host || host.parentElement !== overlay) {
    unmountReactScreen();
    host = document.createElement('div');
    host.id = 'react-screen-root';
    host.style.width = '100%';
    host.style.height = '100%';
    overlay.appendChild(host);
    root = createRoot(host);
  }
  const activeRoot = root;
  if (!activeRoot) return;
  flushSync(() => {
    activeRoot.render(element);
  });
}

export function unmountReactScreen(): void {
  if (root) {
    const prevRoot = root;
    root = null;
    flushSync(() => {
      prevRoot.unmount();
    });
  }
  if (host) {
    host.remove();
    host = null;
  }
}
