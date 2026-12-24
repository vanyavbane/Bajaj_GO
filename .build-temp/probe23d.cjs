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
  const { send, evaluate } = cdp;
  try {
    // Старый формат задачи 22: одна наклейка строкой, без массива и без ownedStickers.
    await evaluate(`localStorage.setItem('bajajGO_customization', JSON.stringify({
      bikeCustomization: {
        boxer100es: { color: null, sticker: 'mountain', exhaust: 'stock', headlight: 'halogen', tires: 'road' }
      }
    }))`);
    await send('Page.reload');
    for (let i = 0; i < 200; i++) {
      await wait(150);
      if (await evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`).catch(() => false)) break;
    }
    const state = await evaluate(`(() => {
      const G = window.__bajaj.G;
      const cfg = G.getBikeCustomization('boxer100es');
      return {
        stickers: cfg.stickers.map(s => ({ id: s.id, x: +s.x.toFixed(2), nx: s.nx, uid: s.uid })),
        legacyField: cfg.sticker,
        owned: G.ownedStickers,
        errors: window.__bajaj.errors.slice(-3)
      };
    })()`);
    console.log(JSON.stringify(state, null, 2));
  } finally {
    cdp.ws.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
