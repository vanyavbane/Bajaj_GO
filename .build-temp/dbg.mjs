const targets = await fetch('http://127.0.0.1:9222/json/list').then((r) => r.json());
const target = targets.find((item) => item.type === 'page' && item.url.includes('5174'));
if (!target) throw new Error('page not found');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let seq = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (!msg.id || !pending.has(msg.id)) return;
  const { resolve, reject } = pending.get(msg.id);
  pending.delete(msg.id);
  if (msg.error) reject(new Error(JSON.stringify(msg.error)));
  else resolve(msg.result);
};
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + (r.exceptionDetails.exception?.description ?? ''));
  return r.result.value;
}
console.log(JSON.stringify(await evaluate(`(() => {
  const G = window.__bajaj.G;
  return {
    globals: { playerS: G.playerS, forkLabD: G.forkLabD, forkLabChoice: G.forkLabChoice,
      biome: G.currentBiome, pending: G.pendingBiome, uiModal: G.uiModal,
      state: G.biomeState, split: G.splitState },
    stations: [110, 1110, 1300, 1460, 2010].map((s) => {
      const road = G.roadsAt(s);
      return { s, laneId: road.lanes.id, count: road.lanes.count, half: road.half, axis: road.axis,
        weights: G.biomeWeightsAtS(s), biomeAtS: G.biomeWeightsAtS(s).indexOf(1),
        split: G.splitState };
    }),
  };
})()`), null, 2));
ws.close();
