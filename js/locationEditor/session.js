/** Вход в редактор и выход: прячет игровой интерфейс и вешает слушатели. */
import { G } from '../state.js';

export function attachSession(ed) {
  function hideHostUi() {
    ed.hiddenUi = [];
    const ids = ['overlay', 'hud', 'debug-dock', 'tilt-overlay', 'controls', 'jump-live', 'badge-beam', 'badge-oncoming'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      ed.hiddenUi.push({ el, display: el.style.display, hidden: el.hidden });
      el.style.display = 'none';
    }
  }

  function restoreHostUi() {
    for (const rec of ed.hiddenUi) {
      rec.el.style.display = rec.display;
      if (rec.hidden !== undefined) rec.el.hidden = rec.hidden;
    }
    ed.hiddenUi = [];
  }

  function closeEditor() {
    if (!ed.active) return;
    ed.active = false; G.locationEditorActive = false;
    ed.dragging = false; ed.dragLast = null;
    ed.moveDragging = false; ed.rotateDragging = false; ed.scaleDragging = false; ed.transformDrag = null; ed.sceneDrag = null; ed.keys = {};
    window.removeEventListener('wheel', ed.onWheel);
    window.removeEventListener('pointerdown', ed.onPointerDown);
    window.removeEventListener('pointermove', ed.onPointerMove);
    window.removeEventListener('pointerup', ed.onPointerUp);
    window.removeEventListener('keydown', ed.onKeyDown);
    window.removeEventListener('keyup', ed.onKeyUp);
    ed.disposeSelectionHelpers();
    if (ed.rootEl) { ed.rootEl.remove(); ed.rootEl = null; }
    G.renderer.domElement.style.cursor = 'default';
    ed.restoreHostUi();
  }

  function openEditor() {
    if (ed.active) { ed.renderUI(); return; }
    ed.active = true; G.locationEditorActive = true;
    ed.teleportToPlayer(); ed.updateEditorCam();
    ed.rootEl = document.createElement('div'); ed.rootEl.className = 'le-root'; document.body.appendChild(ed.rootEl);
    ed.hideHostUi();
    window.addEventListener('wheel', ed.onWheel, { passive: false });
    window.addEventListener('pointerdown', ed.onPointerDown);
    window.addEventListener('pointermove', ed.onPointerMove);
    window.addEventListener('pointerup', ed.onPointerUp);
    window.addEventListener('keydown', ed.onKeyDown);
    window.addEventListener('keyup', ed.onKeyUp);
    ed.renderUI();
  }

  ed.hideHostUi = hideHostUi;
  ed.restoreHostUi = restoreHostUi;
  ed.closeEditor = closeEditor;
  ed.openEditor = openEditor;
}
