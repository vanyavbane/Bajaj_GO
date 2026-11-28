// Быстрая проверка собранной игры в безголовом Chrome, ~15 с.
// Ловит то, чего не видят проверки движка: игра не грузится, бросает ошибку,
// байк не едет, на клине развязки ломается переход или поза уходит в NaN.
// Длинные сценарии (interchange, longrun, probe) — ручные инструменты расследования.
//
// Запуск: npm run smoke (сам собирает игру; --no-build — взять готовый dist/).
import { spawnSync } from 'node:child_process';
import { openGame, root } from './headless.mjs';

if (!process.argv.includes('--no-build')) {
  const build = spawnSync('npm', ['run', 'build', '--silent'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (build.status !== 0) {
    console.error('сборка упала');
    process.exit(1);
  }
}
process.env.BAJAJ_BUILT = '1';

const SMOKE = `async () => {
  const B = window.__bajaj, G = B.G;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const issues = [];
  const step = (name) => { window.__smokeStep = name; };
  const finite = () => [G.playerS, G.laneOffset, G.bikeRoot.position.x, G.bikeRoot.position.y, G.bikeRoot.position.z].every(Number.isFinite);

  // 1. Заезд стартует, байк едет.
  step('старт');
  G.startGame();
  B.setKeys({ gas: true, brake: false, left: false, right: false });
  await sleep(1200);
  if (!(G.playerS > 1)) issues.push('байк не поехал: playerS ' + G.playerS);
  if (!finite()) issues.push('NaN в позе после старта');

  // 2. Клин развязки: из полосы торможения — на съезд, из своей полосы — прямо.
  const roadsBefore = [];
  for (const mode of ['exit', 'straight']) {
    step(mode + ': новый заезд');
    G.startGame();
    await sleep(150);
    const ix = G.roads.interchange();
    if (!ix) { issues.push('нет развязки впереди'); break; }
    // Ставим байк за 25 м до носа клина и даём проехать его на 110 км/ч.
    step(mode + ': телепорт к клину');
    B.teleport(G.playerS + ix.goreIn - 25);
    const sec = G.roads.section(G.playerS + 24);
    const aux = sec.lanes.find((l) => l.aux === 'decel');
    const core = sec.lanes.filter((l) => l.direction === 'with' && !l.aux);
    G.laneOffset = mode === 'exit' && aux ? G.roads.carry(aux.offset, G.playerS, G.playerS + 24) : core[0].offset;
    G.speed = 110;
    G.accidentCooldown = 10;
    const before = G.roads.ride.roadId;
    step(mode + ': проезд клина');
    await sleep(1400);
    const road = G.roads.net.get(G.roads.ride.roadId);
    roadsBefore.push(before + '→' + road.id);
    if (mode === 'exit' && road.kind !== 'ramp') issues.push('из полосы торможения байк не ушёл на съезд (' + road.id + ')');
    if (mode === 'straight' && road.id !== before) issues.push('из своей полосы байк ушёл с шоссе (' + road.id + ')');
    if (!finite()) issues.push('NaN в позе на клине (' + mode + ')');
    if (Math.abs(G.laneOffset) > 40) issues.push('lat улетел на клине: ' + G.laneOffset);
  }
  B.setKeys({ gas: false });

  // 3. Отладочный снимок дорог собирается.
  step('снимок дорог');
  const roads = B.roads();
  if (!roads.text || !roads.text.includes('сеть:')) issues.push('__bajaj.roads() не собрал снимок');
  if (B.errors.length) issues.push('ошибки страницы: ' + B.errors.slice(0, 3).join(' | '));
  return { issues, roads: roadsBefore, network: G.roads.net.all().length };
}`;

const t0 = performance.now();
const { cdp, stop } = await openGame();
let result;
try {
  try {
    result = await cdp.evaluate(`(${SMOKE})()`, 30000);
  } catch (err) {
    // Повис или упал — говорим, на каком шаге, и что видно на странице.
    const at = await cdp.evaluate(`JSON.stringify({ step: window.__smokeStep, s: window.__bajaj.G.playerS, ended: window.__bajaj.G.ended, modal: window.__bajaj.G.uiModal, errors: window.__bajaj.errors.slice(0, 3) })`, 3000).catch(() => 'страница не отвечает');
    result = { issues: [`${err.message} · ${at}`], roads: [], network: 0 };
  }
  if (cdp.errors.length) result.issues.push('ошибки страницы: ' + cdp.errors.slice(0, 3).join(' | '));
} finally {
  cdp.ws.close();
  await stop();
}
const s = Math.round((performance.now() - t0) / 1000);
if (result.issues.length) {
  console.error(`smoke ПРОВАЛ (${s} с):\n  ` + result.issues.join('\n  '));
  process.exit(1);
}
console.log(`smoke ok (${s} с): ${result.roads.join(', ')}, дорог в сети ${result.network}`);
