// smoke: настройки. Проверяем реальные вкладки и ползунки React UI.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function settings(t) {
  const { B, G, issues, sleep, step } = t;
  const open = async (selector) => {
    const el = document.querySelector(selector);
    if (!el) return issues.push('настройки: нет ' + selector);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await sleep(80);
  };
  const state = () =>
    JSON.stringify([G.graphics, B.saved().bodycam, B.saved().visual, B.saved().sound, B.saved().assist]);
  const changeSlider = async (slider, changed) => {
    const name = slider.getAttribute('aria-label') || 'без названия';
    const before = changed();
    const value = Number(slider.getAttribute('aria-valuenow'));
    const max = Number(slider.getAttribute('aria-valuemax'));
    const key = value < max ? 'ArrowRight' : 'ArrowLeft';
    slider.focus();
    slider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await sleep(30);
    if (changed() === before) issues.push(`настройки: ползунок «${name}» ничего не меняет`);
    slider.dispatchEvent(
      new KeyboardEvent('keydown', { key: key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight', bubbles: true })
    );
    await sleep(20);
  };

  B.renderMainMenu();
  await open('#mm-settings');
  for (const tab of ['graphics', 'lighting', 'camera', 'controls', 'sound']) {
    step('настройки: ' + tab);
    await open(`#overlay [role="tab"][data-smoke-tab="${tab}"]`);
    const activeTab = document.querySelector(`#overlay [role="tab"][data-smoke-tab="${tab}"]`);
    if (activeTab?.getAttribute('data-state') !== 'active') issues.push('настройки: не открылась вкладка ' + tab);
    const panel = document.querySelector('#overlay [role="tabpanel"][data-state="active"]');
    if (!panel) issues.push('настройки: нет активной панели ' + tab);
    const sliders = panel?.querySelectorAll('[role="slider"]') ?? [];
    if (tab === 'sound' && sliders.length !== 6) issues.push('настройки: ползунков звука ' + sliders.length);
    for (const slider of sliders) await changeSlider(slider, state);
  }
  await open('#overlay header button[aria-label]');
  if (G.currentScreen !== 'main') issues.push('настройки: «Назад» оставил на экране ' + G.currentScreen);

  step('настройки: камера');
  await open('#mm-cam-settings');
  const cam = [...document.querySelectorAll('#overlay [role="slider"]')];
  if (cam.length !== 2) issues.push('камера: ползунков ' + cam.length);
  for (const slider of cam) await changeSlider(slider, () => slider.getAttribute('aria-valuenow'));
  await open('#overlay header button[aria-label]');
  if (G.currentScreen !== 'main') issues.push('камера: «Назад» оставил на экране ' + G.currentScreen);
}
