import * as THREE from 'three';
import { G } from './state.js';
import { shoulderLats, stripSeam } from './engine/shoulder.js';

export function initRoadSurface() {

  /* =========================================================================
   * 5. ДОРОЖНОЕ ПОЛОТНО, РАЗМЕТКА, ТРОТУАРЫ, ОТБОЙНИКИ, ОТКОСЫ И РАЗВЯЗКИ
   * -------------------------------------------------------------------------
   * Два слоя.
   * Маршрут: ленты по рядам одометра вокруг байка. Каждый ряд — сечение
   *   дороги маршрута в этой точке (G.roads.section): полосы, кромки,
   *   вспомогательная полоса у развязки. На стыке дорог маршрута ряд
   *   меняет дорогу; линии и откосы на стыке схлопываются, а не тянутся.
   * Сеть: дороги вне маршрута (шоссе B с моста, продолжение A после съезда),
   *   земля развязки и мост. Статичные меши, пересобираются, когда маршрут
   *   сменился или байк проехал очередной кусок.
   * ========================================================================= */
  const RIBBON_LEN = 350;
  const RIBBON_SEGS = 112;
  const RIBBON_BEHIND = 28;
  const ROW = RIBBON_SEGS + 1;

  const sampleS = new Float32Array(ROW);
  const sampleY = new Float32Array(ROW);
  const sampleCity = new Float32Array(ROW);
  /** Дорога маршрута в ряду: смена — стык, линии на нём рвутся. */
  const sampleRoad = new Array(ROW).fill(null);
  /** Ряд под пролётом моста: откосов нет, под ним видна нижняя дорога. */
  const sampleBridge = new Uint8Array(ROW);
  let sections = new Array(ROW).fill(null);

  const _laneDir = new THREE.Vector3();
  const _laneRight = new THREE.Vector3();
  const _laneUp = new THREE.Vector3();
  const _laneZ = new THREE.Vector3();
  const _laneBasis = new THREE.Matrix4();
  const _laneQuat = new THREE.Quaternion();

  /** Ряд начинает новую дорогу маршрута. */
  function seamAt(r) {
    return r > 0 && sampleRoad[r] !== sampleRoad[r - 1];
  }

  /** Предыдущий ряд схлопывается в точку: лента на стыке не тянется через чужой асфальт. */
  function pinchRow(pos, row, verts) {
    if (row < 1) return;
    const base = (row - 1) * verts;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < verts; i++) {
      x += pos.getX(base + i);
      y += pos.getY(base + i);
      z += pos.getZ(base + i);
    }
    x /= verts;
    y /= verts;
    z /= verts;
    for (let i = 0; i < verts; i++) pos.setXYZ(base + i, x, y, z);
  }

  /* Кладёт плоский объект вдоль курса в точке s. */
  function placeAlongLane(obj, s, lat, yOffset) {
    const pose = G.roads.embed(s, lat);
    const dy = G.roads.slope(s);
    _laneDir.set(pose.fx, dy, pose.fz);
    if (_laneDir.lengthSq() < 1e-8) _laneDir.set(0, 0, -1);
    else _laneDir.normalize();
    _laneRight.set(-_laneDir.z, 0, _laneDir.x);
    if (_laneRight.lengthSq() < 1e-8) _laneRight.set(1, 0, 0);
    else _laneRight.normalize();
    _laneUp.crossVectors(_laneRight, _laneDir).normalize();
    _laneZ.copy(_laneDir).negate();
    _laneBasis.makeBasis(_laneRight, _laneUp, _laneZ);
    _laneQuat.setFromRotationMatrix(_laneBasis);
    obj.quaternion.copy(_laneQuat);
    obj.position.set(pose.x, pose.y + yOffset, pose.z);
  }

  /** Пролёт моста на дороге маршрута: ряды, под которыми проходит нижняя дорога. */
  function underBridge(s) {
    const at = G.roads.locate(s);
    for (const j of G.roads.net.junctions) {
      if (j.kind !== 'crossing' || j.over !== at.road) continue;
      const half = j.under.section(j.underS).right + 8;
      if (Math.abs(at.s - j.overS) < half) return true;
    }
    return false;
  }

  function sampleCenterline(playerS) {
    for (let r = 0; r < ROW; r++) {
      const frac = r / RIBBON_SEGS;
      const s = playerS - RIBBON_BEHIND + (1 - frac) * RIBBON_LEN;
      sampleS[r] = s;
      sampleY[r] = G.roads.y(s);
      sampleCity[r] = G.roads.cityWeight(s);
      sampleRoad[r] = G.roads.locate(s).road;
      // Под пролётом развязки видна нижняя дорога, под вантовым мостом — вода: откосов нет.
      sampleBridge[r] = underBridge(s) || G.roads.onBridge(s) ? 1 : 0;
      sections[r] = G.roads.section(s);
    }
  }

  /* ---------------- Геометрия лент ---------------- */
  function shadeStrip(geo) {
    const pos = geo.attributes.position.array;
    const norm = geo.attributes.normal.array;
    for (let r = 0; r < ROW; r++) {
      const ahead = r < ROW - 1;
      const r2 = ahead ? r + 1 : r - 1;
      const sign = ahead ? 1 : -1;
      const a = r * 6;
      const b = r2 * 6;
      const ax = ((pos[b] + pos[b + 3]) * 0.5 - (pos[a] + pos[a + 3]) * 0.5) * sign;
      const ay = ((pos[b + 1] + pos[b + 4]) * 0.5 - (pos[a + 1] + pos[a + 4]) * 0.5) * sign;
      const az = ((pos[b + 2] + pos[b + 5]) * 0.5 - (pos[a + 2] + pos[a + 5]) * 0.5) * sign;
      const bx = pos[a + 3] - pos[a];
      const bz = pos[a + 5] - pos[a + 2];
      let nx = ay * bz;
      let ny = az * bx - ax * bz;
      let nz = -ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const o = r * 6;
      norm[o] = nx; norm[o + 1] = ny; norm[o + 2] = nz;
      norm[o + 3] = nx; norm[o + 4] = ny; norm[o + 5] = nz;
    }
    geo.attributes.normal.needsUpdate = true;
  }

  function makeRibbon(width, mat) {
    const geo = new THREE.PlaneGeometry(width, RIBBON_LEN, 1, RIBBON_SEGS);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    G.scene.add(mesh);
    return mesh;
  }

  const roadMesh = makeRibbon(1, G.M.road);
  // Асфальт дорог вне маршрута лежит под асфальтом маршрута: на стыке маршрут главнее.
  const sideRoadMat = G.M.road.clone();
  sideRoadMat.polygonOffset = true;
  sideRoadMat.polygonOffsetFactor = 1;
  sideRoadMat.polygonOffsetUnits = 1;
  // Все асфальты мокнут вместе: погода красит весь список через js/weather.js.
  G.roadWetMats = [G.M.road, sideRoadMat];
  const sidewalkLeftMesh = makeRibbon(3.2, G.M.sidewalk);
  const sidewalkRightMesh = makeRibbon(3.2, G.M.sidewalk);
  const curbLeftMesh = makeRibbon(0.35, G.M.curbWhite);
  const curbRightMesh = makeRibbon(0.35, G.M.curbWhite);
  const centerDoubleLine1 = makeRibbon(0.13, G.M.lineYellow);
  const centerDoubleLine2 = makeRibbon(0.13, G.M.lineYellow);
  const edgeLineLeft = makeRibbon(0.16, G.M.lineWhite);
  const edgeLineRight = makeRibbon(0.16, G.M.lineWhite);

  for (const mesh of [sidewalkLeftMesh, sidewalkRightMesh, curbLeftMesh, curbRightMesh]) {
    mesh.receiveShadow = false;
  }

  /* ---------------- Откосы ---------------- */
  const slopeGeoL = new THREE.PlaneGeometry(85, RIBBON_LEN, 2, RIBBON_SEGS);
  slopeGeoL.rotateX(-Math.PI / 2);
  const slopeLeftMesh = new THREE.Mesh(slopeGeoL, G.M.grass);
  slopeLeftMesh.receiveShadow = true;
  slopeLeftMesh.frustumCulled = false;
  G.scene.add(slopeLeftMesh);

  const slopeGeoR = new THREE.PlaneGeometry(85, RIBBON_LEN, 2, RIBBON_SEGS);
  slopeGeoR.rotateX(-Math.PI / 2);
  const slopeRightMesh = new THREE.Mesh(slopeGeoR, G.M.grass);
  slopeRightMesh.receiveShadow = true;
  slopeRightMesh.frustumCulled = false;
  G.scene.add(slopeRightMesh);

  /** Нормаль откоса берётся из уже поставленных вершин. */
  function shadeSlope(geo) {
    const pos = geo.attributes.position.array;
    const norm = geo.attributes.normal.array;
    for (let r = 0; r < ROW; r++) {
      const ahead = r < ROW - 1;
      const r2 = ahead ? r + 1 : r - 1;
      const sign = ahead ? 1 : -1;
      for (let slot = 0; slot < 3; slot++) {
        const o = (r * 3 + slot) * 3;
        const n = (r2 * 3 + slot) * 3;
        const ax = (pos[n] - pos[o]) * sign;
        const ay = (pos[n + 1] - pos[o + 1]) * sign;
        const az = (pos[n + 2] - pos[o + 2]) * sign;
        const across = slot < 2 ? slot + 1 : slot - 1;
        const b = (r * 3 + across) * 3;
        const vx = pos[b] - pos[o];
        const vy = pos[b + 1] - pos[o + 1];
        const vz = pos[b + 2] - pos[o + 2];
        let nx = ay * vz - az * vy;
        let ny = az * vx - ax * vz;
        let nz = ax * vy - ay * vx;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const len = Math.hypot(nx, ny, nz) || 1;
        norm[o] = nx / len; norm[o + 1] = ny / len; norm[o + 2] = nz / len;
      }
    }
    geo.attributes.normal.needsUpdate = true;
  }

  /* ---------------- Разметка полос (инстансы) ---------------- */
  const MAX_DASHES = 768;
  const DASH_LEN = 4.2;
  const dashGeo = new THREE.BoxGeometry(0.15, 0.035, DASH_LEN);
  const dashMesh = new THREE.InstancedMesh(dashGeo, G.M.lineWhite, MAX_DASHES);
  dashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dashMesh.frustumCulled = false;
  dashMesh.receiveShadow = true;
  G.scene.add(dashMesh);

  /* Бетонный отбойник по оси МКАД. Сплошной участок 90 м, проезд 10 м.
     Сетка привязана к общему пробегу, поэтому проезд не съезжает. */
  const BARRIER_PERIOD = 100;
  const BARRIER_GAP = 10;
  const BARRIER_HALF_W = 0.31;
  const MAX_BLOCKS = 192;
  const blockGeo = new THREE.BoxGeometry(0.62, 0.92, 3.6);
  const blockMesh = new THREE.InstancedMesh(blockGeo, G.M.concrete, MAX_BLOCKS);
  blockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  blockMesh.frustumCulled = false;
  blockMesh.castShadow = true;
  G.scene.add(blockMesh);

  const dummy = new THREE.Object3D();

  function updateDashes(playerS) {
    const spacing = 11;
    const startDashS = Math.floor((playerS - 20) / spacing) * spacing;
    let used = 0;
    for (let k = 0; k < 32; k++) {
      const s = startDashS + k * spacing;
      if (s < playerS - RIBBON_BEHIND + 2) continue;
      for (const lat of G.roads.marks(s).dashes) {
        if (used >= MAX_DASHES) break;
        dummy.scale.set(1, 1, 1);
        placeAlongLane(dummy, s, lat, 0.03);
        dummy.updateMatrix();
        dashMesh.setMatrixAt(used++, dummy.matrix);
      }
    }
    dashMesh.count = used;
    if (used > 0) dashMesh.instanceMatrix.needsUpdate = true;
  }

  function barrierGapAt(s) {
    const meters = G.roads.odometer + s;
    const local = ((meters % BARRIER_PERIOD) + BARRIER_PERIOD) % BARRIER_PERIOD;
    return local >= BARRIER_PERIOD - BARRIER_GAP;
  }

  /** Бетон стоит на границе направлений дороги МКАД. */
  function barrierLats(s) {
    if (G.roads.mkadWeight(s) < 0.08) return [];
    return G.roads.marks(s).solids;
  }

  G.medianBlocksBike = (s, lat, halfPlayer) => {
    const weight = G.roads.mkadWeight(s);
    if (weight < 0.55 || barrierGapAt(s)) return null;
    const reach = BARRIER_HALF_W + halfPlayer;
    let nearest = null;
    let best = Infinity;
    for (const at of barrierLats(s)) {
      const gap = Math.abs(lat - at);
      if (gap < reach && gap < best) {
        best = gap;
        nearest = at;
      }
    }
    if (nearest == null) return null;
    return { lat: nearest, clear: reach + 0.12 };
  };

  function updateBarrier(playerS) {
    const spacing = 4.2;
    const startS = Math.floor((playerS - 20) / spacing) * spacing;
    let used = 0;
    for (let k = 0; k < 80; k++) {
      if (used >= MAX_BLOCKS) break;
      const s = startS + k * spacing;
      if (s < playerS - RIBBON_BEHIND + 2) continue;
      const weight = G.roads.mkadWeight(s);
      const vis = weight > 0.08 && !barrierGapAt(s) ? weight : 0;
      if (vis <= 0.02) continue;
      for (const lat of barrierLats(s)) {
        if (used >= MAX_BLOCKS) break;
        dummy.scale.set(1, vis, 1);
        G.placeOnRoad(dummy, s, lat, 0.46 * vis);
        dummy.updateMatrix();
        blockMesh.setMatrixAt(used++, dummy.matrix);
      }
    }
    blockMesh.count = used;
    if (used > 0) blockMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------------- Отбойники вдоль кромки асфальта ----------------
     Балка тянется по фактической кромке, вместе с полосой торможения,
     поэтому силуэт дороги повторяется без изломов. Живёт только в городе
     и на МКАД: толщина и высота гаснут вместе с весом биома. */
  const GUARD_OFFSET = 0.55;
  const GUARD_HALF = 0.09;
  const GUARD_MID = 0.52;
  const GUARD_LOW = 0.40;
  const GUARD_HIGH = 0.64;

  const guardMat = G.M.chrome.clone();
  guardMat.side = THREE.DoubleSide;

  function makeGuardRibbon() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ROW * 4 * 3), 3));
    const idx = [];
    for (let r = 0; r < ROW - 1; r++) {
      const a = r * 4;
      const b = (r + 1) * 4;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        idx.push(a + k, a + k2, b + k2, a + k, b + k2, b + k);
      }
    }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, guardMat);
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.visible = false;
    G.scene.add(mesh);
    return mesh;
  }

  const guardLeftMesh = makeGuardRibbon();
  const guardRightMesh = makeGuardRibbon();

  function metroWeight(s) {
    return Math.max(G.roads.cityWeight(s), G.roads.mkadWeight(s));
  }

  function metroAhead() {
    for (let r = 0; r < ROW; r += 4) if (metroWeight(sampleS[r]) > 0.02) return true;
    return false;
  }

  function rowEdge(r, side) {
    const sec = sections[r];
    return side < 0 ? sec.left : sec.right;
  }

  function updateGuardRibbon(mesh, side) {
    if (!metroAhead()) {
      mesh.visible = false;
      return;
    }
    const pos = mesh.geometry.attributes.position;
    const arr = pos.array;
    let maxWeight = 0;
    let prevEdge = null;
    for (let r = 0; r < ROW; r++) {
      const s = sampleS[r];
      const weight = metroWeight(s);
      if (weight > maxWeight) maxWeight = weight;
      const edge = rowEdge(r, side);
      const jumped = seamAt(r) || stripSeam(prevEdge, edge);
      prevEdge = edge;
      const vis = jumped ? 0 : (weight > 0.02 ? weight : 0);
      const lat = edge + (side < 0 ? -GUARD_OFFSET : GUARD_OFFSET);
      const half = GUARD_HALF * vis;
      const low = GUARD_MID + (GUARD_LOW - GUARD_MID) * vis;
      const high = GUARD_MID + (GUARD_HIGH - GUARD_MID) * vis;
      const cy = sampleY[r];
      const left = G.roads.embed(s, lat - half);
      const right = G.roads.embed(s, lat + half);
      const o = r * 12;
      const put = (slot, point, h) => {
        const p = o + slot * 3;
        arr[p] = point.x;
        arr[p + 1] = cy + h;
        arr[p + 2] = point.z;
      };
      put(0, left, low);
      put(1, right, low);
      put(2, right, high);
      put(3, left, high);
      if (jumped) pinchRow(pos, r, 4);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.visible = maxWeight > 0.02;
  }

  const GUARD_POST_STEP = 8;
  const MAX_GUARD_POSTS = 128;
  const guardPostMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 0.62, 0.22), guardMat, MAX_GUARD_POSTS
  );
  guardPostMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  guardPostMesh.frustumCulled = false;
  guardPostMesh.castShadow = true;
  G.scene.add(guardPostMesh);

  function updateGuardPosts(playerS) {
    const start = Math.floor((playerS - RIBBON_BEHIND) / GUARD_POST_STEP) * GUARD_POST_STEP;
    const end = playerS - RIBBON_BEHIND + RIBBON_LEN;
    let used = 0;
    for (let s = start; s <= end && used + 2 <= MAX_GUARD_POSTS; s += GUARD_POST_STEP) {
      const weight = metroWeight(s);
      if (weight <= 0.02) continue;
      for (const side of [-1, 1]) {
        if (used >= MAX_GUARD_POSTS) break;
        const lat = G.roads.edge(s, side) + (side < 0 ? -GUARD_OFFSET : GUARD_OFFSET);
        dummy.scale.set(weight, weight, weight);
        G.placeBeside(dummy, s, lat, 0.31 * weight);
        dummy.updateMatrix();
        guardPostMesh.setMatrixAt(used++, dummy.matrix);
      }
    }
    guardPostMesh.count = used;
    guardPostMesh.visible = used > 0;
    if (used > 0) guardPostMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------------- Полотно и линии маршрута ---------------- */

  function updateRoadRibbon() {
    const pos = roadMesh.geometry.attributes.position;
    for (let r = 0; r < ROW; r++) {
      const s = sampleS[r];
      const y = sampleY[r];
      const sec = sections[r];
      const a = G.roads.embed(s, sec.left);
      const b = G.roads.embed(s, sec.right);
      pos.setXYZ(r * 2, a.x, y, a.z);
      pos.setXYZ(r * 2 + 1, b.x, y, b.z);
    }
    pos.needsUpdate = true;
    shadeStrip(roadMesh.geometry);
  }

  /** Лента по рядам: центр и ширина — функции ряда. Null — линии здесь нет. На стыке рвётся. */
  function updateLateralStrip(mesh, latAt, width, yOffset) {
    const pos = mesh.geometry.attributes.position;
    const halfW = width * 0.5;
    let prev = null;
    for (let r = 0; r < ROW; r++) {
      const lat = latAt(r);
      const s = sampleS[r];
      const y = sampleY[r] + yOffset;
      const idx = r * 2;
      if (lat == null) {
        const c = prev ?? G.roads.embed(s, 0);
        pos.setXYZ(idx, c.x, y, c.z);
        pos.setXYZ(idx + 1, c.x, y, c.z);
        prev = c;
        continue;
      }
      const a = G.roads.embed(s, lat - halfW);
      const b = G.roads.embed(s, lat + halfW);
      pos.setXYZ(idx, a.x, y, a.z);
      pos.setXYZ(idx + 1, b.x, y, b.z);
      if (seamAt(r)) pinchRow(pos, r, 2);
      prev = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
    }
    pos.needsUpdate = true;
  }

  function solidAt(r, k) {
    const solids = G.roads.marks(sampleS[r]).solids;
    if (!solids.length) return null;
    return solids[0] + (k === 0 ? -0.2 : 0.2);
  }

  function edgeAt(r, side) {
    const sec = sections[r];
    const width = sec.right - sec.left;
    if (width < 0.7) return null;
    const inset = Math.min(0.32, width * 0.25);
    return side < 0 ? sec.left + inset : sec.right - inset;
  }

  /** Тротуар и бордюр города: снаружи кромки. */
  function updateCityStrip(mesh, side, baseWidth, width, yOffset) {
    let maxWeight = 0;
    for (let r = 0; r < ROW; r++) if (sampleCity[r] > maxWeight) maxWeight = sampleCity[r];
    mesh.visible = maxWeight > 0.02;
    if (!mesh.visible) return;
    const pos = mesh.geometry.attributes.position;
    let prevEdge = null;
    for (let r = 0; r < ROW; r++) {
      const cw = sampleCity[r];
      const s = sampleS[r];
      const edge = rowEdge(r, side);
      const jumped = seamAt(r) || stripSeam(prevEdge, edge);
      prevEdge = edge;
      const outward = side < 0 ? -1 : 1;
      const halfW = jumped ? 0 : width * 0.5 * cw;
      const center = edge + outward * (baseWidth * cw + halfW);
      const y = sampleY[r] + yOffset;
      const a = G.roads.embed(s, center - halfW);
      const b = G.roads.embed(s, center + halfW);
      pos.setXYZ(r * 2, a.x, y, a.z);
      pos.setXYZ(r * 2 + 1, b.x, y, b.z);
      if (jumped) pinchRow(pos, r, 2);
    }
    pos.needsUpdate = true;
  }

  /**
   * Откосы маршрута. Профиль тот же, что у декора (G.shoulder).
   * У развязки откос обрезается у чужого асфальта и опускается к земле развязки,
   * под пролётом моста его нет совсем.
   */
  function updateSlopeRibbons() {
    const posL = slopeLeftMesh.geometry.attributes.position;
    const posR = slopeRightMesh.geometry.attributes.position;
    const sh = G.shoulder;
    for (let r = 0; r < ROW; r++) {
      const s = sampleS[r];
      const cy = sampleY[r];
      const sec = sections[r];
      const cityOuter = sh.cityEdge * sampleCity[r];
      const junction = G.roads.nearJunction(s, 200);
      const embW = Math.max(0, Math.min(1, G.roads.embankmentWeight(s)));
      const mix = (a, b) => a + (b - a) * embW;
      const idx = r * 3;
      for (const side of [-1, 1]) {
        const pos = side < 0 ? posL : posR;
        const edge = side < 0 ? sec.left : sec.right;
        const half = Math.abs(edge);
        const lats = shoulderLats(half, cityOuter, sh);
        let lip = lats.lip;
        let berm = lats.berm;
        let far = lats.far;
        let lipY = sh.lipY;
        let bermY = sh.bermY;
        let farY = sh.farY;
        if (side > 0 && embW > 0) {
          lip = mix(lip, half);
          berm = mix(berm, 17);
          far = mix(far, 30);
          lipY = mix(lipY, 0.08);
          bermY = mix(bermY, 0.08);
          farY = mix(farY, -6);
        }
        if (junction) {
          // У развязки земля ровная: откос спускается к нулю, а не поднимается бермой.
          bermY = Math.min(bermY, -cy + 0.02);
          farY = -cy - 0.05;
          const free = G.roads.freeSide(s, side);
          const limit = half + Math.max(0, free);
          lip = Math.min(lip, limit);
          berm = Math.min(berm, limit);
          far = Math.min(far, limit);
        }
        const dead = sampleBridge[r] === 1 || seamAt(r);
        const at = (fromCenter, height) => {
          const p = G.roads.embed(s, side * fromCenter);
          return [p.x, cy + height, p.z];
        };
        const pts = side < 0
          ? [at(far, farY), at(berm, bermY), at(lip, lipY)]
          : [at(lip, lipY), at(berm, bermY), at(far, farY)];
        if (dead) {
          const edgeP = side < 0 ? pts[2] : pts[0];
          for (let k = 0; k < 3; k++) pos.setXYZ(idx + k, ...edgeP);
          pinchRow(pos, r, 3);
        } else {
          for (let k = 0; k < 3; k++) pos.setXYZ(idx + k, ...pts[k]);
        }
      }
    }
    posL.needsUpdate = true;
    posR.needsUpdate = true;
  }

  /* ---------------- Клин развязки ----------------
     Пока полоса торможения прилегает к ходу, между ними штрих. Когда открылся зазор,
     клин обведён двумя сплошными и заштрихован косыми полосами. На носу — указатель. */
  const goreEdgeA = makeRibbon(0.18, G.M.lineWhite);
  const goreEdgeB = makeRibbon(0.18, G.M.lineWhite);
  const MAX_CHEVRONS = 48;
  const chevronMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.035, 1), G.M.lineWhite, MAX_CHEVRONS);
  chevronMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chevronMesh.frustumCulled = false;
  G.scene.add(chevronMesh);

  function goreLat(r, side) {
    const gore = G.roads.marks(sampleS[r]).gore;
    if (!gore) return null;
    return side < 0 ? gore.from + 0.1 : gore.to - 0.1;
  }

  function updateChevrons(playerS) {
    const step = 6;
    const start = Math.floor((playerS - 20) / step) * step;
    let used = 0;
    for (let s = start; s < playerS + RIBBON_LEN && used < MAX_CHEVRONS; s += step) {
      const gore = G.roads.marks(s).gore;
      if (!gore) continue;
      const width = gore.to - gore.from;
      if (width < 0.9) continue;
      // Косая полоса поперёк клина, под углом к ходу.
      placeAlongLane(dummy, s, (gore.from + gore.to) * 0.5, 0.032);
      dummy.rotateY(0.75);
      dummy.scale.set(1, 1, Math.min(width * 1.25, 4.6));
      dummy.updateMatrix();
      chevronMesh.setMatrixAt(used++, dummy.matrix);
    }
    chevronMesh.count = used;
    if (used > 0) chevronMesh.instanceMatrix.needsUpdate = true;
  }

  /** Указатель на носу клина: стрелка прямо и биом прямого хода, стрелка направо и биом съезда. */
  const signTexCanvas = document.createElement('canvas');
  signTexCanvas.width = 512;
  signTexCanvas.height = 256;
  const signTex = new THREE.CanvasTexture(signTexCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const goreSign = new THREE.Group();
  {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
    // Локальная +Z смотрит назад по ходу дороги — на подъезжающий байк.
    board.position.y = 3.3;
    goreSign.add(board);
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.3, 2.2, 0.08), G.M.concrete);
    back.position.set(0, 3.3, -0.06);
    goreSign.add(back);
    for (const x of [-1.6, 1.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.3, 0.14), G.M.chrome);
      post.position.set(x, 1.15, -0.1);
      goreSign.add(post);
    }
  }
  goreSign.visible = false;
  G.scene.add(goreSign);
  let signKey = '';

  function drawSign(straight, exit) {
    const ctx = signTexCanvas.getContext('2d');
    const w = signTexCanvas.width;
    const h = signTexCanvas.height;
    ctx.fillStyle = '#1f5a34';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    const half = (x0, arrow, biome) => {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 84px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(arrow, x0 + w / 4, 100);
      ctx.font = 'bold 40px sans-serif';
      ctx.fillText(biome.short.toUpperCase(), x0 + w / 4, 190);
    };
    half(0, '↑', G.BIOMES[straight]);
    half(w / 2, '↗', G.BIOMES[exit]);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w / 2 - 3, 24, 6, h - 48);
    signTex.needsUpdate = true;
  }

  function updateGoreSign() {
    const ix = G.roads.interchange();
    if (!ix || ix.goreIn > 600 || ix.goreIn < -60) {
      goreSign.visible = false;
      return;
    }
    const key = `${ix.host.id}|${ix.straight}|${ix.exit}`;
    if (key !== signKey) {
      signKey = key;
      drawSign(ix.straight, ix.exit);
      // Нос клина: середина зазора между ходом шоссе и съездом, чуть дальше конца асфальта.
      const s = ix.goreS + 3;
      const sec = ix.host.section(ix.goreS - 1);
      const aux = sec.lanes.find((lane) => lane.aux === 'decel');
      const lat = aux ? (sec.coreRight + aux.offset - 2.375) * 0.5 : sec.coreRight + 1.7;
      G.placeOnNetwork(goreSign, ix.host, s, lat, 0, 0);
    }
    goreSign.visible = true;
  }

  /* ---------------- Зебра через съезд ----------------
     В городе тротуар шоссе пересекает съезд: сразу за носом клина поперёк съезда
     лежит пешеходный переход, полоса от кромки до кромки. */
  const CROSS_BARS = 6;
  const crossMat = G.M.lineWhite.clone();
  crossMat.polygonOffset = true;
  crossMat.polygonOffsetFactor = -2;
  crossMat.polygonOffsetUnits = -2;
  const crossMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.04, 0.48), crossMat, CROSS_BARS);
  crossMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crossMesh.frustumCulled = false;
  crossMesh.receiveShadow = false;
  crossMesh.visible = false;
  G.scene.add(crossMesh);

  /** Полоса между двумя точками асфальта. Длина — расстояние между кромками. */
  function placeEdgeToEdge(obj, a, b, yOffset) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.4) return false;
    _laneRight.set(dx / len, 0, dz / len);
    _laneUp.set(0, 1, 0);
    _laneZ.set(-_laneRight.z, 0, _laneRight.x);
    _laneBasis.makeBasis(_laneRight, _laneUp, _laneZ);
    _laneQuat.setFromRotationMatrix(_laneBasis);
    obj.quaternion.copy(_laneQuat);
    obj.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + yOffset, (a.z + b.z) * 0.5);
    obj.scale.set(len, 1, 1);
    return true;
  }

  function updateCrosswalk() {
    const ix = G.roads.interchange();
    let used = 0;
    if (ix && ix.ramp && ix.goreIn < 350 && ix.goreIn > -120 && G.roads.cityWeight(G.playerS + ix.goreIn) > 0.15) {
      for (let i = 0; i < CROSS_BARS; i++) {
        const s = ix.rampGoreS + 4 + i * 0.95;
        const sec = ix.ramp.section(s);
        if (!placeEdgeToEdge(dummy, ix.ramp.embed(s, sec.left), ix.ramp.embed(s, sec.right), 0.05)) continue;
        dummy.updateMatrix();
        crossMesh.setMatrixAt(used++, dummy.matrix);
      }
    }
    crossMesh.count = used;
    crossMesh.visible = used > 0;
    if (used > 0) crossMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------------- Сеть: дороги вне маршрута, земля развязки, мост ---------------- */

  const networkGroup = new THREE.Group();
  G.scene.add(networkGroup);
  /** Дальше этого от байка куски дорог вне маршрута не рисуются. */
  const NETWORK_VIEW_M = 650;
  const NETWORK_ROW = 2;
  let networkKey = '';

  function ribbonMesh(rows, material, group, receive = true) {
    if (rows.length < 2) return;
    const pos = new Float32Array(rows.length * 6);
    const idx = [];
    rows.forEach(([l, r], i) => {
      pos.set([l.x, l.y, l.z, r.x, r.y, r.z], i * 6);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = receive;
    group.add(mesh);
  }

  /** Кусок дороги вне маршрута: асфальт, кромки, двойная сплошная, штрихи, насыпь под горбом. */
  function drawRoadPiece(road, from, to, here) {
    const asphalt = [];
    const lines = new Map();
    let slopes = [[], []];
    const flushSlopes = () => {
      ribbonMesh(slopes[0], G.M.grass, networkGroup);
      ribbonMesh(slopes[1], G.M.grass, networkGroup);
      slopes = [[], []];
    };
    const crossings = /** @type {import('./engine/junction.js').Crossing[]} */ (
      G.roads.net.junctions.filter((j) => j.kind === 'crossing' && j.over === road)
    );
    const bridged = (s) => crossings.some((c) => Math.abs(s - c.overS) < c.under.section(c.underS).right + 8);
    const lift = (p, dy) => ({ x: p.x, y: p.y + dy, z: p.z });
    for (let s = from; s <= to + 1e-6; s += NETWORK_ROW) {
      const p = road.pose(s);
      if (Math.hypot(p.x - here.x, p.z - here.z) > NETWORK_VIEW_M) {
        flushSlopes();
        if (asphalt.length) { ribbonMesh(asphalt.splice(0), sideRoadMat, networkGroup); }
        for (const run of lines.values()) run.rows.push(null);
        continue;
      }
      const sec = road.section(s);
      asphalt.push([road.embed(s, sec.left), road.embed(s, sec.right)]);
      const marks = [
        { key: 'edgeL', lat: sec.left + 0.3, mat: G.M.lineWhite, dash: false },
        { key: 'edgeR', lat: sec.right - 0.3, mat: G.M.lineWhite, dash: false },
      ];
      const core = sec.lanes.filter((lane) => lane.aux == null);
      for (let i = 1; i < core.length; i++) {
        const a = core[i - 1];
        const b = core[i];
        const mid = (a.offset + b.offset) * 0.5;
        if (a.direction !== b.direction) {
          marks.push({ key: 'axisL', lat: mid - 0.2, mat: G.M.lineYellow, dash: false });
          marks.push({ key: 'axisR', lat: mid + 0.2, mat: G.M.lineYellow, dash: false });
        } else {
          marks.push({ key: `sep${i}`, lat: mid, mat: G.M.lineWhite, dash: true });
        }
      }
      if (sec.lanes.some((lane) => lane.aux != null)) marks.push({ key: 'aux', lat: sec.coreRight, mat: G.M.lineWhite, dash: true });
      for (const m of marks) {
        let run = lines.get(m.key);
        if (!run) lines.set(m.key, (run = { mat: m.mat, rows: [], lastS: s }));
        if (s - run.lastS > NETWORK_ROW + 1e-6) run.rows.push(null);
        run.lastS = s;
        const on = !m.dash || (s % 12) < 4;
        run.rows.push(on ? [lift(road.embed(s, m.lat - 0.08), 0.03), lift(road.embed(s, m.lat + 0.08), 0.03)] : null);
      }
      // Насыпь под горбом моста; под пролётом её нет.
      const y = p.y;
      if (y > 0.3 && !bridged(s)) {
        const lFoot = road.embed(s, sec.left - y * 1.6 - 0.5);
        const rFoot = road.embed(s, sec.right + y * 1.6 + 0.5);
        slopes[0].push([{ x: lFoot.x, y: -0.05, z: lFoot.z }, road.embed(s, sec.left)]);
        slopes[1].push([road.embed(s, sec.right), { x: rFoot.x, y: -0.05, z: rFoot.z }]);
      } else {
        flushSlopes();
      }
    }
    ribbonMesh(asphalt, sideRoadMat, networkGroup);
    flushSlopes();
    for (const run of lines.values()) {
      let piece = [];
      for (const row of run.rows) {
        if (row) piece.push(row);
        else {
          ribbonMesh(piece, run.mat, networkGroup, false);
          piece = [];
        }
      }
      ribbonMesh(piece, run.mat, networkGroup, false);
    }
  }

  /** Мост: настил, парапеты и опоры по обочинам нижней дороги. */
  function drawCrossing(c) {
    const over = c.over;
    const under = c.under;
    const half = under.section(c.underS).right + 6;
    const deck = [];
    const railGeo = new THREE.BoxGeometry(0.4, 1.1, 1.05);
    for (let s = c.overS - half - 4; s <= c.overS + half + 4; s += 1) {
      const sec = over.section(s);
      const l = over.embed(s, sec.left - 0.6);
      const r = over.embed(s, sec.right + 0.6);
      deck.push([{ x: l.x, y: l.y - 0.9, z: l.z }, { x: r.x, y: r.y - 0.9, z: r.z }]);
      for (const lat of [sec.left - 0.4, sec.right + 0.4]) {
        const p = over.embed(s, lat);
        const rail = new THREE.Mesh(railGeo, G.M.concrete);
        rail.position.set(p.x, p.y + 0.55, p.z);
        rail.rotation.y = -over.pose(s).heading;
        networkGroup.add(rail);
      }
    }
    ribbonMesh(deck, G.M.concrete, networkGroup);
    const sec = over.section(c.overS);
    for (const side of [-1, 1]) {
      const foot = under.embed(c.underS, side * (under.section(c.underS).right + 2.5));
      const onOver = over.path.project(foot.x, foot.z, c.overS, 40);
      for (const lat of [sec.left + 2, sec.left / 2, 0, sec.right / 2, sec.right - 2]) {
        const top = over.embed(onOver.s, lat);
        const h = Math.max(0.5, top.y - 0.9);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), G.M.concrete);
        pier.position.set(top.x, h / 2, top.z);
        pier.castShadow = true;
        networkGroup.add(pier);
      }
    }
  }

  /** Земля развязки: ровная трава вокруг пересечения. Все дороги здесь на нуле. */
  function drawJunctionGround(c) {
    const p = c.over.pose(c.overS);
    const geo = new THREE.PlaneGeometry(1800, 1800);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, G.M.grass);
    ground.position.set(p.x, -0.12, p.z);
    ground.rotation.y = -p.heading;
    ground.receiveShadow = true;
    networkGroup.add(ground);
  }

  function updateNetwork(playerS) {
    const pieces = G.roads.offRoute();
    const key = `${G.roads.version}|${G.roads.net.all().map((r) => r.id).join(',')}|${Math.floor(playerS / 60)}`;
    if (key === networkKey) return;
    networkKey = key;
    for (const child of [...networkGroup.children]) {
      networkGroup.remove(child);
      child.geometry?.dispose();
    }
    const here = G.roads.embed(playerS, G.laneOffset);
    for (const piece of pieces) drawRoadPiece(piece.road, piece.from, piece.to, here);
    for (const j of G.roads.net.junctions) {
      if (j.kind !== 'crossing') continue;
      const p = j.over.pose(j.overS);
      if (Math.hypot(p.x - here.x, p.z - here.z) > 1500) continue;
      drawCrossing(j);
      drawJunctionGround(j);
    }
  }

  /* ---------------- Главный апдейт ---------------- */
  let lastSlopeShadeS = NaN;

  function updateRoadSurface(playerS) {
    sampleCenterline(playerS);
    updateRoadRibbon();

    // Тротуары и бордюры существуют только в городе.
    updateCityStrip(curbLeftMesh, -1, 0.0, 0.35, 0.12);
    updateCityStrip(curbRightMesh, 1, 0.0, 0.35, 0.12);
    updateCityStrip(sidewalkLeftMesh, -1, 0.35, 3.2, 0.11);
    updateCityStrip(sidewalkRightMesh, 1, 0.35, 3.2, 0.11);

    updateLateralStrip(centerDoubleLine1, (r) => solidAt(r, 0), 0.13, 0.08);
    updateLateralStrip(centerDoubleLine2, (r) => solidAt(r, 1), 0.13, 0.08);
    updateLateralStrip(edgeLineLeft, (r) => edgeAt(r, -1), 0.16, 0.025);
    updateLateralStrip(edgeLineRight, (r) => edgeAt(r, 1), 0.16, 0.025);

    updateSlopeRibbons();
    if (Number.isNaN(lastSlopeShadeS) || Math.abs(playerS - lastSlopeShadeS) >= 4) {
      lastSlopeShadeS = playerS;
      shadeSlope(slopeLeftMesh.geometry);
      shadeSlope(slopeRightMesh.geometry);
    }

    updateLateralStrip(goreEdgeA, (r) => goreLat(r, -1), 0.18, 0.03);
    updateLateralStrip(goreEdgeB, (r) => goreLat(r, 1), 0.18, 0.03);
    updateChevrons(playerS);
    updateGoreSign();
    updateCrosswalk();
    updateDashes(playerS);
    updateBarrier(playerS);
    updateGuardRibbon(guardLeftMesh, -1);
    updateGuardRibbon(guardRightMesh, 1);
    updateGuardPosts(playerS);
    updateNetwork(playerS);
  }
  G.updateRoadSurface = updateRoadSurface;
}
