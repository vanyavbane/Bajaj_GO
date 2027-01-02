// smoke: экраны и кошелёк. Escape ведёт туда же, куда «Назад», а оплата сразу попадает в сохранение.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function screens(t) {
  const { B, G, issues, play, sleep, step } = t;
  const click = async (el, name) => {
    if (!el) return issues.push('экраны: нет кнопки ' + name);
    // Не click(): у wa-button он работает только после первой отрисовки.
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await sleep(60);
  };
  const byText = (text) =>
    [...document.querySelectorAll('#overlay wa-button, #overlay button')].find((el) => el.textContent.includes(text));
  const pressEscape = () => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
  const expect = (screen, after) => {
    if (G.currentScreen !== screen) issues.push(`экраны: ${after} — открыт ${G.currentScreen}, а не ${screen}`);
  };

  step('экраны: Escape из меню');
  B.renderMainMenu();
  const pages = [
    ['#mm-change-bike', 'garage'],
    ['#mm-outfit', 'outfit'],
    ['#mm-achievements', 'achievements'],
    ['[data-smoke="season-pass"]', 'seasonPass'],
    ['#mm-cam-settings', 'camsettings'],
    ['#mm-settings', 'settings'],
  ];
  for (const [selector, screen] of pages) {
    const target =
      selector === '[data-smoke="season-pass"]'
        ? ([...document.querySelectorAll('#overlay ' + selector)].find((el) => el.getClientRects().length > 0) ??
          document.querySelector('#overlay ' + selector))
        : document.querySelector('#overlay ' + selector);
    await click(target, selector);
    expect(screen, 'нажатие ' + selector);
    pressEscape();
    expect('main', 'Escape на ' + screen);
  }

  step('экраны: Escape из паузы');
  G.fuelM = 25000;
  B.startGame();
  await play(300);
  pressEscape();
  expect('pause', 'Escape в заезде');
  await click(byText('Настройки'), 'Настройки');
  expect('settings', 'настройки из паузы');
  pressEscape();
  expect('pause', 'Escape в настройках из паузы');
  pressEscape();
  expect('playing', 'Escape на паузе');
  if (G.paused) issues.push('экраны: заезд остался на паузе');

  step('кошелёк: заправка');
  G.bankPoints = 1000;
  G.fuelM = 100;
  B.openStop('fuel');
  await click(byText('Залить полный бак'), 'Залить полный бак');
  const saved = Number(localStorage.getItem('bajajGO_bank'));
  if (G.bankPoints >= 1000) issues.push('кошелёк: заправка бесплатная');
  if (saved !== G.bankPoints) issues.push(`кошелёк: на балансе ${G.bankPoints}, в сохранении ${saved}`);
  pressEscape();
  expect('playing', 'Escape на заправке');

  step('экраны: пустой бак');
  G.fuelM = 0;
  G.limpMode = false;
  G.speed = 40;
  await play(300);
  expect('modal', 'пустой бак');
  pressEscape();
  expect('modal', 'Escape на пустом баке');
  B.closeOverlayToGame();
  G.fuelM = 25000;
  B.renderMainMenu();
}
