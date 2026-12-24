const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const b = [];
    for (let z = 0; z < 8; z++) {
      const s = z * 1500 + 600;
      b.push({ z, s, id: G.BIOMES[G.roadBiomeAtS(s)].id });
    }
    return {
      plan: localStorage.getItem('bajajGO_biomePlan'),
      current: localStorage.getItem('bajajGO_currentBiome'),
      zones: b,
      ids: G.BIOMES.map((x) => x.id),
      route: G.BIOMES.map((x) => !!x.route)
    };
  })()`);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
