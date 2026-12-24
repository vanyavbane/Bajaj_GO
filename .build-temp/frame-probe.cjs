const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(async () => {
    const G = window.__bajaj.G;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const a = { s: G.playerS, t: performance.now() };
    for (let i = 0; i < 4; i++) await frame();
    const b = { s: G.playerS, t: performance.now() };
    const slots = G.roadsideSlots.slice(0, 5).map((s) => Math.round(s.s));
    return { a, b, ds: b.s - a.s, dt: b.t - a.t, slots, started: G.started, visible: document.visibilityState };
  })()`, true);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
