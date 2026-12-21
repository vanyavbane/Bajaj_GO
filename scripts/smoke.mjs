// Быстрая проверка собранной игры в безголовом Chrome, ~7 с.
// Ловит то, чего не видят проверки движка: игра не грузится, бросает ошибку,
// байк не едет, на клине развязки ломается переход или поза уходит в NaN.
// Сценарии — scripts/smoke/*.mjs, по файлу на тему. Глубокие — npm run deep.
//
// Запуск: npm run smoke (сам собирает игру; --no-build — взять готовый dist/;
// npm run smoke -- клин — только старт и этот сценарий).
import { ensureBuilt, openGame } from './headless.mjs';

if (process.argv.includes('--no-build')) process.env.BAJAJ_BUILT = '1';
else ensureBuilt();

import ambulance from './smoke/ambulance.mjs';
import crash from './smoke/crash.mjs';
import controls from './smoke/controls.mjs';
import decor from './smoke/decor.mjs';
import gore from './smoke/gore.mjs';
import progression from './smoke/progression.mjs';
import ramp from './smoke/ramp.mjs';
import repair from './smoke/repair.mjs';
import screens from './smoke/screens.mjs';
import settings from './smoke/settings.mjs';
import snapshot from './smoke/snapshot.mjs';
import sound from './smoke/sound.mjs';
import start from './smoke/start.mjs';
import vehicles from './smoke/vehicles.mjs';

/** Вызовов отрисовки в основном проходе на старте в городе. Было ~4900 до склейки, сейчас ~490. */
const DRAW_CALL_BUDGET = 750;

/** Сценарии по порядку: [имя, функция]. `npm run smoke -- трамплин` — только этот (и старт). */
const STAGES = [
  ['старт', start],
  ['машины', vehicles],
  ['ремонт', repair],
  ['трамплин', ramp],
  ['декор', decor],
  ['клин', gore],
  ['скорая', ambulance],
  ['прогрессия', progression],
  ['звук', sound],
  ['управление', controls],
  ['авария', crash],
  ['настройки', settings],
  ['экраны', screens],
  ['снимок', snapshot],
];
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const stages = only.length ? STAGES.filter(([name], i) => i === 0 || only.includes(name)) : STAGES;

/**
 * Общее для сценариев в странице: window.__smokeT. Езда — перемоткой
 * (__bajaj.fastForward): та же симуляция без ожидания. Звук и окна, которые
 * живут по часам браузера, ждут настоящее время (sleep). Пока игра идёт, байк
 * на асфальте — проверяется кадр за кадром, а не только в конце.
 */
const PRELUDE = `(() => {
  const B = window.__bajaj, G = B.G;
  let worstOff = 0;
  window.__smokeT = {
    B, G,
    DRAW_CALL_BUDGET: ${DRAW_CALL_BUDGET},
    issues: [],
    out: { roads: [], repair: null },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    play: async (ms) => {
      for (let left = ms; left > 0; left -= 1000 / 60) {
        B.fastForward(1 / 60);
        worstOff = Math.max(worstOff, B.offAsphalt());
      }
      await new Promise((r) => setTimeout(r, 0));
    },
    worstOff: () => worstOff,
    step: (name) => { window.__smokeStep = name; },
    finite: () => [G.playerS, G.laneOffset, G.bikeRoot.position.x, G.bikeRoot.position.y, G.bikeRoot.position.z].every(Number.isFinite),
  };
  return 1;
})()`;

const t0 = performance.now();
const { cdp, stop } = await openGame();
let result = { issues: [], roads: [], network: 0, repair: false };
try {
  await cdp.evaluate(PRELUDE);
  for (const [name, fn] of stages) {
    try {
      await cdp.evaluate(`(${fn.toString()})(window.__smokeT)`, 30000);
    } catch (err) {
      // Повис или упал — говорим, в каком сценарии и на каком шаге, и что видно на странице.
      const at = await cdp
        .evaluate(
          `JSON.stringify({ step: window.__smokeStep, s: window.__bajaj.G.playerS, ended: window.__bajaj.G.ended, modal: window.__bajaj.G.uiModal, errors: window.__bajaj.errors.slice(0, 3) })`,
          3000
        )
        .catch(() => 'страница не отвечает');
      result.issues.push(`сценарий «${name}»: ${err.message} · ${at}`);
      break;
    }
  }
  const summary = JSON.parse(
    await cdp.evaluate(
      `JSON.stringify({ issues: window.__smokeT.issues, roads: window.__smokeT.out.roads, network: window.__bajaj.G.roads.net.all().length, repair: !!(window.__smokeT.out.repair && window.__smokeT.out.repair.spawned) })`
    )
  );
  result = { ...summary, issues: [...summary.issues, ...result.issues] };
  if (cdp.errors.length) result.issues.push('ошибки страницы: ' + cdp.errors.slice(0, 3).join(' | '));
} finally {
  cdp.ws.close();
  await stop();
}
/** Отдельный запуск игры: загрузилась ли она и нет ли ошибок. `verify` добавляет свои замечания. */
async function bootCheck(label, opts, verify) {
  const issues = [];
  let game = null;
  try {
    game = await openGame(opts);
    const extra = await verify(game.cdp);
    if (extra) issues.push(`${label}: ${extra}`);
    if (game.cdp.errors.length) issues.push(`${label}, ошибки: ` + game.cdp.errors.slice(0, 3).join(' | '));
  } catch (err) {
    issues.push(`${label}: ${err.message}`);
  } finally {
    if (game) {
      game.cdp.ws.close();
      await game.stop();
    }
  }
  return issues;
}

if (!only.length) {
  const boots = await Promise.all([
    // 2 ядра: регулятор стартует с 0.5 и сразу настраивает постобработку.
    bootCheck('слабое устройство', { cores: 2, portShift: 20 }, async (cdp) => {
      const level = await cdp.evaluate('window.__bajaj.G.loadLevel');
      return level === 0.5 ? null : `уровень ${level}, ждали 0.5`;
    }),
    // Исходники через dev-сервер (npm run dev): порядок загрузки модулей тут настоящий,
    // а сборка может скрыть чтение импорта до инициализации.
    bootCheck('dev-сервер', { dev: true, portShift: 40 }, async (cdp) => {
      const s = await cdp.evaluate(
        `(() => { const B = window.__bajaj; B.startGame(); B.setKeys({ gas: true }); B.fastForward(3); return B.G.playerS; })()`,
        20000
      );
      return s > 5 ? null : `байк не едет: ${s} м за 3 с`;
    }),
  ]);
  result.issues.push(...boots.flat());
}
const s = Math.round((performance.now() - t0) / 1000);
if (result.issues.length) {
  console.error(`smoke ПРОВАЛ (${s} с):\n  ` + result.issues.join('\n  '));
  process.exit(1);
}
const ran = new Set(stages.map(([name]) => name));
const notes = [];
if (ran.has('клин')) notes.push(result.roads.join(', '));
notes.push(`дорог в сети ${result.network}`);
if (ran.has('ремонт')) notes.push(`ремонт ${result.repair ? 'встал' : 'не встал (биом без ремонта)'}`);
console.log(`smoke ok (${s} с, сценариев ${stages.length}): ${notes.join(', ')}`);
