const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 5280;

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
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?debug=1&probe23=2` });
    for (let i = 0; i < 200; i++) {
      await wait(150);
      if (await evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`).catch(() => false)) break;
    }

    const snap = () => evaluate(`(() => {
      const G = window.__bajaj.G;
      const bike = G.selectedBikeId;
      const card = id => {
        const el = document.querySelector('[data-customize-kind="sticker"][data-customize-option="' + id + '"]');
        if (!el) return null;
        return {
          detail: el.querySelector('.ds-choice-desc').textContent,
          disabled: el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'
        };
      };
      const msg = document.getElementById('customize-message');
      const bank = document.getElementById('customize-bank');
      return {
        bankPoints: G.bankPoints,
        bankChip: bank ? bank.textContent : null,
        owned: G.ownedStickers.slice(),
        pending: G.getStickerPlacements(bike).length,
        message: msg ? msg.textContent : null,
        forest: card('forest'),
        speed: card('speed'),
        panelCount: (document.querySelector('.customize-sticker-head span') || {}).textContent || null,
        previewMeshes: G.shopPreviewStickerGroup ? G.shopPreviewStickerGroup.children.length : -1
      };
    })()`);

    // Старт: сохранено 2 наклейки, денег 100.
    await evaluate(`(() => {
      const G = window.__bajaj.G;
      G.bankPoints = 100;
      G.renderBikeCustomization(G.selectedBikeId, 'sticker');
      return true;
    })()`);
    await wait(900);
    console.log('start', JSON.stringify(await snap()));

    const click = (sel) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return 'none';
      el.click();
      return 'ok';
    })()`);

    console.log('click forest (денег мало)', await click('[data-customize-kind="sticker"][data-customize-option="forest"]'));
    await wait(600);
    console.log('after poor', JSON.stringify(await snap()));

    // Даём денег и покупаем.
    await evaluate(`window.__bajaj.G.bankPoints = 1000`);
    console.log('click forest (деньги есть)', await click('[data-customize-kind="sticker"][data-customize-option="forest"]'));
    await wait(700);
    console.log('after buy', JSON.stringify(await snap()));

    // Заблокированная наклейка недоступна и не покупается.
    console.log('click speed (заблокирована)', await click('[data-customize-kind="sticker"][data-customize-option="speed"]'));
    await wait(400);
    console.log('after locked', JSON.stringify(await snap()));

    // Удаляем выбранную (forest добавилась и выбрана).
    console.log('click remove', await click('[data-customize-remove-sticker]'));
    await wait(700);
    console.log('after remove', JSON.stringify(await snap()));

    // Покупка остаётся, размещение откатывается.
    console.log('click cancel', await click('[data-customize-cancel]'));
    await wait(700);
    const afterCancel = await evaluate(`(() => {
      const G = window.__bajaj.G;
      return { screen: G.currentScreen, saved: G.getBikeCustomization(G.selectedBikeId).stickers.length, bank: G.bankPoints, owned: G.ownedStickers };
    })()`);
    console.log('after cancel', JSON.stringify(afterCancel));
  } finally {
    cdp.ws.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
