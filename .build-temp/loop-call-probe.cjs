const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(async () => {
    const G = window.__bajaj.G;
    let n = 0;
    const orig = G.updateRoadside;
    G.updateRoadside = function () { n++; return orig.apply(G, arguments); };
    const a = { s: G.playerS, started: G.started, ended: G.ended };
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const b = { s: G.playerS, started: G.started, ended: G.ended };
    G.updateRoadside = orig;
    return { a, b, calls: n };
  })()`, true);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
