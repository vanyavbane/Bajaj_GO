import { assert } from '../check.ts';
import { BIOME_SURFACES, worldContactAt } from './surface.ts';

// 1. Под сводом всегда сухо, на развязке тоннеля свода нет — дождь достаёт.
const atJunction = worldContactAt({ biomeFrom: 'tunnel', weatherWet: 1, grade: 0, curvature: 0, s: 200 });
assert(atJunction.wet === 1, `без свода дождь достаёт до дороги: wet=${atJunction.wet}`);
// Тоннель и безветренный даже в ливень снаружи.
const inTunnel = worldContactAt({
  biomeFrom: 'tunnel',
  weatherWet: 1,
  roof: 1,
  grade: 0,
  curvature: 0,
  s: 200,
  time: 5,
});
assert(inTunnel.wet === 0, `в тоннеле должно быть сухо: wet=${inTunnel.wet}`);
assert(inTunnel.crosswindMs === 0, 'в тоннеле нет бокового ветра');
assert(inTunnel.surfaceKind === 'tunnel', 'тип покрытия — tunnel');

// 2. Вантовый мост: сильный ветер и заметные стыки по сравнению с МКАД.
const onBridge = worldContactAt({
  biomeFrom: 'cable_bridge',
  weatherWet: 0.5,
  grade: 0,
  curvature: 0,
  s: 100,
  time: 2,
});
const onMkad = worldContactAt({
  biomeFrom: 'mkad',
  weatherWet: 0.5,
  grade: 0,
  curvature: 0,
  s: 100,
  time: 2,
});
assert(onBridge.crosswindMs > onMkad.crosswindMs * 2, 'на вантовом мосту боковой ветер значительно сильнее');
assert(onBridge.bumpAmpM > onMkad.bumpAmpM * 2, 'на мосту заметнее стыки покрытия');
assert(BIOME_SURFACES.mkad.gripMul > BIOME_SURFACES.forest.gripMul, 'МКАД цепче лесной дороги');

// 3. Обочина резко снижает сцепление и увеличивает сопротивление качению.
const onShoulder = worldContactAt({
  biomeFrom: 'city',
  weatherWet: 0,
  grade: 0,
  curvature: 0,
  s: 50,
  shoulderFrac: 1,
});
assert(onShoulder.onShoulder && onShoulder.surfaceKind === 'shoulder', 'обочина распознана');
assert(onShoulder.gripMul < 0.7, `на обочине низкое сцепление: ${onShoulder.gripMul}`);
assert(onShoulder.rollMul > 3, `на обочине высокое сопротивление качению: ${onShoulder.rollMul}`);

// 4. Плавный переход между биомами (дождь снаружи → сухой тоннель).
const midEntry = worldContactAt({
  biomeFrom: 'city',
  biomeTo: 'tunnel',
  biomeT: 0.5,
  weatherWet: 1,
  roof: 0.5,
  grade: 0,
  curvature: 0,
  s: 10,
});
assert(Math.abs(midEntry.wet - 0.5) < 0.01, `плавное высыхание на въезде в тоннель: ${midEntry.wet}`);
