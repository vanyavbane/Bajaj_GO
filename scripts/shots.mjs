// Снимки всех экранов интерфейса: главное меню, магазин, настройки, экипировка,
// достижения, HUD заезда (кокпит, третье лицо, джойстик), пауза, меню остановки, пустой бак, авария.
// На компьютере (1280×800) и на телефоне: портрет 390×844 и ландшафт 844×390. Для сравнения
// «до и после» правок интерфейса: глазами, файлы — в папке из аргумента.
// BAJAJ_LOCALE=de снимает на другом языке и пишет, какие надписи остались русскими.
//
// Запуск: npm run shots -- <папка> [экраны через пробел, по умолчанию все]   (сам собирает игру; BAJAJ_BUILT=1 — без сборки)
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ensureBuilt, openGame, root } from './headless.mjs';

const out = resolve(process.argv[2] || join(root, 'shots'));
await mkdir(out, { recursive: true });
ensureBuilt();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800, mobile: false, scale: 1 },
  { name: 'phone', width: 390, height: 844, mobile: true, scale: 2 },
  { name: 'landscape', width: 844, height: 390, mobile: true, scale: 2 },
];

/** Экран: что сделать в странице, чтобы он открылся. Перед каждым — главное меню. */
const SCREENS = [
  ['menu', ``],
  ['shop', `document.getElementById('mm-change-bike').click();`],
  ['settings', `document.getElementById('mm-settings').click();`],
  ['outfit', `document.getElementById('mm-outfit').click();`],
  ['achievements', `document.getElementById('mm-achievements').click();`],
  ['hud', `G.fuelM = 25000; B.startGame(); B.setKeys({ gas: true }); G.speed = 60; B.fastForward(2);`],
  [
    'hud-third',
    `G.fuelM = 25000; G.cameraMode = 'third'; B.startGame(); B.syncVehicleAndCameraVisibility(false); B.setKeys({ gas: true }); G.speed = 60; B.fastForward(2);`,
  ],
  [
    'hud-stick',
    `G.fuelM = 25000; G.controlMode = 'stick'; B.startGame(); B.syncControlUi && B.syncControlUi(); B.fastForward(1);`,
  ],
  [
    'events',
    `G.fuelM = 25000; G.cameraMode = 'third'; B.startGame(); B.syncVehicleAndCameraVisibility(false); B.setKeys({ gas: true }); G.speed = 60; B.fastForward(2); B.pushEvent({ kind: 'money', value: '+120 ₽', label: 'прыжок 42 м · ×3' }); B.pushEvent({ kind: 'combo', key: 'combo', value: '×5', label: 'комбо +40 ₽' }); B.showEcoToast && B.showEcoToast('+340 ₽', false, 'заказ доставлен'); B.onAchievementUnlock && B.onAchievementUnlock({ title: 'Лётчик', icon: '🪽' });`,
  ],
  ['pause', `G.fuelM = 25000; B.startGame(); B.fastForward(1); B.togglePause();`],
  [
    'stop',
    `G.fuelM = 25000; B.startGame(); B.fastForward(0.5); B.placeAtExit('before', 25); B.setKeys({ gas: false }); for (let i = 0; i < 300 && !G.uiModal; i++) { G.speed = 25; B.fastForward(1 / 30); }`,
  ],
  [
    'fuel',
    `B.startGame(); G.fuelM = 1; B.setKeys({ gas: true }); for (let i = 0; i < 300 && !G.uiModal; i++) { G.speed = 60; B.fastForward(1 / 30); }`,
  ],
  ['sto', `G.fuelM = 25000; B.startGame(); B.fastForward(0.5); B.openStop('sto');`],
  ['tuning', `G.fuelM = 25000; B.startGame(); B.fastForward(0.5); B.openStop('tuning');`],
  ['dtp', `G.fuelM = 25000; B.startGame(); B.fastForward(0.5); B.createOrder('Боло'); B.handleAccident(null);`],
  [
    'controls',
    `document.getElementById('mm-settings').click(); setTimeout(() => document.querySelector('wa-tab[data-tab=controls]').click(), 50);`,
  ],
  [
    'sound',
    `document.getElementById('mm-settings').click(); setTimeout(() => document.querySelector('wa-tab[data-tab=sound]').click(), 50);`,
  ],
  [
    'lighting',
    `document.getElementById('mm-settings').click(); setTimeout(() => document.querySelector('wa-tab[data-tab=lighting]').click(), 50);`,
  ],
  ['camera', `document.getElementById('mm-cam-settings').click();`],
  ['accident', `G.fuelM = 25000; B.startGame(); B.fastForward(1); B.handleAccident(null);`],
];

