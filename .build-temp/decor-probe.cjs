/** Runtime-проба декора: все биомы, прямые, смена полосы, развилка, ширина моста. */
const { connect } = require('./cdp.cjs');

const FRAME = '() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

(async () => {
  const { evaluate, send, ws } = await connect();

  // План зон на все семь биомов, чтобы проба прошла по каждому, а не только по тем,
  // что попали в сохранение после прошлых заездов. forkLabActive не даёт pagehide
  // перезаписать план старым маршрутом.
  const token = String(Date.now());
  await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.forkLabActive = true;
    const zones = { 0: 'city', 1: 'field', 2: 'forest', 3: 'mountain', 4: 'mkad', 5: 'embankment', 6: 'cable_bridge', 7: 'city' };
    localStorage.setItem('bajajGO_biomeKm', '0');
    localStorage.setItem('bajajGO_currentBiome', 'city');
    localStorage.setItem('bajajGO_biomePlan', JSON.stringify({ zones, choices: {}, chosen: [], exits: {} }));
    return true;
  })()`);
  await send('Page.navigate', { url: 'http://127.0.0.1:5174/?debug&fork=1&probe=' + token });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    ready = await evaluate(`location.search.includes(${JSON.stringify('probe=' + token)}) && !!(window.__bajaj && window.__bajaj.G && window.__bajaj.G.scene)`);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw new Error('игра не загрузилась после перехода');

  const out = await evaluate(`(async () => {
    const G = window.__bajaj.G;
    const W = window;
    W.__decor = { calls: [], enabled: false, tag: '', raw: 0 };
    const orig = G.placeBeside;
    G.placeBeside = function (obj, s, edge, lat) {
      const out = orig.apply(G, arguments);
      const rec = W.__decor;
      rec.raw++;
      if (rec.enabled && obj && obj.position) {
        // Мера до ближайшей живой ленты, а не до оболочки: клин между лентами
        // не проезжая часть, и декор в нём на дорогу не попадает.
        const e = G.roadEdgesAt(s);
        const spans = [];
        if (e.leftInner - e.leftOuter > 0.05) spans.push([e.leftOuter, e.leftInner]);
        if (e.rightOuter - e.rightInner > 0.05) spans.push([e.rightInner, e.rightOuter]);
        let clear = Infinity;
        for (const pair of spans) {
          if (lat >= pair[0] && lat <= pair[1]) clear = Math.min(clear, -Math.min(lat - pair[0], pair[1] - lat));
          else clear = Math.min(clear, lat < pair[0] ? pair[0] - lat : lat - pair[1]);
        }
        rec.calls.push({
          tag: rec.tag,
          uuid: obj.uuid,
          parented: !!obj.parent,
          type: obj.type,
          s: Math.round(s * 100) / 100,
          edge: Number.isFinite(edge) ? Math.round(edge * 100) / 100 : null,
          lat: Number.isFinite(lat) ? Math.round(lat * 1000) / 1000 : null,
          clear: Number.isFinite(clear) ? Math.round(clear * 1000) / 1000 : null,
          x: Math.round(obj.position.x * 1000) / 1000,
          y: Math.round(obj.position.y * 1000) / 1000,
          z: Math.round(obj.position.z * 1000) / 1000
        });
      }
      return out;
    };
    const frame = ${FRAME};
    async function sample(tag, n) {
      W.__decor.tag = tag;
      W.__decor.enabled = true;
      for (let i = 0; i < n; i++) await frame();
      W.__decor.enabled = false;
    }
    function relax() {
      G.forkLabActive = false;
      G.forkLabChoice = -1;
      G.forkLabD = -1000;
      G.speed = 0;
      G.laneOffset = 2.375;
      G.lateralVelocity = 0;
      G.keys.gas = false;
      G.keys.left = false;
      G.keys.right = false;
    }
    function closeModal() {
      if (G.uiModal) {
        var b = document.querySelector('#overlay #poi-close');
        if (b) b.click();
      }
    }

    relax();
    G.startGame();
    await frame();

    // Станции: середина зоны каждого биома; для моста — середина пролёта.
    const stations = [];
    for (var b = 0; b < G.BIOMES.length; b++) {
      var found = null;
      for (var s = 300; s < 15000; s += 10) {
        if (G.roadBiomeAtS(s) === b && (b !== 6 || G.onBridgeAtS(s))) { found = s; break; }
      }
      stations.push(found);
    }

    const widths = [];
    async function measure(b, s) {
      G.playerS = s - 120;
      G.updateBiome(0);
      await frame();
      G.playerS = s;
      G.resetRoadside();
      G.updateBiome(0);
      await sample('biome-' + b, 3);
      var span = G.asphaltSpan(s);
      widths.push({
        biome: b, id: G.BIOMES[b].id, s: s,
        width: Math.round(G.roadWidthAtS(s) * 100) / 100,
        spanWidth: Math.round(span.width * 100) / 100,
        edges: (function () { var e = G.roadEdgesAt(s); return [e.leftOuter, e.leftInner, e.rightInner, e.rightOuter].map(function (v) { return Math.round(v * 100) / 100; }); })()
      });
    }
    for (var b = 0; b < stations.length; b++) {
      if (stations[b] != null) await measure(b, stations[b]);
    }

    // resetBiomeRun закрепляет стартовую зону за текущим биомом: так в пробу
    // попадают и локации, которых нет в сохранённом плане зон.
    for (var b = 0; b < stations.length; b++) {
      if (stations[b] != null) continue;
      G.currentBiome = b;
      G.playerS = 0;
      G.resetBiomeRun();
      G.updateBiome(0);
      await frame();
      var found = null;
      for (var s = 200; s < 1400; s += 10) {
        if (G.roadBiomeAtS(s) === b) { found = s; break; }
      }
      if (found == null) continue;
      stations[b] = found;
      await measure(b, found);
    }

    // Лаборатория развилки: открытый выбор, прямой и съезд на всех станциях заказа.
    relax();
    G.currentBiome = 0;
    G.playerS = 0;
    G.resetBiomeRun();
    G.updateBiome(0);
    await frame();
    var anchor = G.splitCenterS(G.playerS);
    G.forkLabActive = true;
    var forkStates = [[-1, 2.375], [0, 2.375], [1, 13.92]];
    for (var k = 0; k < forkStates.length; k++) {
      G.forkLabChoice = forkStates[k][0];
      var ds = [-30, 0, 40, 100, 150, 189, 191, 230, 280, 320, 360];
      for (var j = 0; j < ds.length; j++) {
        G.forkLabD = ds[j];
        G.forkLabLateral = forkStates[k][1];
        await sample('fork-' + forkStates[k][0] + '-' + ds[j], 2);
      }
    }

    // Реальный проезд: прямая и смена полосы, без лаборатории.
    relax();
    G.playerS = 200;
    G.updateBiome(0);
    await frame();
    G.resetRoadside();
    G.speed = 70;
    G.controlMode = 'buttons';
    G.keys.gas = true;
    await sample('straight', 16);
    G.keys.right = true;
    await sample('shift-right', 10);
    G.keys.right = false;
    G.keys.left = true;
    await sample('shift-left', 10);
    G.keys.left = false;
    G.keys.gas = false;
    closeModal();

    return {
      stations: stations,
      widths: widths,
      calls: W.__decor.calls,
      raw: W.__decor.raw,
      started: G.started,
      ended: G.ended,
      playerS: G.playerS,
      firstSlot: { s: G.roadsideSlots[0].s, placedS: G.roadsideSlots[0].placedS }
    };
  })()`, true);

  const calls = out.calls || [];
  const byTag = {};
  for (const c of calls) {
    const t = c.tag.startsWith('fork') ? 'fork' : c.tag.startsWith('biome') ? 'biome' : c.tag;
    byTag[t] = (byTag[t] || 0) + 1;
  }
  const bad = calls.filter((c) => c.clear != null && c.clear < -0.05);
  const badByTag = {};
  for (const c of bad) badByTag[c.tag] = (badByTag[c.tag] || 0) + 1;

  const last = new Map();
  const jumps = [];
  for (const c of calls) {
    if (c.lat == null) continue;
    const p = last.get(c.uuid);
    if (p && c.parented && p.parented && Math.abs(c.s - p.s) < 5) {
      const dl = Math.abs(c.lat - p.lat);
      const dc = c.clear != null && p.clear != null ? Math.abs(c.clear - p.clear) : 0;
      if (dl > 0.3 || dc > 0.3) jumps.push({ uuid: c.uuid, fromTag: p.tag, tag: c.tag, ds: c.s - p.s, dlat: dl, dclear: dc, from: p.lat, to: c.lat });
    }
    last.set(c.uuid, c);
  }
  jumps.sort((a, b) => b.dlat - a.dlat);
  const jumpTags = {};
  for (const j of jumps) {
    const key = `${j.fromTag} -> ${j.tag}`;
    jumpTags[key] = (jumpTags[key] || 0) + 1;
  }

  console.log(JSON.stringify({
    stations: out.stations,
    widths: out.widths,
    callCount: calls.length,
    rawCalls: out.raw,
    started: out.started,
    ended: out.ended,
    playerS: out.playerS,
    firstSlot: out.firstSlot,
    byTag,
    minClear: (() => { const v = calls.map((c) => c.clear).filter((x) => x != null); return v.length ? Math.min(...v) : null; })(),
    violations: bad.length,
    badByTag,
    badExamples: bad.slice(0, 12),
    jumpCount: jumps.length,
    jumpTags,
    jumpExamples: jumps.slice(0, 20)
  }, null, 2));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
