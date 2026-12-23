import { assert, log } from '../check.ts';
import {
  BIOME_NEXT,
  BIOMES,
  biomeDifficultyLabel,
  biomeRewardMultiplier,
  laneLayoutOf,
  storedBiomeIndex,
  storedVisits,
  transitionIndexes,
} from './biomes.ts';
import { defaultRunOffset, directionEdge, lanesOf, offsetDirection, outerLane, roadFrom } from '../road/lanes.ts';
import { stepTrafficCar } from '../traffic/traffic.ts';

const ids = ['city', 'field', 'forest', 'mountain', 'mkad', 'embankment', 'cable_bridge', 'tunnel'] as const;
assert(BIOMES.length === ids.length, 'в каталоге восемь локаций, порядок совпадает с сохранением');
for (let i = 0; i < ids.length; i++) {
  assert(BIOMES[i]?.id === ids[i], `порядок каталога держит сохранённые индексы, позиция ${i}`);
}

for (const biome of BIOMES) {
  assert(biome.speeds.length === biome.lanes, `${biome.id}: скоростей столько же, сколько полос`);
  const layout = laneLayoutOf(biome);
  assert(layout.offsets.length === biome.lanes, `${biome.id}: смещение у каждой полосы`);
  assert(layout.oncomingCount === biome.oncoming, `${biome.id}: встречные совпадают`);
  assert(Math.abs(layout.width - biome.lanes * biome.laneWidth) < 1e-9, `${biome.id}: ширина полотна`);
  assert(layout.startLane === layout.offsets[layout.count - 1], `${biome.id}: старт на крайней попутной`);
  const next = BIOME_NEXT[biome.id];
  assert(next[0] !== biome.id && next[1] !== biome.id && next[0] !== next[1], `${biome.id}: два чужих перехода`);
}

