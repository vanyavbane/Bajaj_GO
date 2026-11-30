// Замер производительности: собранная игра в безголовом Chrome, 1280×800.
// Город прямо и проезд съезда по 8 с на 80 км/ч. Печатает кадры в секунду,
// время кадра, сколько из него занимает каждый модуль G.update*, вызовы
// отрисовки (весь кадр и основной проход), треугольники, меши, геометрии.
// Запуск: npm run perf (сам собирает). Цифры безголового Chrome — для сравнения
// «до и после», не для обещаний про устройства.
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { cdp, stop } = await openGame();
try {
  await cdp.evaluate(`(() => {
    const G = window.__bajaj.G;
    window.__prof = {};
    for (const name of Object.keys(G)) {
      const fn = G[name];
      if (!/^(update|recycle|tick|render)/.test(name) || typeof fn !== 'function') continue;
      G[name] = function (...args) {
        const t = performance.now();
        const out = fn.apply(this, args);
        const p = window.__prof[name] || (window.__prof[name] = 0);
        window.__prof[name] = p + performance.now() - t;
        return out;
      };
    }
    return 1;
  })()`);
  for (const [label, exit] of [['город, прямо', false], ['съезд', true]]) {
    await cdp.evaluate(`(() => {
      const B = window.__bajaj, G = B.G;
      B.startAt(0, 'third');
      G.todHold = 0.135;
      if (${exit}) {
        const ix = G.roads.interchange();
        B.teleport(G.playerS + ix.goreIn - 60);
        const aux = G.roads.section(G.playerS + 40).lanes.find((l) => l.aux === 'decel');
        G.laneOffset = G.roads.carry(aux.offset, G.playerS, G.playerS + 40);
      }
      G.speed = 80;
      G.accidentCooldown = 1e9;
      return 1;
    })()`);
    await sleep(1500);
    await cdp.evaluate(`(() => {
      window.__prof = Object.fromEntries(Object.keys(window.__prof).map((k) => [k, 0]));
      window.__t0 = performance.now();
      window.__nf = 0;
      window.__counting = true;
      const tick = () => { window.__nf++; if (window.__counting) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      return 1;
    })()`);
    for (let i = 0; i < 8; i++) {
      await sleep(1000);
      await cdp.evaluate(`window.__bajaj.G.speed = 80`);
    }
    const r = JSON.parse(await cdp.evaluate(`(() => {
      window.__counting = false;
      const G = window.__bajaj.G, R = G.renderer;
      const ms = performance.now() - window.__t0, nf = window.__nf;
      const mods = Object.entries(window.__prof).map(([k, v]) => [k, v / nf]).sort((a, b) => b[1] - a[1]).slice(0, 8);
      R.info.autoReset = false;
      R.info.reset();
      G.renderFrame(1 / 60);
      const all = { calls: R.info.render.calls, tris: R.info.render.triangles };
      const sm = R.shadowMap.autoUpdate;
      R.shadowMap.autoUpdate = false;
      R.info.reset();
      R.render(G.scene, G.camera);
      const main = R.info.render.calls;
      R.shadowMap.autoUpdate = sm;
      R.info.autoReset = true;
      let meshes = 0, visible = 0;
      G.scene.traverse((o) => { if (o.isMesh) meshes++; });
      G.scene.traverseVisible((o) => { if (o.isMesh) visible++; });
      return JSON.stringify({ fps: nf * 1000 / ms, frame: ms / nf, mods, all, main, meshes, visible, geos: R.info.memory.geometries, tex: R.info.memory.textures });
    })()`));
    console.log(`== ${label}`);
    console.log(`  ${r.fps.toFixed(1)} fps, кадр ${r.frame.toFixed(1)} мс`);
    console.log(`  вызовов: ${r.all.calls} за кадр, ${r.main} в основном проходе; треугольников ${r.all.tris}`);
    console.log(`  мешей ${r.meshes}, видимых ${r.visible}; геометрий ${r.geos}, текстур ${r.tex}`);
    console.log(`  модули, мс на кадр: ${r.mods.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
  }
} finally {
  await stop();
}
