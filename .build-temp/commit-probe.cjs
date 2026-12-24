/**
 * Commit test: place the bike just before choiceAt, on either the main lane or
 * the exit lane, and let the real loop decide. No lab overrides.
 */
const { connect } = require('./cdp.cjs');

const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

async function run(evaluate, label, laneOffset) {
  return evaluate(`(async () => {
    const G = window.__bajaj.G;
    G.forkLabActive = false;
    G.forkLabChoice = -1;
    G.forkLabD = -1000;
    G.biomeStoredMeters = 0;
    G.biomeOffsetM = 0;
    G.playerS = 0;
    G.currentBiome = 0;
    G.pendingBiome = null;
    G.laneOffset = 2.375;
    G.lateralVelocity = 0;
    G.speed = 0;
    G.resetBiomeRun();
    G.updateBiome(0);
    G.startGame();
    await ${frame};
    const anchor = G.splitCenterS(G.playerS);
    G.playerS = anchor + 120;
    G.speed = 90;
    G.laneOffset = ${laneOffset};
    G.lateralVelocity = 0;
    G.controlMode = 'buttons';
    G.keys.gas = true;
    G.keys.right = false;
    G.keys.left = false;
    // Даём сиденью один кадр на пересчёт ленты в этой точке.
    G.updateBiome(0);
    const start = {
      lat: G.laneOffset,
      onExit: G.onExitLane(),
      eMax: G.roadEdgeMax
    };
    const rows = [];
    const t0 = performance.now();
    let ended = 'loop';
    for (let i = 0; i < 400; i++) {
      if (G.uiModal) {
        const close = document.querySelector('#overlay #poi-close');
        if (close) close.click();
      }
      await ${frame};
      const s = G.playerS;
      const split = G.splitState;
      const d = s - anchor;
      if (i % 10 === 0 || (split && split.chosen)) {
        rows.push({
          i,
          d: Math.round(d),
          lat: Math.round(G.laneOffset * 100) / 100,
          eMax: Math.round(G.roadEdgeMax * 100) / 100,
          speed: Math.round(G.speed * 10) / 10,
          side: split ? split.chosenSide : null,
          chosen: split ? split.chosen : null,
          onExit: G.onExitLane(),
          pending: G.pendingBiome,
          modal: !!G.uiModal
        });
      }
      if (split && split.chosen) { ended = 'chosen'; break; }
      if (d > 240) { ended = 'past'; break; }
      if (performance.now() - t0 > 25000) { ended = 'time'; break; }
    }
    G.keys.gas = false;
    const s = G.playerS;
    const split = G.splitState;
    return {
      label: ${JSON.stringify(label)},
      ended,
      start,
      anchor,
      playerS: Math.round(s),
      d: Math.round(s - anchor),
      speed: Math.round(G.speed * 10) / 10,
      laneOffset: Math.round(G.laneOffset * 100) / 100,
      riderLat: Math.round(G.riderLatAt(s) * 100) / 100,
      chosenSide: split ? split.chosenSide : null,
      chosen: split ? split.chosen : null,
      choices: split ? split.choices : null,
      pendingBiome: G.pendingBiome,
      currentBiome: G.currentBiome,
      onExitLane: G.onExitLane(),
      modal: !!G.uiModal,
      rows
    };
  })()`, true);
}

(async () => {
  const { evaluate, ws } = await connect();
  const straight = await run(evaluate, 'straight', 2.375);
  const exit = await run(evaluate, 'exit', 13.92);
  console.log(JSON.stringify({ straight, exit }, null, 2));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
