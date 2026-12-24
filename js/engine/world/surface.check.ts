import { assert } from '../check.ts';
import type { BiomeId } from './biomeTypes.ts';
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
assert(inTunnel.headwindMs === 0, 'в тоннеле нет и встречного');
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

// 2б. Ветер дует в мире: разворот дороги меняет встречный на попутный.
const windy = (heading: number, roof = 0) =>
  worldContactAt({
    biomeFrom: 'field',
    weatherWet: 0,
    grade: 0,
    curvature: 0,
    s: 0,
    heading,
    windCourse: Math.PI,
    roof,
  });
assert(windy(0).headwindMs > 3 && Math.abs(windy(0).crosswindMs) < 0.01, 'ветер навстречу — в лицо');
assert(windy(Math.PI).headwindMs < -3, 'развернулся — в спину');
assert(windy(Math.PI / 2).crosswindMs > 3 && windy(-Math.PI / 2).crosswindMs < -3, 'поперёк — толкает вбок');
assert(windy(0, 1).headwindMs === 0, 'под сводом ветра нет');

// 2в. У каждого биома свой ветер: разброс силы и направления за 2 км дороги.
const wander = (biomeFrom: BiomeId) => {
  const side: number[] = [];
  const force: number[] = [];
  for (let s = 0; s < 2000; s += 10) {
    const c = worldContactAt({ biomeFrom, weatherWet: 0, grade: 0, curvature: 0, s, time: s / 40, windCourse: 0 });
    side.push(c.crosswindMs);
    force.push(Math.hypot(c.crosswindMs, c.headwindMs));
  }
  return { swing: Math.max(...side) - Math.min(...side), calm: Math.min(...force) / Math.max(...force) };
};
assert(wander('mountain').swing > wander('field').swing * 4, 'в горах ветер крутит, в поле дует с одной стороны');
assert(wander('field').calm > 0.7 && wander('city').calm < 0.3, 'в поле ветер ровный, в городе порывами');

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
