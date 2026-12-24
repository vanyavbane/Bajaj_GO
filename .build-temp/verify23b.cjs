const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 5280;

async function connect() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const page = list.find(t => t.type === 'page' && /^http/.test(t.url));
  if (!page) throw new Error('page not found: ' + list.map(t => t.url).join(', '));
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
  for (let i = 0; i < 200; i++) {
    await wait(150);
    const ok = await cdp.evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`).catch(() => false);
    if (ok) return true;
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
      events.push('EXC ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');

  try {
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?debug=1&verify23=2` });
    if (!await waitReady(cdp)) throw new Error('game not ready');

    const info = await evaluate(`(() => {
      const G = window.__bajaj.G;
      return { bike: G.selectedBikeId, bank: G.bankPoints, hasErrors: Array.isArray(window.__bajaj.errors) };
    })()`);
    console.log('info', JSON.stringify(info));

    const reset = await evaluate(`(() => {
      const G = window.__bajaj.G;
      localStorage.removeItem('bajajGO_customization');
      G.bankPoints = 800;
      G.ownedStickers = [];
      G.bikeCustomization = {};
      G.saveGarage();
      if (G.saveBikeCustomization) G.saveBikeCustomization();
      G.renderBikeCustomization(G.selectedBikeId, 'sticker');
      return { bike: G.selectedBikeId, bank: G.bankPoints };
    })()`);
    console.log('reset', JSON.stringify(reset));
    await wait(800);

    const click = (selector) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return 'нет ' + ${JSON.stringify(selector)};
      el.click();
      return 'ok';
    })()`);

    console.log('heart', await click('[data-customize-kind="sticker"][data-customize-option="heart"]'));
    await wait(700);
    console.log('desert', await click('[data-customize-kind="sticker"][data-customize-option="desert"]'));
    await wait(900);

    let state = await evaluate(`(() => {
      const G = window.__bajaj.G;
      return {
        bank: G.bankPoints,
        owned: G.ownedStickers,
        pending: G.getStickerPlacements(G.selectedBikeId).map(p => ({ id: p.id, x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) })),
        meshes: G.shopPreviewStickerGroup ? G.shopPreviewStickerGroup.children.length : -1,
        groupVisible: G.shopPreviewStickerGroup ? G.shopPreviewStickerGroup.visible : null,
        errors: window.__bajaj.errors.slice(-4)
      };
    })()`);
    console.log('after add', JSON.stringify(state));

    let shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('.build-temp/verify23-customize.png', Buffer.from(shot.data, 'base64'));

    const rect = await evaluate(`(() => {
      const c = document.querySelector('#shop-preview canvas');
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
    console.log('canvas rect', JSON.stringify(rect));

    const before = await evaluate(`JSON.stringify(window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).map(p => [p.x, p.y, p.z]))`);
    let dragged = false;
    if (rect) {
      const candidates = [[0.5, 0.55], [0.5, 0.5], [0.45, 0.6], [0.55, 0.42], [0.5, 0.65], [0.42, 0.45], [0.5, 0.35]];
      for (const [fx, fy] of candidates) {
        const x0 = Math.round(rect.x + rect.w * fx);
        const y0 = Math.round(rect.y + rect.h * fy);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
        for (let i = 1; i <= 6; i++) {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + i * 14, y: y0 - i * 6, button: 'left', buttons: 1 });
          await wait(35);
        }
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + 84, y: y0 - 36, button: 'left', clickCount: 1 });
        await wait(400);
        const after = await evaluate(`JSON.stringify(window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).map(p => [p.x, p.y, p.z]))`);
        const changed = after !== before;
        console.log('drag attempt', fx, fy, changed ? 'CHANGED' : 'same');
        if (changed) { dragged = true; break; }
      }
    }
    console.log('dragged', dragged);

    shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('.build-temp/verify23-dragged.png', Buffer.from(shot.data, 'base64'));

    console.log('save', await click('[data-customize-save]'));
    await wait(900);
    state = await evaluate(`(() => {
      const G = window.__bajaj.G;
      const bike = G.selectedBikeId;
      const saved = G.getBikeCustomization(bike);
      const raw = JSON.parse(localStorage.getItem('bajajGO_customization') || 'null');
      return {
        screen: G.currentScreen,
        bank: G.bankPoints,
        savedCount: saved.stickers.length,
        rawCount: raw && raw.bikeCustomization[bike] ? raw.bikeCustomization[bike].stickers.length : -1,
        owned: raw ? raw.ownedStickers : null,
        playerMeshes: G.bikeStickerGroup ? G.bikeStickerGroup.children.length : -1,
        errors: window.__bajaj.errors.slice(-4)
      };
    })()`);
    console.log('after save', JSON.stringify(state));

    await send('Page.reload');
    if (!await waitReady(cdp)) throw new Error('game not ready after reload');
    state = await evaluate(`(() => {
      const G = window.__bajaj.G;
      const bike = G.selectedBikeId;
      return { bank: G.bankPoints, savedCount: G.getBikeCustomization(bike).stickers.length, owned: G.ownedStickers };
    })()`);
    console.log('after reload', JSON.stringify(state));

    await evaluate(`window.__bajaj.G.renderBikeCustomization(window.__bajaj.G.selectedBikeId, 'sticker')`);
    await wait(800);
    console.log('smile', await click('[data-customize-kind="sticker"][data-customize-option="smile"]'));
    await wait(700);
    const beforeCancel = await evaluate(`window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).length`);
    console.log('cancel', await click('[data-customize-cancel]'));
    await wait(900);
    state = await evaluate(`(() => {
      const G = window.__bajaj.G;
      const bike = G.selectedBikeId;
      return {
        screen: G.currentScreen,
        pendingAfterCancel: G.getStickerPlacements(bike).length,
        savedCount: G.getBikeCustomization(bike).stickers.length,
        errors: window.__bajaj.errors.slice(-4)
      };
    })()`);
    console.log('cancel check (before ' + beforeCancel + ')', JSON.stringify(state));

    await evaluate(`(() => {
      const B = window.__bajaj, G = B.G;
      G.fuelM = 25000;
      G.cameraMode = 'third';
      G.startGame();
      G.syncVehicleAndCameraVisibility(false);
      B.setKeys({ gas: true });
      G.speed = 60;
      B.fastForward(2);
      if (G.renderFrame) G.renderFrame(1 / 60);
      return true;
    })()`);
    await wait(1100);
    shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('.build-temp/verify23-ride.png', Buffer.from(shot.data, 'base64'));

    console.log('exceptions', JSON.stringify(events.slice(0, 8)));
    console.log('done');
  } finally {
    cdp.ws.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
