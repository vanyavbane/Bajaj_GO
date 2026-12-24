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
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?debug=1&probe23=1` });
    for (let i = 0; i < 200; i++) {
      await wait(150);
      if (await evaluate(`!!window.__bajaj && !!document.getElementById('mm-start')`).catch(() => false)) break;
    }
    await evaluate(`window.__bajaj.G.renderBikeCustomization(window.__bajaj.G.selectedBikeId, 'sticker')`);
    await wait(900);

    const result = await evaluate(`(async () => {
      const threeUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /deps\\/three\\.js/.test(n));
      if (!threeUrl) return { error: 'three url not found' };
      const THREE = await import(threeUrl);
      const G = window.__bajaj.G;
      const group = G.shopPreviewStickerGroup;
      if (!group) return { error: 'no preview sticker group' };
      const root = group.parent;
      const bikeId = G.shopPreviewId;
      const size = G.getStickerSize ? G.getStickerSize(bikeId) : null;
      root.updateWorldMatrix(true, true);
      const out = [];
      for (const mesh of group.children) {
        if (!mesh.userData || !mesh.userData.stickerUid) continue;
        const wp = new THREE.Vector3();
        const wq = new THREE.Quaternion();
        const ws = new THREE.Vector3();
        mesh.getWorldPosition(wp);
        mesh.getWorldQuaternion(wq);
        mesh.getWorldScale(ws);
        const wn = new THREE.Vector3(0, 0, 1).applyQuaternion(wq).normalize();
        const origin = wp.clone().addScaledVector(wn, 0.002);
        const ray = new THREE.Raycaster(origin, wn.clone().negate(), 0, 0.5);
        const hits = ray.intersectObject(root, true).filter(h =>
          h.object !== mesh && !(h.object.userData && h.object.userData.stickerUid));
        out.push({
          id: mesh.userData.stickerUid,
          local: mesh.position.toArray().map(n => +n.toFixed(3)),
          world: wp.toArray().map(n => +n.toFixed(3)),
          normal: wn.toArray().map(n => +n.toFixed(3)),
          scale: +ws.x.toFixed(3),
          gap: hits.length ? +hits[0].distance.toFixed(4) : null,
          front: hits.length ? hits[0].face.normal.toArray().map(n => +n.toFixed(2)) : null
        });
      }
      const box = new THREE.Box3().setFromObject(root);
      return {
        bikeId, size,
        preview: { min: box.min.toArray().map(n => +n.toFixed(3)), max: box.max.toArray().map(n => +n.toFixed(3)) },
        stickers: out
      };
    })()`, true);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    cdp.ws.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