const city = laneLayoutOf(BIOMES[0]!);
const mountain = laneLayoutOf(BIOMES[3]!);
const mkad = laneLayoutOf(BIOMES[4]!);
const embankment = laneLayoutOf(BIOMES[5]!);
assert(city.lanes.length === city.count, 'город собран из своих полос');
assert(
  city.lanes.every((lane, i) => lane.index === i && lane.offset === city.offsets[i] && lane.speed === city.speeds[i]),
  'списки города повторяют его полосы'
);
assert(
  city.lanes.filter((lane) => lane.direction === 'against').length === city.oncomingCount,
  'встречные города — полосы, собранные навстречу'
);
const swapped = roadFrom(
  [
    { offset: 7.125, speed: 55, direction: 'with' },
    { offset: -7.125, speed: 40, direction: 'against' },
    { offset: 2.375, speed: 70, direction: 'with' },
    { offset: -2.375, speed: 60, direction: 'against' },
  ],
  4.75
);
assert(
  swapped.lanes.map((lane) => lane.offset).join() === city.offsets.join(),
  'дорога собирается из полос слева направо'
);
assert(swapped.way === 'two-way' && swapped.oncomingCount === 2, 'ход дороги читается из её полос');
const odd = roadFrom(
  [
    { offset: 4, speed: 30, direction: 'against' },
    { offset: -4, speed: 30, direction: 'with' },
  ],
  4
);
assert(odd.way === 'two-way' && odd.oncomingCount === 0, 'встречная справа не становится левым рядом');
assert(
  odd.lanes[0]?.direction === 'with' && odd.lanes[1]?.direction === 'against',
  'направление полосы читается у её дороги'
);
assert(city.count === 4 && city.oncomingCount === 2, 'город: 4 полосы, 2 встречные');
assert(mountain.count === 2 && mountain.oncomingCount === 1, 'горы: 2 полосы, 1 встречная');
assert(mkad.count === 8 && mkad.oncomingCount === 4 && mkad.width === 34.4, 'МКАД: 8 полос по 4.3 м');
assert(embankment.count === 4 && embankment.oncomingCount === 2, 'набережная: 4 полосы, 2 встречные');
assert(embankment.speeds.join() === city.speeds.join(), 'набережная: скорости как в городе');
const bridgeLayout = laneLayoutOf(BIOMES[6]!);
assert(bridgeLayout.count === 4 && bridgeLayout.oncomingCount === 2, 'мост: 4 полосы, 2 встречные');
assert(
  bridgeLayout.lanes.slice(0, 2).every((lane) => lane.direction === 'against') &&
    bridgeLayout.lanes.slice(2).every((lane) => lane.direction === 'with'),
  'мост: две встречные слева, две попутные справа'
);
const tunnel = laneLayoutOf(BIOMES[7]!);
assert(tunnel.count === 4 && tunnel.oncomingCount === 2, 'тоннель: 4 полосы, 2 встречные');
assert(
  tunnel.lanes.slice(0, 2).every((lane) => lane.direction === 'against') &&
    tunnel.lanes.slice(2).every((lane) => lane.direction === 'with'),
  'тоннель: две встречные слева, две попутные справа'
);
assert(
  transitionIndexes().every((pair) => pair.length === 2),
  'у каждой развилки два индекса'
);
assert(
  BIOMES.every((biome) => biome.road.x.length > 0 && biome.road.y.length > 0 && biome.sky.fogMul > 0),
  'у каждой локации свои волны и небо'
);
assert(
  BIOMES.every((biome) => biome.signs.length > 0 && biome.boards.length > 0),
  'у каждой локации свои указатели и щиты'
);
assert(BIOMES[0]!.signs === BIOMES[4]!.signs && BIOMES[0]!.signArrows === 2, 'город и МКАД делят список съездов');
assert(BIOMES[5]!.signs[0]?.title !== BIOMES[0]!.signs[0]?.title, 'набережная не берёт указатели города');
assert(BIOME_NEXT.city[0] === 'mountain' && BIOME_NEXT.city[1] === 'mkad', 'город ведёт в горы и на МКАД');
assert(BIOME_NEXT.mountain[0] === 'tunnel' && BIOME_NEXT.mountain[1] === 'forest', 'горы ведут в тоннель и лес');
assert(
  BIOME_NEXT.tunnel[0] === 'embankment' && BIOME_NEXT.tunnel[1] === 'field',
  'тоннель ведёт к набережной и в поля'
);
assert(
  BIOME_NEXT.embankment[0] === 'city' && BIOME_NEXT.embankment[1] === 'cable_bridge',
  'набережная ведёт в город и на вантовый мост'
);
assert(
  BIOMES.every((biome) => biome.route === true),
  'все локации каталога стоят на маршруте'
);
const decorOf = {
  city: 'roadside',
  field: 'slots',
  forest: 'forest',
  mountain: 'mountain',
  mkad: 'slots',
  embankment: 'embankment',
  cable_bridge: 'cable_bridge',
  tunnel: 'tunnel',
} as const;
for (const biome of BIOMES) {
  assert(biome.decor === decorOf[biome.id], `${biome.id}: декор записан в каталоге`);
}
assert(
  storedBiomeIndex('forest') === 2 && storedBiomeIndex(2) === 2 && storedBiomeIndex('2') === 2,
  'имя и старый номер читаются как одна локация'
);
assert(
  storedBiomeIndex('shore') == null && storedBiomeIndex(9) == null && storedBiomeIndex(-1) == null,
  'чужое имя и номер вне каталога не становятся локацией'
);
const visits = storedVisits({ forest: 2, city: 1 });
assert(visits[0] === 1 && visits[2] === 2 && visits[1] === 0, 'счётчики читаются по имени');
assert(storedVisits([0, 1, 2]).join() === '0,1,2,0,0,0,0,0', 'старый массив счётчиков остаётся по номерам');
for (const biome of BIOMES) {
  for (const target of BIOME_NEXT[biome.id]) {
    assert(BIOMES.find((item) => item.id === target)?.route === true, `${biome.id} не предлагает локацию вне маршрута`);
  }
}

