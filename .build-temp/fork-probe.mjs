import fs from 'node:fs';
import path from 'node:path';

const choice = process.argv[2] === '0' ? 0 : 1;
const outDir = path.join(process.cwd(), '.build-temp');

const targets = await fetch('http://127.0.0.1:9222/json/list').then((r) => r.json());
const target = targets.find((item) => item.type === 'page' && item.url.includes('5174'));
if (!target) throw new Error('FORK page not found in CDP targets');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let seq = 0;
let resolveLoad = null;
const loaded = new Promise((resolve) => { resolveLoad = resolve; });
const exceptions = [];
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') {
    const detail = msg.params.exceptionDetails;
    exceptions.push(detail.text + ': ' + (detail.exception?.description ?? ''));
    return;
  }
  if (msg.method === 'Page.loadEventFired' && resolveLoad) {
    const done = resolveLoad;
    resolveLoad = null;
    done();
    return;
  }
  if (!msg.id || !pending.has(msg.id)) return;
  const { resolve, reject } = pending.get(msg.id);
  pending.delete(msg.id);
  if (msg.error) reject(new Error(JSON.stringify(msg.error)));
  else resolve(msg.result);
};

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.text + ': ' + (response.exceptionDetails.exception?.description ?? ''));
  }
  return response.result.value;
}

const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

async function closeModal() {
  await evaluate(`(() => {
    const G = window.__bajaj.G;
    if (!G.uiModal) return false;
    const back = document.querySelector('#overlay #poi-close');
    if (back) back.click();
    else { G.uiModal = false; const overlay = document.querySelector('#overlay'); if (overlay) overlay.style.display = 'none'; }
    return true;
  })()`);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Page.reload', { ignoreCache: true });
await loaded;
let ready = false;
for (let attempt = 0; attempt < 60; attempt++) {
  try {
    ready = await evaluate('!!(window.__bajaj && window.__bajaj.G)');
  } catch {
    ready = false;
  }
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 100));
}
if (!ready) throw new Error('FORK page did not expose window.__bajaj after reload');

await evaluate(`(async () => {
  const G = window.__bajaj.G;
  G.biomeStoredMeters = 0;
  G.biomeOffsetM = 0;
  G.playerS = 0;
  G.forkLabChoice = -1;
  G.resetBiomeRun();
  G.updateBiome(0);
  G.startGame();
  await ${frame};
  return true;
})()`);

await evaluate(`(async () => {
  const G = window.__bajaj.G;
  G.forkLabD = -1000;
  document.querySelector('#fork-lab button[data-cam="both"]').click();
  await ${frame};
  return G.forkLabChoice;
})()`);

async function probe(d) {
  return evaluate(`(async () => {
    const G = window.__bajaj.G;
    G.forkLabD = ${d};
    await ${frame};
    const s = G.playerS;
    const e = G.roadEdgesAt(s);
    const road = G.roadsAt(s);
    const poseAt = (lat) => {
      const p = G.embedRoad(s, lat);
      return { x: p.x, z: p.z, fx: p.fx, fz: p.fz };
    };
    const main = poseAt((e.leftOuter + e.leftInner) * 0.5);
    const hasExit = e.rightOuter - e.rightInner > 1;
    const exit = hasExit ? poseAt((e.rightInner + e.rightOuter) * 0.5) : null;
    const centerGap = hasExit
      ? (e.rightInner + e.rightOuter - e.leftOuter - e.leftInner) * 0.5
      : 0;
    return {
      d: ${d},
      s,
      chosen: G.forkLabChoice,
      started: G.started,
      ended: G.ended,
      uiModal: !!G.uiModal,
      forkLabD: G.forkLabD,
      forkLabLateral: G.forkLabLateral,
      offsetM: G.biomeOffsetM,
      block: G.roadBlockAt(s)?.kind ?? null,
      edges: e,
      exitWidth: hasExit ? e.rightOuter - e.rightInner : 0,
      lateralGap: e.rightInner - e.leftInner,
      centerGap: Number(centerGap.toFixed(2)),
      worldGap: exit ? Math.hypot(exit.x - main.x, exit.z - main.z) : 0,
      lanes: road.lanes.lanes.map((l) => ({
        offset: Number(l.offset.toFixed(2)),
        direction: l.direction,
        exit: !!l.exit,
      })),
      laneCount: road.lanes.count,
      laneId: road.lanes.id,
      way: road.way,
      axis: road.axis,
      half: road.half,
      marks: G.laneMarksAtS(s).map((m) => Number(m.lat.toFixed(2))),
      solid: G.solidMarksAtS(s).map((m) => Number(m.lat.toFixed(2))),
      weights: G.biomeWeightsAtS(s).map((w) => Number(w.toFixed(3))),
      biomeState: G.biomeState ? { ...G.biomeState } : null,
      splitState: G.splitState ? { ...G.splitState } : null,
      onExit: G.drivenIsExitAt(s),
    };
  })()`);
}

async function shot(name) {
  const png = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(outDir, `fork-c${choice}-${name}.png`);
  fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
  return file;
}

const before = [
  ['before', -1000],
  ['nose', 0],
  ['turn', 25],
  ['beside', 120],
];
const after = [
  ['choice', 190],
  ['seal', 250],
  ['road', 350],
  ['tail', 900],
];

const report = [];
for (const [name, d] of before) {
  await closeModal();
  const data = await probe(d);
  report.push(data);
  if (name === 'nose' || name === 'beside') await shot(`pre-${name}`);
}

await closeModal();
await evaluate(`(async () => {
  const G = window.__bajaj.G;
  G.forkLabD = 190;
  document.querySelector('#fork-lab button[data-choice="${choice}"]').click();
  await ${frame};
  return G.forkLabChoice;
})()`);

for (const [name, d] of after) {
  await closeModal();
  if (name === 'tail') {
    // Дальше начинается следующая зона: её развилка ещё не выбрана.
    await evaluate('(() => { window.__bajaj.G.forkLabChoice = -1; return true; })()');
  }
  const data = await probe(d);
  report.push(data);
  if (name === 'seal' || name === 'road' || name === 'tail') await shot(name);
}

fs.writeFileSync(path.join(outDir, `fork-c${choice}-probe.json`), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(outDir, `fork-c${choice}-errors.json`), JSON.stringify(exceptions, null, 2));
console.log(JSON.stringify({ choice, anchor: report[0]?.s + 1000, exceptions, report }, null, 2));
ws.close();
