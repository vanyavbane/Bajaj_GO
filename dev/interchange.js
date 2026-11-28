// Превью дорожного графа (этап 1 рефакторинга дорог).
// Не часть игры: Vite отдаёт страницу только в dev, сборка берёт index.html.
// Вся геометрия — из js/engine/network.ts: та же сеть, на которую переедет игра.
// Отрисовка общая для любой дороги: шоссе и съезд различаются только сечением.
import * as THREE from 'three';
import { BIOMES, biomeIndexOf } from '../js/engine/biomes.ts';
import { RoadNetwork } from '../js/engine/network.ts';
import { Trip } from '../js/engine/trip.ts';

const START_BIOME = biomeIndexOf('mkad');

/* ---------- Сцена ---------- */

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc7e8);
scene.fog = new THREE.Fog(0x9cc7e8, 250, 1400);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 5000);
scene.add(new THREE.HemisphereLight(0xffffff, 0x557744, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(300, 500, 200);
scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), new THREE.MeshLambertMaterial({ color: 0x6f9a4a }));
ground.rotation.x = -Math.PI / 2;
// Волны высоты опускают шоссе ниже нуля; земля превью ниже самой глубокой волны.
// В игре земля идёт за дорогой, здесь хватает плоскости.
const GROUND_Y = -9;
ground.position.y = GROUND_Y;
scene.add(ground);

const mat = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
const ASPHALT = mat(0x3b3d42);
const WHITE = mat(0xf2f2f2);
const YELLOW = mat(0xffcc33);
const SLOPE = mat(0x587f3c);
const CONCRETE = mat(0xb9b4aa);

const roadGroup = new THREE.Group();
scene.add(roadGroup);

/** Лента по рядам: каждый ряд — две точки мира. */
function ribbon(rows, material) {
  if (rows.length < 2) return;
  const pos = [];
  const idx = [];
  rows.forEach(([l, r], i) => {
    pos.push(l.x, l.y, l.z, r.x, r.y, r.z);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  roadGroup.add(new THREE.Mesh(geo, material));
}

/**
 * Разметка сечения: что и где нарисовать в этой точке.
 * Ключ держит линию одной и той же от ряда к ряду, даже если её lat плывёт.
 */
function marksOf(sec) {
  const out = [
    { key: 'edgeL', lat: sec.left + 0.3, style: 'solid' },
    { key: 'edgeR', lat: sec.right - 0.3, style: 'solid' },
  ];
  const core = sec.lanes.filter((lane) => lane.aux == null);
  for (let i = 1; i < core.length; i++) {
    const a = core[i - 1];
    const b = core[i];
    const mid = (a.offset + b.offset) * 0.5;
    if (a.direction !== b.direction) {
      out.push({ key: 'axisL', lat: mid - 0.25, style: 'yellow' }, { key: 'axisR', lat: mid + 0.25, style: 'yellow' });
    } else {
      out.push({ key: `sep${b.side}${i}`, lat: mid, style: 'dash' });
    }
  }
  if (sec.lanes.some((lane) => lane.aux != null)) out.push({ key: 'aux', lat: sec.coreRight, style: 'dash' });
  return out;
}

const ROW = 2;
const DASH = 3;
const GAP = 9;

/** Одна дорога целиком: полотно, разметка, насыпь под горбом. */
function drawRoad(net, road) {
  const span = net.spanOf(road.id);
  const asphalt = [];
  const lines = new Map();
  let slopesL = [];
  let slopesR = [];
  const crossings = net.junctions.filter((j) => j.kind === 'crossing' && j.over === road);
  const underBridge = (s) => crossings.some((c) => Math.abs(s - c.overS) < c.under.section(c.underS).right + 6);
  for (let s = span.from; s <= span.to + 1e-6; s += ROW) {
    const sec = road.section(s);
    asphalt.push([road.embed(s, sec.left), road.embed(s, sec.right)]);
    for (const mark of marksOf(sec)) {
      const w = mark.style === 'yellow' ? 0.14 : 0.18;
      const dashOn = mark.style !== 'dash' || (s - span.from) % (DASH + GAP) < DASH;
      let run = lines.get(mark.key);
      if (!run) lines.set(mark.key, (run = { style: mark.style, rows: [], lastS: s }));
      // Линия, которой в прошлом ряду не было, начинает новый кусок.
      if (s - run.lastS > ROW + 1e-6) run.rows.push(null);
      run.lastS = s;
      const a = road.embed(s, mark.lat - w / 2);
      const b = road.embed(s, mark.lat + w / 2);
      a.y += 0.03;
      b.y += 0.03;
      run.rows.push(dashOn ? [a, b] : null);
    }
    // Насыпь: от кромки вниз до земли, уклон 1:1.6; под мостом её нет.
    const y = road.embed(s, 0).y;
    if (!underBridge(s)) {
      const drop = y - GROUND_Y;
      const lFoot = road.embed(s, sec.left - drop * 1.6 - 0.5);
      const rFoot = road.embed(s, sec.right + drop * 1.6 + 0.5);
      lFoot.y = GROUND_Y;
      rFoot.y = GROUND_Y;
      slopesL.push([lFoot, road.embed(s, sec.left)]);
      slopesR.push([road.embed(s, sec.right), rFoot]);
    } else {
      ribbon(slopesL, SLOPE);
      ribbon(slopesR, SLOPE);
      slopesL = [];
      slopesR = [];
    }
  }
  ribbon(asphalt, ASPHALT);
  ribbon(slopesL, SLOPE);
  ribbon(slopesR, SLOPE);
  for (const run of lines.values()) {
    const material = run.style === 'yellow' ? YELLOW : WHITE;
    let piece = [];
    for (const row of run.rows) {
      if (row) piece.push(row);
      else {
        ribbon(piece, material);
        piece = [];
      }
    }
    ribbon(piece, material);
  }
}

/** Мост: настил, парапеты и опоры по обочинам нижней дороги. */
function drawCrossing(c) {
  const over = c.over;
  const under = c.under;
  const half = under.section(c.underS).right + 6;
  const deck = [];
  for (let s = c.overS - half - 4; s <= c.overS + half + 4; s += 1) {
    const sec = over.section(s);
    const l = over.embed(s, sec.left - 0.6);
    const r = over.embed(s, sec.right + 0.6);
    l.y -= 0.9;
    r.y -= 0.9;
    deck.push([l, r]);
    for (const lat of [sec.left - 0.4, sec.right + 0.4]) {
      const p = over.embed(s, lat);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 1.05), CONCRETE);
      rail.position.set(p.x, p.y + 0.55, p.z);
      roadGroup.add(rail);
    }
  }
  ribbon(deck, CONCRETE);
  const sec = over.section(c.overS);
  for (const side of [-1, 1]) {
    const foot = under.embed(c.underS, side * (under.section(c.underS).right + 2.5));
    const onOver = over.path.project(foot.x, foot.z, c.overS, 40);
    for (const lat of [sec.left + 2, sec.left / 2, 0, sec.right / 2, sec.right - 2]) {
      const top = over.embed(onOver.s, lat);
      const h = Math.max(0.5, top.y - 0.9 - GROUND_Y);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), CONCRETE);
      pier.position.set(top.x, GROUND_Y + h / 2, top.z);
      roadGroup.add(pier);
    }
  }
}

