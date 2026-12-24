const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const c = await connect();
  const { send, evaluate, ws } = c;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5174/?debug&fork' });
  for (let i = 0; i < 100; i++) {
    await wait(100);
    if (await evaluate('!!window.__bajaj && !!document.getElementById("fork-lab")')) break;
  }
  const init = await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.biomeStoredMeters = 0;
    G.biomeOffsetM = 0;
    G.playerS = 0;
    G.forkLabChoice = -1;
    G.resetBiomeRun();
    G.updateBiome(0);
    G.startGame();
    return { started: G.started, s: G.playerS, offset: G.biomeOffsetM, nose0: G.splitCenterS(0), noseS: G.splitCenterS(G.playerS), current: G.currentBiome, split: G.splitState };
  })()`);
  console.log('INIT', JSON.stringify(init));
  await wait(600);
  const base = await evaluate(`(() => {
    const G = window.__bajaj.G;
    return { s: G.playerS, offset: G.biomeOffsetM, noseNow: G.splitCenterS(G.playerS), split: G.splitState, blocks: [1000,1110,1200,1300,1500,1600,1700].map(s => [s, G.roadBlockAt(s)?.id ?? null, G.roadEdgesAt(s)]) };
  })()`);
  console.log('BASE', JSON.stringify(base));
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
