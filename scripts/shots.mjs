// Снимки всех экранов интерфейса: главное меню, магазин, настройки, экипировка,
// достижения, HUD заезда (кокпит, третье лицо, джойстик), пауза, меню остановки, пустой бак, авария.
// На компьютере (1280×800) и на телефоне: портрет 390×844 и ландшафт 844×390. Для сравнения
// «до и после» правок интерфейса: глазами, файлы — в папке из аргумента.
//
// Запуск: npm run shots -- <папка>   (сам собирает игру; BAJAJ_BUILT=1 — без сборки)
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openGame, root } from './headless.mjs';

const out = resolve(process.argv[2] || join(root, 'shots'));
await mkdir(out, { recursive: true });
if (!process.env.BAJAJ_BUILT) {
  const build = spawnSync('npm', ['run', '-s', 'build'], { cwd: root, encoding: 'utf8' });
  if (build.status !== 0) {
    console.error(build.stderr || build.stdout);
    process.exit(1);
  }
  process.env.BAJAJ_BUILT = '1';
}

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
  ['hud', `G.fuelM = 25000; G.startGame(); B.setKeys({ gas: true }); G.speed = 60; B.fastForward(2);`],
  ['hud-third', `G.fuelM = 25000; G.cameraMode = 'third'; G.startGame(); G.syncVehicleAndCameraVisibility(false); B.setKeys({ gas: true }); G.speed = 60; B.fastForward(2);`],
  ['hud-stick', `G.fuelM = 25000; G.controlMode = 'stick'; G.startGame(); G.syncControlUi && G.syncControlUi(); B.fastForward(1);`],
  ['events', `G.fuelM = 25000; G.cameraMode = 'third'; G.startGame(); G.syncVehicleAndCameraVisibility(false); B.setKeys({ gas: true }); G.speed = 60; B.fastForward(2); G.pushEvent({ kind: 'money', value: '+120 ₽', label: 'прыжок 42 м · ×3' }); G.pushEvent({ kind: 'combo', key: 'combo', value: '×5', label: 'комбо +40 ₽' }); G.showEcoToast && G.showEcoToast('+340 ₽', false, 'заказ доставлен'); G.onAchievementUnlock && G.onAchievementUnlock({ title: 'Лётчик', icon: '🪽' });`],
  ['pause', `G.fuelM = 25000; G.startGame(); B.fastForward(1); G.togglePause();`],
  ['stop', `G.fuelM = 25000; G.startGame(); B.fastForward(0.5); B.placeAtExit('before', 25); B.setKeys({ gas: false }); for (let i = 0; i < 300 && !G.uiModal; i++) { G.speed = 25; B.fastForward(1 / 30); }`],
  ['fuel', `G.startGame(); G.fuelM = 1; B.setKeys({ gas: true }); for (let i = 0; i < 300 && !G.uiModal; i++) { G.speed = 60; B.fastForward(1 / 30); }`],
  ['sto', `G.fuelM = 25000; G.startGame(); B.fastForward(0.5); G.debugOpenStop('sto');`],
  ['tuning', `G.fuelM = 25000; G.startGame(); B.fastForward(0.5); G.debugOpenStop('tuning');`],
  ['restaurant', `G.fuelM = 25000; G.startGame(); B.fastForward(0.5); G.debugOpenStop('rest_0');`],
  ['dtp', `G.fuelM = 25000; G.startGame(); B.fastForward(0.5); G.debugCreateOrder('Боло'); G.handleAccident(null);`],
  ['controls', `document.getElementById('mm-settings').click(); setTimeout(() => document.querySelector('wa-tab[data-tab=controls]').click(), 50);`],
  ['sound', `document.getElementById('mm-settings').click(); setTimeout(() => document.querySelector('wa-tab[data-tab=sound]').click(), 50);`],
  ['lighting', `document.getElementById('mm-settings').click(); setTimeout(() => document.querySelector('wa-tab[data-tab=lighting]').click(), 50);`],
  ['camera', `document.getElementById('mm-cam-settings').click();`],
  ['accident', `G.fuelM = 25000; G.startGame(); B.fastForward(1); G.handleAccident(null);`],
];

const { cdp, stop } = await openGame();
try {
  for (const vp of VIEWPORTS) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.scale, mobile: vp.mobile,
    });
    for (const [name, open] of SCREENS) {
      // Чистое главное меню: перезагрузка, чтобы окна прошлого экрана не остались.
      await cdp.evaluate('window.__shotsOld = true');
      await cdp.send('Page.reload');
      for (let i = 0; i < 80; i++) {
        await sleep(150);
        if (await cdp.evaluate(`!window.__shotsOld && !!window.__bajaj && !!document.getElementById('mm-start')`).catch(() => false)) break;
      }
      await sleep(400);
      const note = await cdp.evaluate(`(() => { const B = window.__bajaj, G = B.G; G.todHold = 0.62; const dock = document.getElementById('debug-dock'); if (dock) dock.style.display = 'none'; try { ${open} } catch (e) { return 'ошибка: ' + e.message; } return ''; })()`, 60000);
      await sleep(700);
      await cdp.evaluate('window.__bajaj.G.renderFrame && window.__bajaj.G.renderFrame(1 / 60)');
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = join(out, `${vp.name}-${name}.png`);
      await writeFile(file, Buffer.from(shot.data, 'base64'));
      console.log(`${vp.name}-${name}${note ? ' · ' + note : ''}`);
    }
  }
} finally {
  await stop();
}
console.log('снимки: ' + out);
