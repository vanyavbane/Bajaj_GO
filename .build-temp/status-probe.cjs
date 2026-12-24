const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const r = await evaluate(`(() => {
    const G = window.__bajaj.G;
    return {
      vis: document.visibilityState,
      hidden: document.hidden,
      started: G.started,
      s: Math.round(G.playerS),
      speed: Math.round(G.speed),
      modal: !!G.uiModal,
      side: G.splitState ? G.splitState.chosenSide : null,
      chosen: G.splitState ? G.splitState.chosen : null,
      keys: { gas: !!G.keys.gas, right: !!G.keys.right },
      raf: typeof requestAnimationFrame
    };
  })()`);
  console.log(JSON.stringify(r, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
