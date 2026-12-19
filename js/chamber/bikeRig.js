/* =========================================================================
 * ЧЕМБЕР: 3D-СТЕНД МОТОЦИКЛА С ЖИВОЙ ПОДВЕСКОЙ И ВЕКТОРАМИ СИЛ
 * -------------------------------------------------------------------------
 * Визуализирует реальную геометрию из BikePhysicsParams (колёсная база,
 * радиус колёс, высота ЦМ, телескопический ход вилки, качание маятника,
 * поворот руля, наклон, стоп-сигнал) + 3D-стрелки сил и подгрузку GLB.
 * ========================================================================= */
import * as THREE from 'three';

/**
 * Создаёт 3D-риг байка для испытательного стенда.
 * @param {import('../engine/ride/dynamics.ts').BikePhysicsParams} params
 */
export function createChamberBikeRig(params) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const halfBase = params.wheelbaseM * 0.5;
  const rW = params.wheelRadiusM;

  const matTire = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.85, metalness: 0.05 });
  const matRim = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.75 });
  const matDisc = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.9 });
  const matCaliper = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.65 });
  const matFrame = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 });
  const matTank = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.28, metalness: 0.45 });
  const matForkOuter = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.75 });
  const matForkInner = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.95 });
  const matBrakeLight = new THREE.MeshStandardMaterial({
    color: 0xff1744,
    emissive: 0xd50000,
    emissiveIntensity: 0.6,
  });

  function makeWheel(width) {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(rW, rW, width, 24), matTire);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(rW * 0.62, rW * 0.62, width * 1.03, 18), matRim);
    rim.rotation.z = Math.PI / 2;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rW * 0.48, rW * 0.48, 0.02, 18), matDisc);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = width * 0.52;
    // Спицы для наглядного вращения.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, rW * 1.18, 0.032), matRim);
      spoke.rotation.x = a;
      wg.add(spoke);
    }
    wg.add(tire, rim, disc);
    return wg;
  }

  // Передняя поворотная вилка + телескопический ход.
  const frontSteer = new THREE.Group();
  frontSteer.position.set(0, rW, -halfBase);
  body.add(frontSteer);

  const frontWheel = makeWheel(0.13);
  frontSteer.add(frontWheel);

  const fCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.08), matCaliper);
  fCaliper.position.set(0.085, 0.06, 0.14);
  frontSteer.add(fCaliper);

  // Нижние перья вилки (ходят вместе с колесом).
  const forkLower = new THREE.Group();
  for (const sx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 10), matForkInner);
    leg.position.set(sx, 0.22, 0.07);
    leg.rotation.x = -0.34;
    forkLower.add(leg);
  }
  frontSteer.add(forkLower);

  // Заднее колесо на маятнике.
  const rearWheelHolder = new THREE.Group();
  rearWheelHolder.position.set(0, rW, halfBase);
  body.add(rearWheelHolder);
  const rearWheel = makeWheel(0.18);
  rearWheelHolder.add(rearWheel);
  const rCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.075), matCaliper);
  rCaliper.position.set(0.105, 0.07, -0.13);
  rearWheelHolder.add(rCaliper);

  // Подрессоренная рама (шасси, бак, хвост, верхние перья вилки, руль).
  const sprung = new THREE.Group();
  body.add(sprung);

  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.44), matFrame);
  engine.position.set(0, 0.46, 0.04);
  engine.castShadow = true;
  sprung.add(engine);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.56), matTank);
  tank.position.set(0, 0.80, -0.12);
  tank.rotation.x = 0.08;
  tank.castShadow = true;
  sprung.add(tank);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.62), matTire);
  seat.position.set(0, 0.77, 0.38);
  seat.rotation.x = -0.06;
  sprung.add(seat);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.05), matBrakeLight);
  tailLight.position.set(0, 0.81, 0.72);
  sprung.add(tailLight);

  // Верхние стаканы вилки (на шасси, наезжают на нижние перья при сжатии!).
  for (const sx of [-0.11, 0.11]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.44, 10), matForkOuter);
    tube.position.set(sx, 0.74, -halfBase + 0.17);
    tube.rotation.x = -0.34;
    sprung.add(tube);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.72, 10), matFrame);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.96, -halfBase + 0.24);
  sprung.add(bar);

  // 3D-векторы сил и маркер центра масс (ЦМ).
  const vectors = new THREE.Group();
  root.add(vectors);
  const cgSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  cgSphere.position.set(0, params.cgHeightM, 0);
  vectors.add(cgSphere);

  const arrowLong = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0.2, 0), 1, 0x22c55e, 0.22, 0.14);
  const arrowLat = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.2, 0), 1, 0x38bdf8, 0.22, 0.14);
  const arrowFrontN = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.02, -halfBase), 1, 0xf59e0b, 0.18, 0.11);
  const arrowRearN = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.02, halfBase), 1, 0xf59e0b, 0.18, 0.11);
  vectors.add(arrowLong, arrowLat, arrowFrontN, arrowRearN);

  /** @type {THREE.Group | null} */
  let externalModel = null;

  return {
    root,
    body,
    vectors,
    setExternalModel(model) {
      if (externalModel && externalModel.parent) externalModel.parent.remove(externalModel);
      externalModel = model;
      sprung.visible = !model;
      frontSteer.visible = !model;
      rearWheelHolder.visible = !model;
      if (model) body.add(model);
    },
    /**
     * Обновляет позу, подвеску, вращение колёс и 3D-стрелки сил из DynamicsState.
     * @param {import('../engine/ride/dynamics.ts').DynamicsState} st
     * @param {import('../engine/ride/dynamics.ts').BikePhysicsParams} p
     * @param {number} jumpY
     * @param {number} jumpPitch
     * @param {number} dt
     * @param {boolean} braking
     */
    sync(st, p, jumpY, jumpPitch, dt, braking) {
      const t = st.telemetry;
      const staticF = (p.massKg * 9.81 * p.frontWeightBias) / p.frontSpringK;
      const staticR = (p.massKg * 9.81 * (1 - p.frontWeightBias)) / p.rearSpringK;
      const df = st.frontTravel - staticF;
      const dr = st.rearTravel - staticR;
      const heave = -(df + dr) * 0.5;
      const suspPitch = (dr - df) / Math.max(0.8, p.wheelbaseM);

      // Шасси опускается и клюёт, колёса остаются на асфальте (или вывешиваются в прыжке).
      sprung.position.y = heave;
      sprung.rotation.x = suspPitch;
      frontSteer.rotation.y = -st.steerAngle;
      frontSteer.position.y = rW + (jumpY > 0.01 ? -0.05 : 0);
      rearWheelHolder.position.y = rW + (jumpY > 0.01 ? -0.05 : 0);

      const spin = (st.vx * dt) / Math.max(0.15, p.wheelRadiusM);
      frontWheel.rotation.x -= spin;
      rearWheel.rotation.x -= spin;

      body.position.y = jumpY;
      body.rotation.set(jumpPitch, -st.steerAngle * 0.15, -st.lean);
      matBrakeLight.emissiveIntensity = braking ? 3.8 : 0.6;

      // Обновление 3D-векторов сил.
      cgSphere.position.set(0, p.cgHeightM + heave + jumpY, 0);
      const netLong = t.driveForceN - t.brakeForceN - t.engineBrakeN;
      const longLen = Math.min(3.0, Math.abs(netLong) / 900);
      arrowLong.visible = longLen > 0.05;
      arrowLong.setDirection(new THREE.Vector3(0, 0, netLong >= 0 ? -1 : 1));
      arrowLong.setColor(netLong >= 0 ? 0x22c55e : 0xef4444);
      arrowLong.setLength(Math.max(0.05, longLen), 0.22, 0.14);

      const latLen = Math.min(2.6, Math.abs(t.latForceN) / 900);
      arrowLat.visible = latLen > 0.05;
      arrowLat.setDirection(new THREE.Vector3(t.latForceN >= 0 ? 1 : -1, 0, 0));
      arrowLat.setLength(Math.max(0.05, latLen), 0.22, 0.14);

      arrowFrontN.setLength(Math.max(0.08, t.frontLoadN / 1400), 0.16, 0.10);
      arrowRearN.setLength(Math.max(0.08, t.rearLoadN / 1400), 0.16, 0.10);
    },
  };
}
