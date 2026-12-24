const { connect } = require('./cdp.cjs');
const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const c = await connect();
  const { send, evaluate } = c;

  await send('Page.navigate', { url: 'http://127.0.0.1:5174/?debug=1&verify23=1' });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    await wait(150);
    ready = await evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`, true).catch(() => false);
    if (ready) break;
  }
  if (!ready) throw new Error('game not ready');

  const info = await evaluate(`(() => {
    const G = window.__bajaj.G;
    return {
      bike: G.selectedBikeId,
      owned: G.ownedBikes,
      bank: G.bankPoints,
      hasErrors: Array.isArray(window.__bajaj.errors),
      hasRender: typeof G.renderBikeCustomization === 'function'
    };
  })()`, true);
  console.log('info', JSON.stringify(info));

  // Чистое состояние: деньги и наклейки.
  const reset = await evaluate(`(() => {
    const G = window.__bajaj.G;
    localStorage.removeItem('bajajGO_customization');
    G.bankPoints = 800;
    G.ownedStickers = [];
    G.bikeCustomization = {};
    G.saveGarage();
    G.saveBikeCustomization && G.saveBikeCustomization();
    G.renderBikeCustomization(G.selectedBikeId, 'sticker');
    return { bike: G.selectedBikeId, bank: G.bankPoints };
  })()`, true);
  console.log('reset', JSON.stringify(reset));
  await wait(600);

  const click = async (selector) => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return 'нет ' + ${JSON.stringify(selector)};
    el.click();
    return 'ok';
  })()`, true);

  console.log('heart', await click('[data-customize-kind="sticker"][data-customize-option="heart"]'));
  await wait(500);
  console.log('desert', await click('[data-customize-kind="sticker"][data-customize-option="desert"]'));
  await wait(700);

  let state = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const bike = G.selectedBikeId;
    return {
      bank: G.bankPoints,
      owned: G.ownedStickers,
      pending: G.getStickerPlacements(bike).map(p => ({ id: p.id, x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) })),
      meshes: G.shopPreviewStickerGroup ? G.shopPreviewStickerGroup.children.length : -1,
      errors: window.__bajaj.errors ? window.__bajaj.errors.slice(-4) : []
    };
  })()`, true);
  console.log('after add', JSON.stringify(state));

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('.build-temp/verify23-customize.png', Buffer.from(shot1.data, 'base64'));

  // Перетаскивание: ищем точку на корпусе, куда попадает луч.
  const rect = await evaluate(`(() => {
    const c = document.querySelector('#shop-preview canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  })()`, true);
  console.log('canvas rect', JSON.stringify(rect));

  const placementsBefore = await evaluate(`window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).map(p => [p.x, p.y, p.z])`, true);
  const candidates = [[0.5, 0.55], [0.5, 0.5], [0.45, 0.6], [0.55, 0.42], [0.5, 0.65], [0.42, 0.45]];
  let dragged = false;
  for (const [fx, fy] of candidates) {
    if (!rect) break;
    const x0 = Math.round(rect.x + rect.w * fx);
    const y0 = Math.round(rect.y + rect.h * fy);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + i * 12, y: y0 - i * 5, button: 'left', buttons: 1 });
      await wait(30);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + 72, y: y0 - 30, button: 'left', clickCount: 1 });
    await wait(300);
    const after = await evaluate(`window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).map(p => [p.x, p.y, p.z])`, true);
    const changed = after.some((p, i) => Math.abs(p[0] - placementsBefore[i][0]) > 1e-4 || Math.abs(p[1] - placementsBefore[i][1]) > 1e-4 || Math.abs(p[2] - placementsBefore[i][2]) > 1e-4);
    console.log('drag attempt', fx, fy, JSON.stringify(after), changed ? 'CHANGED' : 'same');
    if (changed) { dragged = true; break; }
  }
  console.log('dragged', dragged);

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('.build-temp/verify23-dragged.png', Buffer.from(shot2.data, 'base64'));

  // Сохранение.
  console.log('save', await click('[data-customize-save]'));
  await wait(700);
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
      errors: window.__bajaj.errors ? window.__bajaj.errors.slice(-4) : []
    };
  })()`, true);
  console.log('after save', JSON.stringify(state));

  // Перезагрузка и проверка восстановления.
  await send('Page.reload');
  ready = false;
  for (let i = 0; i < 100; i++) {
    await wait(150);
    ready = await evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`, true).catch(() => false);
    if (ready) break;
  }
  state = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const bike = G.selectedBikeId;
    const saved = G.getBikeCustomization(bike);
    return { bank: G.bankPoints, savedCount: saved.stickers.length, owned: G.ownedStickers };
  })()`, true);
  console.log('after reload', JSON.stringify(state));

  // Отмена несохранённого изменения.
  await evaluate(`window.__bajaj.G.renderBikeCustomization(window.__bajaj.G.selectedBikeId, 'sticker')`, true);
  await wait(500);
  console.log('smile', await click('[data-customize-kind="sticker"][data-customize-option="smile"]'));
  await wait(500);
  const beforeCancel = await evaluate(`window.__bajaj.G.getStickerPlacements(window.__bajaj.G.selectedBikeId).length`, true);
  console.log('cancel', await click('[data-customize-cancel]'));
  await wait(600);
  state = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const bike = G.selectedBikeId;
    return {
      screen: G.currentScreen,
      pendingAfterCancel: G.getStickerPlacements(bike).length,
      savedCount: G.getBikeCustomization(bike).stickers.length
    };
  })()`, true);
  console.log('cancel check (before ' + beforeCancel + ')', JSON.stringify(state));

  // Игрок в третьем лице: наклейки должны быть на мотоцикле.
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
  })()`, true);
  await wait(900);
  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('.build-temp/verify23-ride.png', Buffer.from(shot3.data, 'base64'));

  console.log('done');
  c.ws.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
