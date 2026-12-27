// smoke: настройки. Каждый ползунок меняет игру, а «Назад» возвращает туда, откуда пришли.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function settings(t) {
  const { B, G, issues, sleep, step } = t;
  const open = async (selector) => {
    const el = document.querySelector(selector);
    if (!el) return issues.push('настройки: нет ' + selector);
    // Не click(): у wa-button он работает только после первой отрисовки.
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await sleep(60);
  };
  const state = () =>
    JSON.stringify([G.graphics, B.saved().bodycam, B.saved().visual, B.saved().sound, B.saved().assist]);
  /** Двигает ползунок, как игрок, и ставит обратно. */
  const drag = async (slider, changed) => {
    const name = slider.getAttribute('aria-label');
    await slider.updateComplete;
    const home = slider.value;
    const before = changed();
    slider.value = home === slider.max ? slider.min : slider.max;
    slider.dispatchEvent(new InputEvent('input', { bubbles: true }));
    if (changed() === before) issues.push(`настройки: ползунок «${name}» ничего не меняет`);
    slider.value = home;
    slider.dispatchEvent(new InputEvent('input', { bubbles: true }));
  };

  B.renderMainMenu();
  await open('#mm-settings');
  for (const tab of ['graphics', 'lighting', 'camera', 'controls', 'sound']) {
    step('настройки: ' + tab);
    await open(`#overlay wa-tab[data-tab="${tab}"]`);
    const panel = document.querySelector(`#overlay wa-tab-panel[name="${tab}"]`);
    if (!panel?.hasAttribute('active')) issues.push('настройки: не открылась вкладка ' + tab);
    const sliders = panel?.querySelectorAll('wa-slider') ?? [];
    if (tab === 'sound' && sliders.length !== 6) issues.push('настройки: ползунков звука ' + sliders.length);
    for (const slider of sliders) await drag(slider, state);
  }
  await open('#overlay .ds-back');
  if (G.currentScreen !== 'main') issues.push('настройки: «Назад» оставил на экране ' + G.currentScreen);

  step('настройки: камера');
  await open('#mm-cam-settings');
  const cam = document.querySelectorAll('#overlay wa-slider');
  if (cam.length !== 2) issues.push('камера: ползунков ' + cam.length);
  for (const slider of cam) {
    await drag(slider, () => slider.closest('.ds-slider').querySelector('.ds-slider-value').textContent);
  }
  await open('#overlay .ds-back');
  if (G.currentScreen !== 'main') issues.push('камера: «Назад» оставил на экране ' + G.currentScreen);
}
