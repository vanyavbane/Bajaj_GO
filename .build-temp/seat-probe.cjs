const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const out = await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.forkLabActive = false;
    G.forkLabChoice = -1;
    G.biomeStoredMeters = 0;
    G.biomeOffsetM = 0;
    G.playerS = 0;
    G.currentBiome = 0;
    G.pendingBiome = null;
    G.laneOffset = 2.38;
    G.lateralVelocity = 0;
    G.speed = 0;
    G.resetBiomeRun();
    G.updateBiome(0);
    const anchor = G.splitCenterS(G.playerS);
    const s = anchor + 150;
    G.playerS = s;
    const road = G.roadsAt(s);
    const lanes = G.lanesAtS(s);
    const frame = G.roadsideFrameAt(s);
    const edges = frame.edges;
    G.laneOffset = 13.84;
    const span = G.laneSpanAt(s);
    const riderBefore = G.riderLatAt(s, 13.84);
    G.updateBiome(0);
    return {
      anchor, s, span,
      riderBefore,
      after: G.laneOffset,
      riderAfter: G.riderLatAt(s),
      onExitLane: G.onExitLane(),
      eMin: G.roadEdgeMin, eMax: G.roadEdgeMax,
      roadKeys: Object.keys(road),
      road: { axis: road.axis, ribbonCenter: road.ribbonCenter, scale: road.scale, way: road.way, phase: road.phase, spot: road.spot },
      laneKeys: Object.keys(lanes),
      lanes: (lanes.lanes || []).map(l => ({ off: l.offset, dir: l.direction, home: l.home, exit: !!l.exit })),
      origin: frame.origin,
      edges,
      block: G.roadBlockAt(s) && G.roadBlockAt(s).kind
    };
  })()`, true);
  console.log(JSON.stringify(out, null, 2));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