/** Видимые надписи кириллицей: на чужом языке это непереведённый текст. */
const RUSSIAN_LEFT = `[...new Set([...document.querySelectorAll('body *')]
  .filter((el) => el.checkVisibility() && [...el.childNodes].some((n) => n.nodeType === 3 && /[а-яё]/i.test(n.data)))
  .map((el) => el.textContent.trim().replace(/\\s+/g, ' ').slice(0, 60)))].join(' | ')`;

/** Экран готов к снимку: шрифты загружены, компоненты отрисованы, конечные анимации доиграли. */
const SETTLED = `(async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const limit = new Promise((r) => setTimeout(r, 2000));
  await document.fonts.ready;
  await frame();
  await Promise.all([...document.querySelectorAll('#overlay *')].map((el) => el.updateComplete));
  await frame();
  const running = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
  await Promise.race([Promise.allSettled(running.map((a) => a.finished)), limit]);
  await frame();
  window.__bajaj.renderFrame?.(1 / 60);
})()`;

const setViewport = (cdp, vp) =>
  cdp.send('Emulation.setDeviceMetricsOverride', {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: vp.scale,
    mobile: vp.mobile,
  });

// Экран открывается один раз и снимается во всех размерах. Несколько игр одновременно
// выходят медленнее: они делят одну видеокарту.
const only = process.argv.slice(3);
const locale = process.env.BAJAJ_LOCALE || 'ru';
const { cdp, stop } = await openGame();
try {
  for (const [name, open] of SCREENS) {
    if (only.length && !only.includes(name)) continue;
    await setViewport(cdp, VIEWPORTS[0]);
    // Чистое главное меню: перезагрузка, чтобы окна прошлого экрана не остались.
    await cdp.evaluate(`window.__shotsOld = true; localStorage.setItem('bajajGO_locale', '${locale}')`);
    await cdp.send('Page.reload');
    for (let i = 0; i < 400; i++) {
      await sleep(25);
      const ready = `!window.__shotsOld && !!window.__bajaj && !!document.getElementById('mm-start')`;
      if (await cdp.evaluate(ready).catch(() => false)) break;
    }
    await cdp.evaluate(SETTLED);
    const note = await cdp.evaluate(
      `(() => { const B = window.__bajaj, G = B.G; B.holdTimeOfDay(0.62); const dock = document.getElementById('debug-dock'); if (dock) dock.style.display = 'none'; try { ${open} } catch (e) { return 'ошибка: ' + e.message; } return ''; })()`,
      60000
    );
    // Вкладки настроек открываются через 50 мс после экрана.
    await sleep(120);
    for (const vp of VIEWPORTS) {
      await setViewport(cdp, vp);
      await cdp.evaluate(SETTLED);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(out, `${vp.name}-${name}.png`), Buffer.from(shot.data, 'base64'));
    }
    const left = locale === 'ru' ? '' : await cdp.evaluate(RUSSIAN_LEFT);
    console.log(`${name}${note ? ' · ' + note : ''}${left ? ' · по-русски: ' + left : ''}`);
  }
} finally {
  cdp.ws.close();
  await stop();
}
console.log('снимки: ' + out);
