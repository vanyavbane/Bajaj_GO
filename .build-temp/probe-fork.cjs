const { connect } = require('./cdp.cjs');

const wait = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const c = await connect();
  const { send, evaluate, ws } = c;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5174/?debug&fork' });
  for (let i = 0; i < 100; i++) {
    await wait(100);
    const ok = await evaluate('!!window.__bajaj && !!window.__bajaj.G && !!document.getElementById("fork-lab")');
    if (ok) break;
  }
  console.log('fork lab ready:', await evaluate('!!window.__bajaj && !!document.getElementById("fork-lab")'));

  await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.biomeStoredMeters = 0;
    G.biomeOffsetM = 0;
    G.playerS = 0;
    G.forkLabChoice = -1;
    G.resetBiomeRun();
    G.updateBiome(0);
    G.startGame();
    return { s: G.playerS, anchor: G.splitCenterS(G.playerS), split: G.splitState };
  })()`);
  await wait(500);
  const base = await evaluate(`(() => {
    const G = window.__bajaj.G;
    return { s: G.playerS, offset: G.biomeOffsetM, anchor: G.splitCenterS(G.playerS), split: G.splitState, choices: G.splitState?.choices, errors: window.__bajaj.errors.slice() };
  })()`);
  console.log('BASE', JSON.stringify(base));

  const ds = [-100, 10, 50, 100, 190, 250, 310, 350, 390, 430];
  for (const choice of [1, 0]) {
    await evaluate(`(() => { const G = window.__bajaj.G; G.forkLabChoice = ${choice}; const b = document.querySelector('#fork-lab button[data-choice="${choice}"]'); if (b) b.click(); return G.forkLabChoice; })()`);
    await wait(300);
    console.log('CHOICE', choice);
    for (const d of ds) {
      await evaluate(`(() => { const G = window.__bajaj.G; G.forkLabD = ${d}; return G.forkLabD; })()`);
      await wait(160);
      const row = await evaluate(`(() => {
        const G = window.__bajaj.G, s = G.playerS;
        const edges = G.roadEdgesAt(s);
        const span = G.drivenSpanAt(s);
        const lane = G.lanesAtS(s);
        const roadside = G.roadsideFrameAt(s);
        const r = (v) => Number.isFinite(v) ? Math.round(v * 100) / 100 : v;
        const pos = (v) => v ? [r(v.x), r(v.y), r(v.z)] : null;
        return {
          d: G.forkLabD, s: r(s), block: G.roadBlockAt(s)?.id ?? null,
          edges: Object.fromEntries(Object.entries(edges).map(([k, v]) => [k, r(v)])),
          span: Object.fromEntries(Object.entries(span).map(([k, v]) => [k, r(v)])),
          exit: G.drivenIsExitAt(s), riderLat: r(G.riderLatAt(s)), laneOffset: r(G.laneOffset),
          laneCount: lane?.count, way: lane?.way ?? null, laneDirections: lane?.lanes?.map(x => x.direction).join(','),
          axis: r(G.roadOriginAt(s)), close: r(G.forkCloseAtS(s)), spread: r(G.forkSpreadAtS(s)),
          weights: G.biomeWeightsAtS(s)?.map(r), roadBiome: G.roadBiomeAtS(s), trafficBiome: G.trafficBiomeAtS(s),
          chosenSide: G.splitState?.chosenSide, chosen: G.splitState?.chosen,
          camera: pos(G.camera.position), bike: pos(G.bikeRoot?.position),
          errors: window.__bajaj.errors.slice(-4)
        };
      })()`);
      console.log(JSON.stringify(row));
    }
  }
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
