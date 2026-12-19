/* =========================================================================
 * УПРАВЛЕНИЕ: ЭЛЕМЕНТЫ ЭКРАНА
 * -------------------------------------------------------------------------
 * Оверлей наклона, тач-зоны газа и тормоза, кнопка сигнала, кнопки и стик.
 * Заполняет initControls.
 * ========================================================================= */

export interface ControlsDom {
  overlay: HTMLElement;
  zoneGas: HTMLElement;
  zoneBrake: HTMLElement;
  flashBtn: HTMLElement;
  controls: HTMLElement;
  stick: HTMLElement | null;
}

export const dom: ControlsDom = {
  overlay: null as unknown as HTMLElement,
  zoneGas: null as unknown as HTMLElement,
  zoneBrake: null as unknown as HTMLElement,
  flashBtn: null as unknown as HTMLElement,
  controls: null as unknown as HTMLElement,
  stick: null,
};
