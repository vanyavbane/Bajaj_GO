/* =========================================================================
 * УПРАВЛЕНИЕ: ЭЛЕМЕНТЫ ЭКРАНА
 * -------------------------------------------------------------------------
 * Оверлей наклона, тач-зоны газа и тормоза, кнопка сигнала, кнопки и стик.
 * Элементы статичны (index.html) и ищутся при первом обращении.
 * ========================================================================= */

export interface ControlsDom {
  overlay: HTMLElement;
  zoneGas: HTMLElement;
  zoneBrake: HTMLElement;
  flashBtn: HTMLElement;
  controls: HTMLElement;
  stick: HTMLElement | null;
}

/** Элемент страницы по id; ищется при первом обращении и запоминается. */
function byId(id: string): () => HTMLElement {
  let el: HTMLElement | null = null;
  return () => {
    if (el) return el;
    const found = document.getElementById(id);
    if (!found) throw new Error(`Нет элемента #${id}`);
    el = found;
    return found;
  };
}

const overlay = byId('tilt-overlay');
const zoneGas = byId('tilt-zone-gas');
const zoneBrake = byId('tilt-zone-brake');
const flashBtn = byId('btn-flash-tilt');
const controls = byId('controls');

export const dom: ControlsDom = {
  get overlay() {
    return overlay();
  },
  get zoneGas() {
    return zoneGas();
  },
  get zoneBrake() {
    return zoneBrake();
  },
  get flashBtn() {
    return flashBtn();
  },
  get controls() {
    return controls();
  },
  get stick() {
    return document.getElementById('stick');
  },
};