function drawNetwork(net) {
  for (const child of [...roadGroup.children]) {
    roadGroup.remove(child);
    child.geometry?.dispose();
  }
  for (const road of net.all()) drawRoad(net, road);
  for (const j of net.junctions) if (j.kind === 'crossing') drawCrossing(j);
}

/* ---------- Машины на соседних шоссе ---------- */

const carGeo = new THREE.BoxGeometry(1.9, 1.5, 4.4);
const carColors = [0xd9452b, 0x2b7bd9, 0xf0f0f0, 0x222222, 0xe8c02a];
let cars = [];
function spawnCars(net, skip) {
  for (const c of cars) scene.remove(c.m);
  cars = [];
  let n = 0;
  for (const road of net.all()) {
    if (road.kind !== 'highway' || road.id === skip) continue;
    for (let i = 0; i < 14; i++, n++) {
      const sec = road.section(0);
      const lane = sec.lanes[i % sec.lanes.length];
      const m = new THREE.Mesh(carGeo, mat(carColors[n % carColors.length]));
      scene.add(m);
      cars.push({ m, road, laneIndex: lane.index, dir: lane.direction === 'with' ? 1 : -1, s: (i * 131) % road.length, v: 14 + (n % 5) * 2.5 });
    }
  }
}
function tickCars(dt) {
  for (const c of cars) {
    c.s = (c.s + c.dir * c.v * dt + c.road.length) % c.road.length;
    const sec = c.road.section(c.s);
    const lane = sec.lanes[Math.min(c.laneIndex, sec.lanes.length - 1)];
    const p = c.road.pose(c.s);
    const w = c.road.embed(c.s, lane.offset);
    c.m.position.set(w.x, w.y + 0.75, w.z);
    c.m.rotation.y = -p.heading + (c.dir < 0 ? Math.PI : 0);
  }
}

/* ---------- Байк ---------- */

/** Куда ведёт руль: в полосу торможения/разгонную, если едем на съезд, иначе в левую попутную. */
function targetLat(net, ride, wantExit) {
  const sec = net.get(ride.roadId).section(ride.s);
  const aux = sec.lanes.find((lane) => lane.aux != null);
  if (aux && (wantExit || aux.aux === 'accel')) return aux.offset;
  const withLanes = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  return wantExit ? withLanes[withLanes.length - 1].offset : withLanes[0].offset;
}

const bike = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.3, 2.0), mat(0xffd34d));
scene.add(bike);

let net;
let host;
let trip;
let ride;
let mode = 'ramp';
let top = false;
let speedKmh = 100;
let roadCount = 0;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let lastYaw = null;
let maxYawRate = 0;
let yawWindow = 0;
let lastEvent = '';

