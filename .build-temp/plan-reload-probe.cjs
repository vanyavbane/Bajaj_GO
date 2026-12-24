const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, send, ws } = await connect();
  const token = String(Date.now());
  const before = await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.forkLabActive = true;
    const zones = { 0: 'city', 1: 'field', 2: 'forest', 3: 'mountain', 4: 'mkad', 5: 'embankment', 6: 'cable_bridge', 7: 'city' };
    localStorage.setItem('bajajGO_biomeKm', '0');
    localStorage.setItem('bajajGO_currentBiome', 'city');
    localStorage.setItem('bajajGO_biomePlan', JSON.stringify({ zones, choices: {}, chosen: [], exits: {} }));
    return { lab: G.forkLabActive, plan: localStorage.getItem('bajajGO_biomePlan') };
  })()`);
  await send('Page.navigate', { url: 'http://127.0.0.1:5174/?debug&fork=1&probe2=' + token });
  for (let i = 0; i < 80; i++) {
    const ok = await evaluate(`location.search.includes(${JSON.stringify('probe2=' + token)}) && !!(window.__bajaj && window.__bajaj.G && window.__bajaj.G.scene)`);
    if (ok) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const after = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const zones = [];
    for (let z = 0; z < 8; z++) {
      const s = z * 1500 + 600;
      zones.push({ z, id: G.BIOMES[G.roadBiomeAtS(s)].id });
    }
    return { lab: G.forkLabActive, plan: localStorage.getItem('bajajGO_biomePlan'), zones, current: localStorage.getItem('bajajGO_currentBiome') };
  })()`);
  console.log(JSON.stringify({ before, after }, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