/* ---------- Полосы ---------- */
const cityLanes = lanesOf({ ...laneLayoutOf(BIOMES[0]!), way: 'two-way' });
assert(
  offsetDirection(cityLanes, -8) === 'against' && offsetDirection(cityLanes, 8) === 'with',
  'левее границы ход встречный, правее попутный'
);
assert(directionEdge(cityLanes) === 0, 'граница хода города по оси');
const rampLanes = lanesOf({ offsets: [0], speeds: [60], oncomingCount: 0, way: 'one-way' });
assert(rampLanes[0]?.direction === 'with', 'полоса съезда едет вперёд');
assert(directionEdge(rampLanes) == null, 'у съезда нет границы встречного хода');
assert(
  outerLane(rampLanes, 'right', 'with')?.offset === 0 && defaultRunOffset(rampLanes) === 0,
  'единственная полоса съезда — она же крайняя'
);
const meetLanes = lanesOf({ offsets: [-6, -2, 2, 6], oncomingCount: 2, way: 'two-way' });
const meet = stepTrafficCar(
  {
    laneIdx: 0,
    targetLaneIdx: 0,
    lateralOffset: -6,
    speedKmh: 36,
    changingLane: false,
    flashReactTimer: 0,
    steerAngle: 0,
  },
  0.5,
  meetLanes
);
assert(meet.ds < 0 && meet.oncoming, 'на двусторонней встречная едет навстречу');
const merged = stepTrafficCar(
  {
    laneIdx: 0,
    targetLaneIdx: 2,
    lateralOffset: -6,
    speedKmh: 36,
    changingLane: true,
    flashReactTimer: 0,
    steerAngle: 0,
  },
  0.5,
  lanesOf({ offsets: [-6, -2, 2, 6], oncomingCount: 0, way: 'one-way' }),
  1
);
assert(merged.ds > 0 && !merged.oncoming, 'на съезде бывшая встречная едет вперёд и перестраивается');

/* ---------- Сложность биомов и множитель награды ---------- */
for (const biome of BIOMES) {
  assert(
    Number.isFinite(biome.difficulty) && biome.difficulty >= 0 && biome.difficulty <= 100,
    `${biome.id}: сложность в диапазоне 0–100`
  );
}
const mountainBiome = BIOMES.find((b) => b.id === 'mountain')!;
const fieldBiome = BIOMES.find((b) => b.id === 'field')!;
assert(
  BIOMES.every((b) => b.id === 'mountain' || mountainBiome.difficulty > b.difficulty),
  'Горы — самая сложная локация каталога'
);
assert(
  BIOMES.every((b) => b.id === 'field' || fieldBiome.difficulty < b.difficulty),
  'Поля — самая спокойная локация каталога'
);
assert(Math.abs(biomeRewardMultiplier(0) - 1) < 1e-9, 'при 0% сложности множитель 1.0×');
assert(Math.abs(biomeRewardMultiplier(100) - 1.8) < 1e-9, 'при 100% сложности множитель 1.8×');
assert(
  Math.abs(biomeRewardMultiplier(-25) - 1) < 1e-9 &&
    Math.abs(biomeRewardMultiplier(150) - 1.8) < 1e-9 &&
    Math.abs(biomeRewardMultiplier(Number.NaN) - 1) < 1e-9,
  'множитель безопасно ограничивает значения вне 0–100 и NaN'
);
assert(
  biomeRewardMultiplier(mountainBiome.difficulty) > biomeRewardMultiplier(fieldBiome.difficulty),
  'награда в горах заметно выше, чем в полях'
);
const samples = [0, 20, 35, 45, 50, 55, 65, 78, 92, 100];
for (let i = 1; i < samples.length; i++) {
  assert(
    biomeRewardMultiplier(samples[i]!) > biomeRewardMultiplier(samples[i - 1]!),
    `множитель строго растёт от ${samples[i - 1]}% к ${samples[i]}%`
  );
}
assert(
  biomeDifficultyLabel(0) === 'ЛЕГКО' && biomeDifficultyLabel(20) === 'ЛЕГКО' && biomeDifficultyLabel(34) === 'ЛЕГКО',
  'до 35% — ЛЕГКО'
);
assert(
  biomeDifficultyLabel(35) === 'СРЕДНЕ' &&
    biomeDifficultyLabel(45) === 'СРЕДНЕ' &&
    biomeDifficultyLabel(59) === 'СРЕДНЕ',
  '35–59% — СРЕДНЕ'
);
assert(
  biomeDifficultyLabel(60) === 'СЛОЖНО' &&
    biomeDifficultyLabel(78) === 'СЛОЖНО' &&
    biomeDifficultyLabel(79) === 'СЛОЖНО',
  '60–79% — СЛОЖНО'
);
assert(
  biomeDifficultyLabel(80) === 'БЕЗУМИЕ' &&
    biomeDifficultyLabel(mountainBiome.difficulty) === 'БЕЗУМИЕ' &&
    biomeDifficultyLabel(100) === 'БЕЗУМИЕ',
  'от 80% и выше — БЕЗУМИЕ'
);
assert(biomeDifficultyLabel(Number.NaN) === 'ЛЕГКО', 'NaN в подписи сложности не падает');

log('biome catalog ok');
