const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 5280;

async function connect() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const page = list.find(t => t.type === 'page' && /^http/.test(t.url));
  if (!page) throw new Error('page not found');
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

async function waitReady(cdp) {
  for (let i = 0; i < 250; i++) {
    await wait(150);
    if (await cdp.evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`).catch(() => false)) return true;
  }
  return false;
}

(async () => {
  const cdp = await connect();
  const { send, evaluate } = cdp;
  const events = [];
  cdp.ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      events.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');
  try {
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?debug=1&ring23=1` });
    if (!await waitReady(cdp)) throw new Error('game not ready');

    const click = (selector) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return 'нет';
      el.click();
      return 'ok';
    })()`);

    await evaluate(`(() => {
      const G = window.__bajaj.G;
      localStorage.removeItem('bajajGO_customization');
      G.bankPoints = 900;
      G.ownedStickers = [];
      G.bikeCustomization = {};
      G.saveGarage();
      if (G.saveBikeCustomization) G.saveBikeCustomization();
      G.renderBikeCustomization(G.selectedBikeId, 'sticker');
      return true;
    })()`);
    await wait(900);

    const ringState = () => evaluate(`(() => {
      const G = window.__bajaj.G;
      const group = G.shopPreviewStickerGroup;
      return Array.from(group.children).map((mesh) => {
        const ring = mesh.getObjectByName('stickerSelection');
        return {
          uid: mesh.userData.stickerUid,
          id: mesh.name,
          ring: !!ring,
          ringVisible: ring ? ring.visible : null,
          ringOrder: ring ? ring.renderOrder : null
        };
      });
    })()`);

    console.log('heart', await click('[data-customize-kind="sticker"][data-customize-option="heart"]'));
    await wait(700);
    console.log('after heart', JSON.stringify(await ringState()));
    console.log('desert', await click('[data-customize-kind="sticker"][data-customize-option="desert"]'));
    await wait(800);
    console.log('after desert', JSON.stringify(await ringState()));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('.build-temp/verify23-ring.png', Buffer.from(shot.data, 'base64'));

    const rect = await evaluate(`(() => { const c = document.querySelector('#shop-preview canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    const before = await evaluate(`JSON.stringify(window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).map(p => [p.uid, +p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]))`);
    let dragged = false;
    if (rect) {
      for (const [fx, fy] of [[0.5, 0.55], [0.5, 0.5], [0.45, 0.6]]) {
        const x0 = Math.round(rect.x + rect.w * fx);
        const y0 = Math.round(rect.y + rect.h * fy);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
        for (let i = 1; i <= 5; i++) {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + i * 14, y: y0 - i * 6, button: 'left', buttons: 1 });
          await wait(35);
        }
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + 70, y: y0 - 30, button: 'left', clickCount: 1 });
        await wait(350);
        const after = await evaluate(`JSON.stringify(window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).map(p => [p.uid, +p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]))`);
        if (after !== before) { dragged = true; break; }
      }
    }
    console.log('dragged', dragged);
    console.log('after drag', JSON.stringify(await ringState()));
    console.log('selected', await evaluate(`window.__bajaj.G.getSelectedStickerUid()`));
    console.log('exceptions', JSON.stringify(events.slice(0, 5)));
  } finally {
    cdp.ws.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
