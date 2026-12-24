const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G;
    let n = 0;
    const orig = G.placeBeside;
    G.placeBeside = function () { n++; return orig.apply(G, arguments); };
    G.resetRoadside();
    G.updateRoadside();
    const out = {
      started: G.started,
      playerS: G.playerS,
      slots: G.roadsideSlots.length,
      firstSlot: { s: G.roadsideSlots[0].s, placedS: G.roadsideSlots[0].placedS },
      calls: n,
      hasReset: typeof G.resetRoadside
    };
    G.placeBeside = orig;
    return out;
  })()`);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
