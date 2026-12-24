const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const keys = ['started','ended','paused','speed','playerS','uiModal','controlMode','forkLabActive','forkLabChoice','forkLabD'];
    const o = {};
    for (const k of keys) o[k] = G[k];
    o.gas = G.keys && G.keys.gas;
    o.modalText = document.querySelector('#overlay') ? document.querySelector('#overlay').innerText.slice(0, 120) : null;
    o.bodyChildren = document.body.children.length;
    o.canvas = !!document.querySelector('canvas');
    return o;
  })()`);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
