// Вызовы отрисовки: откуда они берутся. Собранная игра в безголовом Chrome,
// пресет (по умолчанию high), 3 с езды, затем один кадр под счётчиком.
// Считает настоящие вызовы (перехват renderer.renderBufferDirect — через него
// проходит каждый draw call three.js), а не оценку по фрустуму:
//   по проходам — тени, зеркало мокрой дороги, сцена, маска байка, постобработка;
//   по источникам — трафик, асфальт, декор, байк, облака и т.д. (основной проход).
// Запуск: npm run calls [-- low|medium|high|ultra]. Правило — docs/GRAPHICS.md, п. 8.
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
    const B = window.__bajaj, G = B.G, r = G.renderer;
    G.chooseGraphics('preset', '${preset}');
    G.fuelM = 25000; G.cameraMode = 'third'; G.startGame(); B.setKeys({ gas: true });
    for (let i = 0; i < 180; i++) {
      G.speed = 80; B.fastForward(1 / 60); G.renderFrame(1 / 60);
      if (G.ended) { G.startGame(); B.setKeys({ gas: true }); }
    }

    // Источник меша: верхний объект сцены и узнаваемые группы на пути к нему.
    const cars = new Set((G.trafficPool || []).map((c) => c.model.root));
    const source = (obj) => {
      let top = obj;
      const names = [];
      while (top.parent && top.parent !== G.scene) { if (top.name && top.name !== 'merged') names.push(top.name); top = top.parent; }
      if (top === G.bikeRoot) return 'байк и райдер';
      if (cars.has(top)) return 'трафик';
      if (names.includes('decor')) return 'декор дороги';
      if (top.name === 'roads') return 'асфальт и разметка';
      if (top.name) return top.name;
      if (top.userData && top.userData.type) return 'сооружение: ' + top.userData.type;
      if (top.isInstancedMesh || (top.children[0] && top.children[0].isInstancedMesh)) return 'инстансы #' + G.scene.children.indexOf(top);
      return (obj.type || 'Mesh') + ' #' + G.scene.children.indexOf(top) + (names.length ? ' ' + names.join('/') : '');
    };

    let pass = '';
    const passes = {};
    const sources = {};
    const origRender = r.render.bind(r);
    const origDirect = r.renderBufferDirect.bind(r);
    r.render = (scene, camera) => {
      const rt = r.getRenderTarget();
      pass = scene === G.scene
        ? (rt && rt.texture && rt.texture.name === 'BajajScene' ? 'сцена' : 'сцена → ' + ((rt && rt.texture && rt.texture.name) || 'RT'))
        : scene === G.bikeRoot ? 'маска байка' : 'постобработка';
      origRender(scene, camera);
    };
    r.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      const shadow = material && (material.isMeshDepthMaterial || material.isMeshDistanceMaterial);
      const p = shadow ? 'тени' : pass;
      passes[p] = (passes[p] || 0) + 1;
      if (p === 'сцена') { const s = source(object); sources[s] = (sources[s] || 0) + 1; }
      origDirect(camera, scene, geometry, material, object, group);
    };
    try { G.renderFrame(1 / 60); } finally { r.render = origRender; r.renderBufferDirect = origDirect; }

    const total = Object.values(passes).reduce((a, b) => a + b, 0);
    const sorted = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n));
    return JSON.stringify({
      пресет: '${preset}',
      'вызовов за кадр': total,
      'по проходам': sorted(passes, 10),
      'основной проход по источникам': sorted(sources, 15)
    }, null, 1);
  })()`, 300000);
  console.log(out);
  if (cdp.errors.length) console.log('ошибки страницы:', cdp.errors.slice(0, 3));
} finally {
  await stop();
}
