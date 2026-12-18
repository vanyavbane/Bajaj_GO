// Фризы и просадки графики: собранная игра в безголовом Chrome, пресет
// (по умолчанию high), 600 кадров езды с настоящей отрисовкой.
// Печатает: первый кадр заезда, сколько шейдеров скомпилировалось в езде,
// сколько раз перерисовано небо и собран PMREM, кадр p50/p95/p99/макс,
// цену смены уровня автокачества и профиль шагов кадра (G.frameProfile).
// Запуск: npm run frames [-- low|medium|high|ultra]. Цифры — для «до и после».
import { spawnSync } from 'node:child_process';
import { openGame, root } from './headless.mjs';

if (!process.env.BAJAJ_BUILT) {
  const build = spawnSync('npm', ['run', '-s', 'build'], { cwd: root, encoding: 'utf8' });
  if (build.status !== 0) {
    console.error(build.stderr || build.stdout);
    process.exit(1);
  }
  process.env.BAJAJ_BUILT = '1';
}

const preset = ['low', 'medium', 'high', 'ultra'].includes(process.argv[2]) ? process.argv[2] : 'high';
const { cdp, stop } = await openGame();
try {
  const out = await cdp.evaluate(`(() => {
    const B = window.__bajaj, G = B.G;
    G.chooseGraphics('preset', '${preset}');
    const r = G.renderer, info = r.info;
    const frame = () => {
      G.speed = 80; B.fastForward(1 / 60);
      const t = performance.now(); G.renderFrame(1 / 60); r.getContext().finish();
      return performance.now() - t;
    };
    G.fuelM = 25000; G.startGame(); B.setKeys({ gas: true });
    const p0 = info.programs.length;
    const first = frame();
    const env0 = { ...G.environmentStats };
    const times = [];
    for (let i = 0; i < 600; i++) {
      times.push(frame());
      if (G.ended) { G.startGame(); B.setKeys({ gas: true }); }
    }
    const env1 = G.environmentStats;
    const q = (p) => times.slice().sort((a, b) => a - b)[Math.floor(times.length * p)].toFixed(1);
    const levels = [];
    for (const lvl of [0.5, 0, 0.5, 1]) {
      const pp = info.programs.length;
      G.setGraphicsLoad(lvl);
      const f = frame();
      levels.push(lvl + ': ' + f.toFixed(0) + ' мс, шейдеров +' + (info.programs.length - pp));
    }
    return JSON.stringify({
      пресет: '${preset}',
      'первый кадр заезда, мс': first.toFixed(0),
      'шейдеров скомпилировано в езде': info.programs.length - p0,
      'небо перерисовано / PMREM собран (600 кадров)': (env1.repaints - env0.repaints) + ' / ' + (env1.pmremBuilds - env0.pmremBuilds),
      'кадр p50 / p95 / p99 / макс, мс': [q(0.5), q(0.95), q(0.99), Math.max(...times).toFixed(0)].join(' / '),
      'смена уровня автокачества': levels,
      'шаги последнего кадра, мс': Object.fromEntries(Object.entries(G.frameProfile).map(([k, v]) => [k, +v.toFixed(2)])),
    }, null, 1);
  })()`, 300000);
  console.log(out);
  if (cdp.errors.length) console.log('ошибки страницы:', cdp.errors.slice(0, 3).join(' | '));
} finally {
  await stop();
}
