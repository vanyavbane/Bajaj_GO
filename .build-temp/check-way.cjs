const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const c = await connect();
  const { evaluate, ws } = c;
  await evaluate(`(() => { const G = window.__bajaj.G; const b = document.querySelector('#fork-lab button[data-choice="1"]'); if (b) b.click(); G.forkLabChoice = 1; G.forkLabD = 50; return true; })()`);
  await wait(500);
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G, s = 1160;
    const road = G.roadsAt(s), lanes = G.lanesAtS(s);
    return {
      choice: G.forkLabChoice, split: G.splitState,
      roadWay: road.way, roadPhase: road.phase, roadSpot: road.spot,
      lanesWay: lanes.way, lanesId: lanes.id, laneCount: lanes.lanes.length,
      dirs: lanes.lanes.map(l => [l.offset, l.direction, l.home, l.exit ?? false]),
      frame: G.roadsideFrameAt(s), block: G.roadBlockAt(s)?.id,
      bridge: G.bridgeWeightAtS ? G.bridgeWeightAtS(s) : null
    };
  })()`);
  console.log(JSON.stringify(r, null, 2));
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
