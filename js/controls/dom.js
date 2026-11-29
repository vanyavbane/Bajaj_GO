/* =========================================================================
 * УПРАВЛЕНИЕ: ЭЛЕМЕНТЫ ЭКРАНА
 * -------------------------------------------------------------------------
 * Оверлей наклона, тач-зоны газа и тормоза, кнопка сигнала, кнопки и стик.
 * Заполняет initControls.
 * ========================================================================= */

export const dom = {
  /** @type {HTMLElement} */ overlay: null,
  /** @type {HTMLElement} */ zoneGas: null,
  /** @type {HTMLElement} */ zoneBrake: null,
  /** @type {HTMLElement} */ flashBtn: null,
  /** @type {HTMLElement} */ controls: null,
  /** @type {HTMLElement | null} */ stick: null,
};
