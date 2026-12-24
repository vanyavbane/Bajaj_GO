const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G;
    return Array.from({ length: 9 }, (_, z) => {
      const s = z * 1500 + 600;
      const b = G.roadBiomeAtS(s);
      return { z, s, b, id: G.BIOMES[b].id, width: G.roadWidthAtS(s) };
    });
  })()`);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
