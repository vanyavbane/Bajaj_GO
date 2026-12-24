const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const page = list.find(t => t.type === 'page' && /^http/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    }
  };
  const send = (method, params = {}, timeout = 30000) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); reject(new Error('timeout ' + method)); }, timeout);
    pending.set(n, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); }
    });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression, awaitPromise = false) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  return { ws, send, evaluate };
}

(async () => {
  const cdp = await connect();
  const { evaluate } = cdp;
  try {
    const state = await evaluate(`(() => {
      const B = window.__bajaj, G = B.G;
      G.fuelM = 25000;
      G.cameraMode = 'third';
      G.startGame();
      G.syncVehicleAndCameraVisibility(false);
      B.fastForward(1);
      const third = {
        visible: G.bikeStickerGroup ? G.bikeStickerGroup.visible : null,
        count: G.bikeStickerGroup ? G.bikeStickerGroup.children.length : -1,
        worldY: G.bikeStickerGroup && G.bikeStickerGroup.children[0]
          ? G.bikeStickerGroup.children[0].getWorldPosition(new (G.bikeStickerGroup.children[0].position.constructor)()).y.toFixed(2)
          : null
      };
      G.cameraMode = 'first';
      G.syncVehicleAndCameraVisibility(false);
      const first = { visible: G.bikeStickerGroup ? G.bikeStickerGroup.visible : null };
      return { screen: G.currentScreen, third, first, errors: window.__bajaj.errors.slice(-5) };
    })()`, true);
    console.log(JSON.stringify(state, null, 2));
  } finally {
    cdp.ws.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
