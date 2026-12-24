const fs = require('fs');
const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const setup = (choice) => `(() => {
  const G = window.__bajaj.G;
  G.biomeStoredMeters = 0; G.biomeOffsetM = 0; G.playerS = 0; G.forkLabChoice = -1;
  G.resetBiomeRun(); G.resetBiomeScenery(); G.updateBiome(0); G.startGame();
  document.querySelector('#fork-lab button[data-choice="${choice}"]')?.click();
  return true;
})()`;

const rowExpr = (d) => `(() => {
  const G = window.__bajaj.G;
  G.forkLabD = ${d};
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const s = G.playerS;
    const r = v => Math.round(v * 100) / 100;
    const e = G.roadEdgesAt(s);
    const lanes = G.roadsAt(s).lanes.lanes;
    const vis = {};
    for (const slot of G.biomeScenery) for (const side of ['left','right']) for (const item of slot[side]) {
      if (item.group.visible) vis[item.biome] = (vis[item.biome] || 0) + 1;
    }
    resolve({
      d: G.forkLabD, s: r(s), block: G.roadBlockAt(s)?.id ?? null,
      way: G.roadsAt(s).way, lanes: lanes.length,
      against: lanes.filter(l => l.direction === 'against').length,
      exitLanes: lanes.filter(l => l.exit).length,
      trafficBiome: G.trafficBiomeAtS(s),
      weights: G.biomeWeightsAtS(s).map(r),
      edges: Object.fromEntries(Object.entries(e).map(([k,v]) => [k, r(v)])),
      overlap: r(e.rightInner - e.leftInner),
      visibleDecor: vis, onExit: G.onExitLane(), errors: window.__bajaj.errors.slice(-2),
    });
  })));
})()`;

(async () => {
  const c = await connect();
  const { evaluate, send, ws } = c;
  for (const choice of [1, 0]) {
    await evaluate(setup(choice));
    await wait(500);
    console.log('CHOICE', choice);
    for (const d of [-100, 10, 50, 100, 190, 250, 309.9, 310.1, 350, 390, 430]) {
      const row = await evaluate(rowExpr(d), true);
      console.log(JSON.stringify(row));
      if ([10, 190, 310.1, 390].includes(d)) {
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        fs.writeFileSync(`.build-temp/shot-c${choice}-d${String(d).replace('.', '_')}.png`, Buffer.from(shot.data, 'base64'));
      }
      await wait(120);
    }
  }
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
