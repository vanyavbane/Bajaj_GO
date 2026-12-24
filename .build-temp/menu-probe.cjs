const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G;
    return { markup: G.biomeMenuMarkup ? G.biomeMenuMarkup().slice(0, 2000) : null, split: G.splitState, exit: G.forkLabChoice, lab: G.forkLabActive, s: G.playerS, offset: G.biomeOffsetM };
  })()`);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
