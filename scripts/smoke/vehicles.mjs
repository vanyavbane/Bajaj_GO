// smoke: машины трафика. Колёса стоят внутри кузова, зеркала есть с обеих сторон.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function vehicles(t) {
  const { G, issues, step } = t;
  step('машины');
  const spanX = (root) => {
    let min = Infinity;
    let max = -Infinity;
    root.traverse((o) => {
      if (!o.isMesh || !o.parent) return;
      o.geometry.computeBoundingBox();
      const box = o.geometry.boundingBox;
      const m = o.matrixWorld.clone().premultiply(root.matrixWorld.clone().invert());
      const own = box.clone().applyMatrix4(m);
      min = Math.min(min, own.min.x);
      max = Math.max(max, own.max.x);
    });
    return { min, max };
  };
  const seen = new Set();
  for (const { model } of G.trafficPool) {
    if (seen.has(model.type)) continue;
    seen.add(model.type);
    model.root.updateMatrixWorld(true);
    for (const wheel of model.wheels) {
      const own = spanX(wheel);
      const out = Math.abs(wheel.parent.position.x) + Math.max(-own.min, own.max) - model.halfWidth;
      if (out > 0.06) issues.push(model.type + ': колесо торчит за кузов на ' + out.toFixed(2) + ' м');
    }
    const body = spanX(model.hiDetail);
    if (Math.abs(body.min + body.max) > 0.1)
      issues.push(model.type + ': борта разные, ' + body.min.toFixed(2) + ' и ' + body.max.toFixed(2));
  }
  if (!seen.size) issues.push('в трафике нет ни одной машины');
}