function restart() {
  net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: START_BIOME, visits: BIOMES.map(() => 0), firstDiverge: 700 });
  host = net.firstRoad();
  // Развязка кладётся сразу, чтобы её было видно сверху ещё до подъезда.
  net.layInterchange(host.id);
  ride = { roadId: host.id, s: 300, lat: 0 };
  ride.lat = targetLat(net, ride, mode === 'ramp');
  trip = new Trip(net, ride);
  lastYaw = null;
  maxYawRate = 0;
  lastEvent = '';
  roadCount = net.all().length;
  drawNetwork(net);
  spawnCars(net, host.id);
  const p = net.poseOf(ride);
  camPos.set(p.x - p.fx * 9, p.y + 3.2, p.z - p.fz * 9);
  camLook.set(p.x + p.fx * 46, p.y + 1, p.z + p.fz * 46);
}

window.addEventListener('keydown', (e) => {
  if (e.key === '1') { mode = 'ramp'; top = false; restart(); }
  if (e.key === '2') { mode = 'straight'; top = false; restart(); }
  if (e.key === '3') top = top === 'all' ? false : 'all';
  if (e.key === '4') top = top === 'diverge' ? false : 'diverge';
  if (e.key === '5') top = top === 'merge' ? false : 'merge';
  if (e.key === 'r' || e.key === 'R') restart();
  if (e.key === 'ArrowUp') speedKmh = Math.min(200, speedKmh + 10);
  if (e.key === 'ArrowDown') speedKmh = Math.max(20, speedKmh - 10);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const stats = document.getElementById('stats');
restart();
let prev = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  // Как в игре: спидометр × 1.45 — скорость мира.
  const ds = (speedKmh / 3.6) * 1.45 * dt;
  const goal = targetLat(net, ride, mode === 'ramp');
  ride = { ...ride, lat: ride.lat + Math.max(-4 * dt, Math.min(4 * dt, goal - ride.lat)) };
  const moved = net.advance(ride, ds);
  for (const event of moved.events) {
    trip.record(event);
    lastEvent = `${event.kind}: ${event.from} → ${event.to}`;
    if (event.biome != null) lastEvent += ` (${BIOMES[event.biome].id})`;
  }
  ride = moved.ride;
  // Сеть положила новую развязку — перерисовать.
  if (net.all().length !== roadCount) {
    roadCount = net.all().length;
    drawNetwork(net);
  }
  const road = net.get(ride.roadId);
  if (road.kind === 'highway' && road !== host && ride.s > 900) restart();

  const p = net.poseOf(ride);
  bike.position.set(p.x, p.y + 0.65, p.z);
  bike.rotation.y = -p.heading;
  tickCars(dt);

  const plan = net.planOf(host.id);
  if (top) {
    const focus = top === 'diverge' ? host.pose(plan.divergeS + plan.ix.shape.taper + plan.ix.shape.decel)
      : top === 'merge' ? plan.ix.ramp.pose(plan.ix.rampMergeS - 40)
        : host.pose(plan.divergeS + plan.ix.aCrossS);
    const h = top === 'all' ? 1100 : 160;
    camera.up.set(0, 0, -1);
    camera.position.set(focus.x, h, focus.z);
    camera.lookAt(focus.x, 0, focus.z);
  } else {
    // Камера как в игре: позади по пройденному маршруту, смотрит вперёд по дороге.
    const back = trip.behind(ride, 9);
    const look = trip.ahead(ride, 46);
    const k = Math.min(1, dt * 11.5);
    camPos.lerp(new THREE.Vector3(back.x, Math.max(back.y, p.y) + 3.2, back.z), k);
    camLook.lerp(new THREE.Vector3(look.x, look.y + 1, look.z), k);
    camera.up.set(0, 1, 0);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    const camYaw = Math.atan2(camLook.x - camPos.x, -(camLook.z - camPos.z));
    if (lastYaw != null && dt > 0) {
      let d = camYaw - lastYaw;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      yawWindow = yawWindow * 0.9 + (Math.abs(d) / dt) * 0.1;
      maxYawRate = Math.max(maxYawRate, yawWindow);
    }
    lastYaw = camYaw;
  }
  const mix = road.biome(ride.s);
  stats.innerHTML =
    `режим: <b>${mode === 'ramp' ? 'съезд' : 'прямо'}</b> · ${speedKmh} км/ч<br>` +
    `дорога: ${road.id} (${road.kind === 'ramp' ? 'съезд' : 'шоссе'}) · биом ${BIOMES[mix.from].id}→${BIOMES[mix.to].id} ${(mix.t * 100).toFixed(0)}%<br>` +
    `развилка: прямо ${BIOMES[plan.choice.straight].id}, направо ${BIOMES[plan.choice.exit].id}<br>` +
    `высота байка: ${p.y.toFixed(1)} м · пик рыскания: ${maxYawRate.toFixed(2)} рад/с<br>` +
    `${lastEvent}`;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
