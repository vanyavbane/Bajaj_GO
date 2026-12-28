import * as THREE from 'three';

/**
 * Детальный реквизит гаража (верстак, стеллажи, ворота, постеры, мелочёвка).
 *
 * Координаты согласованы с js/garage/room.ts: комната 12 × 12 × 3.2 м,
 * байк стоит в центре (x = 0, z = 0, пол на y = 0).
 *   дальняя стена: z = -6, передняя: z = +6,
 *   левая стена:  x = -6, правая:  x = +6, потолок: y = 3.2.
 *
 * Реквизит приставлен строго к стенам: стены — плоскости нулевой толщины,
 * их координата (x = ±width/2, z = ±depth/2) считается граний стены, и задняя
 * грань каждого предмета стоит ровно на ней (зазоров 0.5–1.5 м быть не должно).
 *
 * Материалы и процедурные Canvas-текстуры кэшируются на уровне модуля (как в room.ts).
 * Повторяющиеся мелкие детали (банки, бутылки, открытки, планшеты ворот и т.п.)
 * собираются через InstancedMesh ради высокого FPS.
 */

const ROOM = { width: 12, depth: 12, height: 3.2 };

/** Детерминированный ГПСЧ (mulberry32): случайные числа только через js/engine/random.ts. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------ процедурные текстуры ------------------------------ */

const textureCache = new Map<string, THREE.CanvasTexture>();

function posterTexture(
  key: string,
  w: number,
  h: number,
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number) => void
): THREE.CanvasTexture {
  const hit = textureCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(`garage: canvas unavailable for "${key}"`);
  draw(ctx, w, h, mulberry32(seed));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

/** Синий постер: тёмно-синий фон, сетка, силуэт мотоцикла, надпись «MOTO SERVICE». */
function drawBluePoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0d2140');
  grad.addColorStop(1, '#123a6b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // сетка-подложка
  ctx.strokeStyle = 'rgba(120, 170, 230, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // упрощённый силуэт мотоцикла
  ctx.fillStyle = '#0a1626';
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.62, w * 0.13, 0, Math.PI * 2);
  ctx.arc(w * 0.7, h * 0.62, w * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7fb2e8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.3, h * 0.62);
  ctx.lineTo(w * 0.48, h * 0.42);
  ctx.lineTo(w * 0.62, h * 0.42);
  ctx.lineTo(w * 0.7, h * 0.62);
  ctx.stroke();
  ctx.strokeRect(w * 0.24, h * 0.36, w * 0.2, h * 0.1); // «бак»
  // крапины потёртости
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(10, 22, 38, ${(0.1 + rand() * 0.25).toFixed(2)})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
  }
  ctx.fillStyle = '#dbe9fb';
  ctx.font = `bold ${Math.round(w * 0.09)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('MOTO SERVICE', w / 2, h * 0.9);
}

/** Большой синий постер с ретро-автомобилем: небо-градиент, закат, силуэт купе. */
function drawRetroCarPoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#0e2a52');
  sky.addColorStop(0.7, '#2a5fa8');
  sky.addColorStop(1, '#d98e3f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // закатное солнце
  ctx.fillStyle = '#f2b45e';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.5, w * 0.16, 0, Math.PI * 2);
  ctx.fill();
  // земля
  ctx.fillStyle = '#151a22';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  // ретро-купе: низкий длинный силуэт
  ctx.fillStyle = '#0b0e14';
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.62);
  ctx.lineTo(w * 0.2, h * 0.52);
  ctx.lineTo(w * 0.42, h * 0.46);
  ctx.lineTo(w * 0.66, h * 0.46);
  ctx.lineTo(w * 0.86, h * 0.55);
  ctx.lineTo(w * 0.88, h * 0.62);
  ctx.closePath();
  ctx.fill();
  // колёса и хром
  ctx.fillStyle = '#1c2129';
  ctx.beginPath();
  ctx.arc(w * 0.24, h * 0.62, w * 0.07, 0, Math.PI * 2);
  ctx.arc(w * 0.74, h * 0.62, w * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9d4de';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.6);
  ctx.lineTo(w * 0.86, h * 0.6);
  ctx.stroke();
  // крапины и виньетка
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(8, 12, 20, ${(0.1 + rand() * 0.3).toFixed(2)})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
  }
  ctx.fillStyle = '#f3d9b4';
  ctx.font = `bold ${Math.round(w * 0.11)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('RETRO 68', w / 2, h * 0.92);
}

/** Зелёный постер: градиент, гаечный ключ, надпись «SERVICE». */
function drawGreenPoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#1d5c2a');
  grad.addColorStop(1, '#2e7d3e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // гаечный ключ: стержень + две головка
  ctx.strokeStyle = '#dfe8dc';
  ctx.lineWidth = Math.round(w * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.28, h * 0.72);
  ctx.lineTo(w * 0.66, h * 0.3);
  ctx.stroke();
  ctx.lineWidth = Math.round(w * 0.07);
  ctx.beginPath();
  ctx.arc(w * 0.68, h * 0.27, w * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.66, w * 0.1, 0, Math.PI * 1.2, true);
  ctx.stroke();
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = `rgba(12, 40, 18, ${(0.1 + rand() * 0.3).toFixed(2)})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
  }
  ctx.fillStyle = '#e8f2e4';
  ctx.font = `bold ${Math.round(w * 0.11)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SERVICE', w / 2, h * 0.92);
}

/** Оранжево-красный постер: вертикальный градиент, диагональные полосы, «SPEED». */
function drawOrangePoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#e8641c');
  grad.addColorStop(1, '#a8281a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // диагональные полосы
  ctx.strokeStyle = 'rgba(255, 220, 160, 0.25)';
  ctx.lineWidth = Math.round(w * 0.05);
  for (let i = -4; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * w * 0.22, 0);
    ctx.lineTo(i * w * 0.22 + h * 0.6, h);
    ctx.stroke();
  }
  // языки пламени у низа
  ctx.fillStyle = '#5c120c';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += w * 0.08) {
    ctx.lineTo(x + w * 0.04, h * (0.72 + rand() * 0.16));
    ctx.lineTo(x + w * 0.08, h);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe6c4';
  ctx.font = `bold ${Math.round(w * 0.16)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SPEED', w / 2, h * 0.4);
}

/** Перфорированная панель: тёмный металл с регулярной сеткой отверстий. */
function drawPerforated(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#1b1e22';
  ctx.fillRect(0, 0, w, h);
  const step = Math.round(w / 12);
  for (let y = step / 2; y < h; y += step) {
    const offset = Math.floor(y / step) % 2 === 1 ? step / 2 : 0;
    for (let x = offset; x < w; x += step) {
      ctx.fillStyle = '#0a0c0e';
      ctx.beginPath();
      ctx.arc(x, y, step * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(140, 150, 160, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

/* ------------------------------ материалы (шаринг, кэш на уровне модуля) ------------------------------ */

const materialCache = new Map<string, THREE.Material>();

function cachedMaterial<T extends THREE.Material>(key: string, build: () => T): T {
  const hit = materialCache.get(key);
  if (hit) return hit as T;
  const mat = build();
  materialCache.set(key, mat);
  return mat;
}

function steelDark(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.steelDark',
    () => new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.85, roughness: 0.42 })
  );
}

function steelGray(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.steelGray',
    () => new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.8, roughness: 0.45 })
  );
}

function steelLeg(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.steelLeg',
    () => new THREE.MeshStandardMaterial({ color: 0x343941, metalness: 0.8, roughness: 0.5 })
  );
}

function topSteel(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.topSteel',
    () => new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.6, roughness: 0.35 })
  );
}

function topDark(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.topDark',
    () => new THREE.MeshStandardMaterial({ color: 0x22252a, metalness: 0.5, roughness: 0.4 })
  );
}

function cardboard(): THREE.MeshStandardMaterial {
  return cachedMaterial('props.cardboard', () => new THREE.MeshStandardMaterial({ color: 0xa8825a, roughness: 0.95 }));
}

function cardboardDark(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.cardboardDark',
    () => new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.95 })
  );
}

function plasticBlue(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.plasticBlue',
    () => new THREE.MeshStandardMaterial({ color: 0x2e6db4, roughness: 0.45 })
  );
}

function plasticGreen(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.plasticGreen',
    () => new THREE.MeshStandardMaterial({ color: 0x3f8f4a, roughness: 0.5 })
  );
}

function plasticRed(): THREE.MeshStandardMaterial {
  return cachedMaterial('props.plasticRed', () => new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.45 }));
}

function plasticWhite(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.plasticWhite',
    () => new THREE.MeshStandardMaterial({ color: 0xdcdcdc, roughness: 0.5 })
  );
}

function plasticBlack(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.plasticBlack',
    () => new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.6 })
  );
}

function fabricBeige(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.fabricBeige',
    () => new THREE.MeshStandardMaterial({ color: 0xd9c9a6, roughness: 0.95 })
  );
}

function fabricLight(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.fabricLight',
    () => new THREE.MeshStandardMaterial({ color: 0xeae6dc, roughness: 0.95 })
  );
}

function fabricBlue(): THREE.MeshStandardMaterial {
  return cachedMaterial('props.fabricBlue', () => new THREE.MeshStandardMaterial({ color: 0x2b4f8e, roughness: 0.9 }));
}

function fabricBlack(): THREE.MeshStandardMaterial {
  return cachedMaterial('props.fabricBlack', () => new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.9 }));
}

function chrome(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.chrome',
    () => new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.25 })
  );
}

function frameMat(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.frame',
    () => new THREE.MeshStandardMaterial({ color: 0x17191d, metalness: 0.4, roughness: 0.5 })
  );
}

function purple(): THREE.MeshStandardMaterial {
  return cachedMaterial('props.purple', () => new THREE.MeshStandardMaterial({ color: 0x6a3fa0, roughness: 0.7 }));
}

function led(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.led',
    () =>
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdcefff, emissiveIntensity: 2.4, roughness: 0.4 })
  );
}

function gateMetal(): THREE.MeshStandardMaterial {
  return cachedMaterial(
    'props.gate',
    () => new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: 0.7, roughness: 0.5 })
  );
}

function perforatedMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('props.perforated', () => {
    const map = posterTexture('props.perforated', 256, 256, 3, drawPerforated);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.6 });
  });
}

/* ------------------------------ утилиты ------------------------------ */

interface BoxOpts {
  cast?: boolean;
  recv?: boolean;
  rot?: [number, number, number];
}

/** Быстрое создание коробчатого меша с позиции и флагами теней. */
function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  opts: BoxOpts = {}
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (opts.rot) mesh.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
  mesh.castShadow = opts.cast ?? false;
  mesh.receiveShadow = opts.recv ?? true;
  return mesh;
}

/**
 * Постер в рамке: рамка + полотно с процедурной текстурой; ориентация задаётся rotY.
 * Группа ставится НА ПЛОСКОСТЬ СТЕНУ: x/z, которые передаёт вызывающий код, —
 * координата стены; задняя грань рамки лежит ровно на ней (локальный z = 0).
 */
function framedPoster(
  w: number,
  h: number,
  texture: THREE.Texture,
  x: number,
  y: number,
  z: number,
  rotY: number
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  const frame = box(w + 0.09, h + 0.09, 0.035, frameMat(), 0, 0, 0.0175, { cast: true });
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.65, metalness: 0 })
  );
  art.position.z = 0.0375;
  group.add(frame, art);
  return group;
}

/** InstancedMesh для повторяющихся мелких деталей: матрицы задаются коллбэком. */
function makeInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  place: (dummy: THREE.Object3D, index: number) => void,
  castShadow = false
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    place(dummy, i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/* ------------------------------ правая стена: высокий верстак ------------------------------ */

/** Металлический верстак вдоль правой стены (x = +6): столешница на высоте 2.05 м. */
function buildRightWorkbench(group: THREE.Group): void {
  const len = 2.8; // вдоль Z
  const depth = 0.55; // вдоль X
  const topY = 2.05;
  const cx = ROOM.width / 2 - depth / 2; // задняя кромка ровно на стене (x = +6)
  const cz = -0.6;

  // столешница
  group.add(box(depth, 0.05, len, topSteel(), cx, topY, cz, { cast: true, recv: true }));

  // четыре ножки
  const legGeo = new THREE.BoxGeometry(0.06, topY - 0.05, 0.06);
  const legMat = steelLeg();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(cx + sx * (depth / 2 - 0.04), (topY - 0.05) / 2, cz + sz * (len / 2 - 0.05));
      leg.castShadow = true;
      group.add(leg);
    }
  }

  // нижняя полка и диагональные распорки
  group.add(box(depth - 0.06, 0.04, len - 0.16, steelGray(), cx, 0.35, cz, { recv: true }));
  for (const sz of [-1, 1]) {
    group.add(box(0.04, 0.04, len - 0.16, steelGray(), cx + sz * (depth / 2 - 0.06), topY - 0.12, cz));
  }

  // мелкие предметы у правого (дальнего) края столешницы: InstancedMesh для повторяющихся форм
  const rand = mulberry32(101);
  const jarGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10);
  const canGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.13, 10);
  const bottleGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.19, 8);
  const jarMats = [plasticRed(), plasticGreen(), plasticWhite()];
  for (const mat of jarMats) {
    const jars = makeInstanced(jarGeo, mat, 2, (dummy, i) => {
      dummy.position.set(cx - 0.12 + rand() * 0.1, topY + 0.075, cz - len / 2 + 0.2 + i * 0.12 + rand() * 0.05);
      dummy.rotation.y = rand() * Math.PI;
      dummy.updateMatrix();
    });
    group.add(jars);
  }
  const cans = makeInstanced(canGeo, plasticBlack(), 3, (dummy, i) => {
    dummy.position.set(cx + 0.08, topY + 0.09, cz - len / 2 + 0.15 + i * 0.1 + rand() * 0.04);
    dummy.rotation.y = rand() * Math.PI;
    dummy.updateMatrix();
  });
  const bottles = makeInstanced(bottleGeo, plasticBlue(), 3, (dummy, i) => {
    dummy.position.set(cx - 0.05 + rand() * 0.14, topY + 0.12, cz - len / 2 + 0.45 + i * 0.11);
    dummy.rotation.y = rand() * Math.PI;
    dummy.updateMatrix();
  });
  group.add(cans, bottles);

  // ящик с инструментами у края столешницы
  group.add(box(0.28, 0.14, 0.18, plasticRed(), cx, topY + 0.12, cz + 0.9, { cast: true }));
  group.add(box(0.28, 0.03, 0.18, plasticBlack(), cx, topY + 0.2, cz + 0.9));

  // постер на правой стене над верстаком (ближе к переднему углу); группа — на плоскости стены
  group.add(
    framedPoster(
      0.75,
      1.05,
      posterTexture('poster.blue.right', 256, 384, 21, drawBluePoster),
      ROOM.width / 2,
      2.4,
      1.35,
      -Math.PI / 2
    )
  );
}

/* ------------------------------ дальняя стена: два стеллажа и инвентарь ------------------------------ */

/** Металлический стеллаж вдоль дальней стены (z = -6). */
function buildShelfUnit(group: THREE.Group, cx: number, width: number): THREE.Group {
  const shelf = new THREE.Group();
  // задняя кромка полок (depth 0.45) ровно на стене: центр = -depth/2 + 0.225
  shelf.position.set(cx, 0, -ROOM.depth / 2 + 0.225);
  const depth = 0.45;
  const height = 1.9;

  // вертикальные стойки
  const uprightGeo = new THREE.BoxGeometry(0.05, height, 0.05);
  const uprightMat = steelLeg();
  for (const sx of [-1, 1]) {
    const upright = new THREE.Mesh(uprightGeo, uprightMat);
    upright.position.set(sx * (width / 2 - 0.025), height / 2, 0);
    upright.castShadow = true;
    shelf.add(upright);
  }

  // четыре полки
  const boardGeo = new THREE.BoxGeometry(width, 0.035, depth);
  const boardMat = steelGray();
  const tierYs = [0.18, 0.68, 1.18, 1.68];
  for (const y of tierYs) {
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, y, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    shelf.add(board);
  }

  // задние распорки
  shelf.add(box(width, 0.03, 0.03, steelGray(), 0, height * 0.98, -depth / 2 + 0.02));
  shelf.add(box(width, 0.03, 0.03, steelGray(), 0, height * 0.5, -depth / 2 + 0.02));

  group.add(shelf);
  return shelf;
}

/** Инвентарь на стеллажах: коробки, банки, бутылки автохимии, ключи — мелкие формы через InstancedMesh. */
function populateShelves(group: THREE.Group): void {
  const rand = mulberry32(202);
  const shelfCenters = [-1.65, 1.65];
  const tierYs = [0.2, 0.7, 1.2, 1.7];

  // картонные коробки (крупные — с тенями, уникальные размеры)
  const boxSpecs: Array<[number, number, number, boolean]> = [
    [0.42, 0.3, 0.34, true],
    [0.3, 0.24, 0.28, true],
    [0.26, 0.2, 0.3, true],
    [0.36, 0.26, 0.3, true],
  ];
  let bi = 0;
  for (const tier of [0, 2]) {
    for (const cx of shelfCenters) {
      const spec = boxSpecs[bi % boxSpecs.length];
      bi += 1;
      group.add(
        box(
          spec[0],
          spec[1],
          spec[2],
          bi % 2 === 0 ? cardboard() : cardboardDark(),
          cx - 0.55 + rand() * 0.3,
          tierYs[tier] + spec[1] / 2 + 0.02,
          -ROOM.depth / 2 + 0.225, // центр полок стеллажа (движется вместе с ним)
          {
            cast: true,
          }
        )
      );
    }
  }

  // консервные/жестяные банки: InstancedMesh
  const canGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.12, 10);
  const canMats = [steelGray(), plasticRed(), plasticWhite()];
  canMats.forEach((mat) => {
    const cans = makeInstanced(canGeo, mat, 7, (dummy, index) => {
      const cx = shelfCenters[index % 2] + (rand() - 0.5) * 1.2;
      const tier = Math.floor(rand() * 4);
      dummy.position.set(cx, tierYs[tier] + 0.08, -ROOM.depth / 2 + 0.1 + rand() * 0.25);
      dummy.rotation.y = rand() * Math.PI;
      dummy.updateMatrix();
    });
    group.add(cans);
  });

  // бутылки автохимии: InstancedMesh (конусное тело + горлышко имитирует форма)
  const bottleGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.2, 8);
  const bottleMats = [plasticBlue(), plasticGreen(), plasticRed(), plasticWhite()];
  bottleMats.forEach((mat) => {
    const bottles = makeInstanced(bottleGeo, mat, 4, (dummy) => {
      const cx = shelfCenters[1] + (rand() - 0.5) * 1.3;
      const tier = Math.floor(rand() * 4);
      dummy.position.set(cx, tierYs[tier] + 0.12, -ROOM.depth / 2 + 0.08 + rand() * 0.26);
      dummy.rotation.y = rand() * Math.PI * 2;
      dummy.updateMatrix();
    });
    group.add(bottles);
  });

  // ключи/инструмент, приставленные к переднему краю полок: тонкие планки
  const toolGeo = new THREE.BoxGeometry(0.025, 0.16, 0.012);
  const tools = makeInstanced(toolGeo, chrome(), 6, (dummy) => {
    const cx = shelfCenters[Math.floor(rand() * 2)] + (rand() - 0.5) * 1.4;
    const tier = Math.floor(rand() * 4);
    dummy.position.set(cx, tierYs[tier] + 0.09, -ROOM.depth / 2 + 0.42);
    dummy.rotation.set(rand() * 0.4 - 0.2, rand() * Math.PI, Math.PI / 2 + (rand() - 0.5) * 0.5);
    dummy.updateMatrix();
  });
  group.add(tools);
}

/** Два синих постера в рамках над стеллажами на дальней стене (группа — на плоскости стены). */
function buildBackWallPosters(group: THREE.Group): void {
  const texA = posterTexture('poster.blue.back1', 256, 384, 31, drawBluePoster);
  const texB = posterTexture('poster.blue.back2', 256, 384, 37, drawBluePoster);
  group.add(framedPoster(0.62, 0.88, texA, -1.65, 2.5, -ROOM.depth / 2, 0));
  group.add(framedPoster(0.62, 0.88, texB, 1.65, 2.5, -ROOM.depth / 2, 0));
}

/** Лыжи, сноуборд и палки на кронштейнах под потолком вдоль дальней стены. */
function buildCeilingGear(group: THREE.Group): void {
  const bracketMat = steelLeg();
  const bracketY = 2.62;
  const zWall = -ROOM.depth / 2 + 0.025; // кронштейн 0.05 по Z: задняя грань на стене

  // L-образные кронштейны
  for (const bx of [-2.85, 0.0, 2.9]) {
    group.add(box(0.05, 0.3, 0.05, bracketMat, bx, bracketY, zWall));
    group.add(box(0.05, 0.04, 0.22, bracketMat, bx, bracketY - 0.13, zWall + 0.09));
  }

  // лыжи: две тонкие длинные планки, свисают с кронштейнов почти вертикально
  const skiGeo = new THREE.BoxGeometry(0.09, 1.4, 0.02);
  const skiMat = cachedMaterial(
    'props.ski',
    () => new THREE.MeshStandardMaterial({ color: 0x2c6ea8, metalness: 0.2, roughness: 0.6 })
  );
  for (const dx of [-0.05, 0.05]) {
    const ski = new THREE.Mesh(skiGeo, skiMat);
    ski.position.set(-2.85 + dx, bracketY - 0.16 - 0.7, zWall + 0.14);
    ski.rotation.x = -0.1; // верх наклонён к стене
    ski.castShadow = true;
    group.add(ski);
  }

  // сноуборд: широкая доска
  const boardGeo = new THREE.BoxGeometry(0.24, 1.5, 0.035);
  const boardMat = cachedMaterial(
    'props.board',
    () => new THREE.MeshStandardMaterial({ color: 0x1f2a36, metalness: 0.1, roughness: 0.7 })
  );
  const board = new THREE.Mesh(boardGeo, boardMat);
  board.position.set(0.0, bracketY - 0.18 - 0.75, zWall + 0.16);
  board.rotation.x = -0.08;
  board.castShadow = true;
  group.add(board);

  // палки: две тонкие трубки в углу
  const poleGeo = new THREE.CylinderGeometry(0.014, 0.014, 1.1, 6);
  for (const dx of [-0.04, 0.04]) {
    const pole = new THREE.Mesh(poleGeo, chrome());
    pole.position.set(2.9 + dx, bracketY - 0.14 - 0.55, zWall + 0.12);
    pole.rotation.x = -0.08;
    group.add(pole);
  }
}

/* ------------------------------ левая стена (дальний план): ворота ------------------------------ */

/** Массивные чёрные секционные ворота на левой стене (x = -6), z ∈ [-2.35, -0.95]. */
function buildGate(group: THREE.Group): void {
  // планки 0.035 по X: центр = -width/2 + 0.0175, задняя грань ровно на стене
  const gateX = -ROOM.width / 2 + 0.0175;
  const gateHeight = 2.3;

  // планки секций: InstancedMesh (две створки × 8 рядов)
  const slatGeo = new THREE.BoxGeometry(0.035, 0.25, 0.66);
  const slats = makeInstanced(
    slatGeo,
    gateMetal(),
    16,
    (dummy, index) => {
      const leaf = Math.floor(index / 8);
      const row = index % 8;
      dummy.position.set(gateX, 0.16 + row * 0.28, leaf === 0 ? -2.01 : -1.33);
      dummy.updateMatrix();
    },
    true
  );
  group.add(slats);

  // вертикальные направляющие створок и центральный стык (те же 0.035 — заподлицо со стеной)
  group.add(box(0.035, gateHeight, 0.06, gateMetal(), gateX, gateHeight / 2, -2.35, { cast: true }));
  group.add(box(0.035, gateHeight, 0.06, gateMetal(), gateX, gateHeight / 2, -0.95, { cast: true }));
  group.add(box(0.035, gateHeight, 0.05, gateMetal(), gateX, gateHeight / 2, -1.67, { cast: true }));

  // горизонтальные ручки-штрихи на стыке
  group.add(box(0.05, 0.03, 0.5, chrome(), gateX + 0.05, 1.1, -1.67));

  // труба рядом с воротами (вертикальная + отвод вверх): радиус 0.05, задняя грань на стене
  const pipeMat = steelDark();
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 10), pipeMat);
  pipe.position.set(-ROOM.width / 2 + 0.05, 1.45, -0.78);
  pipe.castShadow = true;
  group.add(pipe);
  const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 10), pipeMat);
  elbow.position.set(-ROOM.width / 2 + 0.05, 2.98, -0.66);
  elbow.rotation.x = Math.PI / 2;
  group.add(elbow);
  group.add(box(0.14, 0.06, 0.14, steelDark(), -ROOM.width / 2 + 0.07, 0.03, -0.78, { recv: true }));

  // горизонтальный светильник над воротами: корпус заподлицо, LED выступает к комнате
  group.add(box(0.1, 0.06, 1.5, steelLeg(), -ROOM.width / 2 + 0.05, 2.52, -1.65, { cast: true }));
  group.add(box(0.06, 0.02, 1.4, led(), -ROOM.width / 2 + 0.11, 2.49, -1.65));
}

/* ------------------------------ левая стена: верстак у ворот ------------------------------ */

/** Металлический верстак с тёмной столешницей у ворот + перфорированная панель, канистра, коробка. */
function buildGateWorkbench(group: THREE.Group): void {
  const len = 0.95; // вдоль Z
  const depth = 0.5;
  const topY = 0.95;
  const cz = -0.35;
  const cx = -ROOM.width / 2 + depth / 2; // задняя кромка столешницы ровно на стене (x = -6)

  group.add(box(depth, 0.05, len, topDark(), cx, topY, cz, { cast: true, recv: true }));

  const legGeo = new THREE.BoxGeometry(0.05, topY - 0.05, 0.05);
  const legMat = steelLeg();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(cx + sx * (depth / 2 - 0.04), (topY - 0.05) / 2, cz + sz * (len / 2 - 0.05));
      leg.castShadow = true;
      group.add(leg);
    }
  }
  group.add(box(depth - 0.08, 0.03, len - 0.14, steelGray(), cx, 0.4, cz, { recv: true }));

  // перфорированная панель с инструментами над верстаком (толщина 0.02, заподлицо со стеной)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.9, 0.75), perforatedMaterial());
  panel.position.set(-ROOM.width / 2 + 0.01, 1.75, cz);
  panel.castShadow = true;
  group.add(panel);

  // инструменты на панели: мелкие планки-ключи через InstancedMesh
  const rand = mulberry32(303);
  const toolGeo = new THREE.BoxGeometry(0.02, 0.22, 0.02);
  const tools = makeInstanced(toolGeo, chrome(), 9, (dummy) => {
    dummy.position.set(-ROOM.width / 2 + 0.06, 1.45 + rand() * 0.55, cz + (rand() - 0.5) * 0.6);
    dummy.rotation.set(rand() * 0.3, rand() * Math.PI, Math.PI / 2 + (rand() - 0.5) * 0.6);
    dummy.updateMatrix();
  });
  group.add(tools);

  // синяя канистра 19 л у пола рядом с верстаком
  group.add(box(0.34, 0.44, 0.26, plasticBlue(), cx - 0.05, 0.22, 0.42, { cast: true }));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), plasticBlack());
  cap.position.set(cx - 0.05, 0.47, 0.42);
  group.add(cap);
  group.add(box(0.03, 0.16, 0.03, plasticBlack(), cx - 0.05 + 0.14, 0.36, 0.42)); // ручка

  // коробка рядом
  group.add(box(0.3, 0.22, 0.26, cardboard(), cx - 0.02, 0.11, 0.78, { cast: true }));
  group.add(box(0.3, 0.03, 0.26, cardboardDark(), cx - 0.02, 0.235, 0.78));
}

/* ------------------------------ левая стена: постеры, полка, чайник ------------------------------ */

/** Большой синий постер с ретро-автомобилем и узкая чёрная полка с открытками и мини-машинками. */
function buildLeftMidDecor(group: THREE.Group): void {
  const wallX = -ROOM.width / 2; // плоскость стены: постеры и кромки полок заподлицо

  // ретро-постер (большой синий)
  group.add(
    framedPoster(
      0.8,
      0.8,
      posterTexture('poster.retro', 384, 512, 41, drawRetroCarPoster),
      wallX,
      2.3,
      0.55,
      Math.PI / 2
    )
  );

  // узкая чёрная полка (над тумбой с чайником): задние кромки на стене
  const shelfY = 1.7;
  const shelfZ = 0.45;
  group.add(box(0.18, 0.03, 0.55, plasticBlack(), wallX + 0.09, shelfY, shelfZ, { cast: true }));
  group.add(box(0.03, 0.12, 0.55, plasticBlack(), wallX + 0.015, shelfY - 0.06, shelfZ));

  // открытки: тонкие плоскости, слегка повёрнутые — InstancedMesh
  const cardGeo = new THREE.PlaneGeometry(0.1, 0.07);
  const cardRand = mulberry32(51);
  const cards = makeInstanced(cardGeo, plasticWhite(), 9, (dummy, index) => {
    dummy.position.set(wallX + 0.05, shelfY + 0.055, shelfZ - 0.2 + (index % 3) * 0.16 + cardRand() * 0.06);
    dummy.rotation.set(-0.15, Math.PI / 2 + (cardRand() - 0.5) * 0.4, (cardRand() - 0.5) * 0.3);
    dummy.updateMatrix();
  });
  group.add(cards);
  const cards2 = makeInstanced(cardGeo, plasticBlue(), 4, (dummy, index) => {
    dummy.position.set(wallX + 0.055, shelfY + 0.05, shelfZ + 0.12 + (index % 2) * 0.1 + cardRand() * 0.05);
    dummy.rotation.set(-0.2, Math.PI / 2 + (cardRand() - 0.5) * 0.5, 0);
    dummy.updateMatrix();
  });
  group.add(cards2);

  // мини-машинки на полке — InstancedMesh (коробочки со случайным поворотом и масштабом)
  const carGeo = new THREE.BoxGeometry(0.07, 0.03, 0.04);
  const cars = makeInstanced(carGeo, plasticRed(), 5, (dummy, index) => {
    const s = 0.8 + cardRand() * 0.5;
    dummy.scale.set(s, s, s);
    dummy.position.set(wallX + 0.06, shelfY + 0.035, shelfZ - 0.22 + (index % 3) * 0.09 + cardRand() * 0.12);
    dummy.rotation.set(0, cardRand() * Math.PI * 2, 0);
    dummy.updateMatrix();
  });
  group.add(cars);
}

/** Чёрный электрочайник и капсульная кофеварка на низкой тумбе ниже розеток. */
function buildKettleAndCoffee(group: THREE.Group): void {
  const wallX = -ROOM.width / 2;
  const counterZ = 0.4; // центр тумбы по Z
  const topY = 0.82;

  // низкая тумба под розетки (ширина 0.32 — задняя грань на стене)
  group.add(box(0.32, topY, 0.6, plasticBlack(), wallX + 0.16, topY / 2, counterZ, { cast: true, recv: true }));

  // розетки на стене над тумбой (толщина 0.02 — заподлицо)
  group.add(box(0.02, 0.08, 0.08, plasticWhite(), wallX + 0.01, topY + 0.35, counterZ - 0.12));
  group.add(box(0.02, 0.08, 0.08, plasticWhite(), wallX + 0.01, topY + 0.35, counterZ + 0.12));

  // электрочайник: корпус + носик + ручка-дуга
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.24, 12), plasticBlack());
  kettle.position.set(wallX + 0.22, topY + 0.12, counterZ - 0.14);
  kettle.castShadow = true;
  group.add(kettle);
  group.add(box(0.05, 0.03, 0.09, plasticBlack(), wallX + 0.22 + 0.09, topY + 0.22, counterZ - 0.14)); // носик
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 10, Math.PI), plasticBlack());
  handle.position.set(wallX + 0.22 - 0.09, topY + 0.13, counterZ - 0.14);
  handle.rotation.y = Math.PI / 2;
  handle.rotation.z = Math.PI / 2;
  group.add(handle);

  // капсульная кофеварка: корпус + колпачок капсулы + поддон
  group.add(box(0.18, 0.26, 0.16, plasticBlack(), wallX + 0.2, topY + 0.13, counterZ + 0.14, { cast: true }));
  const capsule = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 8), chrome());
  capsule.position.set(wallX + 0.2, topY + 0.28, counterZ + 0.11);
  group.add(capsule);
  group.add(box(0.14, 0.02, 0.1, chrome(), wallX + 0.2, topY + 0.01, counterZ + 0.1));
}

/** Оранжево-красный постер и вертикальная LED-панель рядом с ним. */
function buildOrangePosterAndLed(group: THREE.Group): void {
  const wallX = -ROOM.width / 2; // плоскость стены
  group.add(
    framedPoster(
      0.4,
      0.55,
      posterTexture('poster.orange', 256, 384, 61, drawOrangePoster),
      wallX,
      2.3,
      1.05,
      Math.PI / 2
    )
  );

  // вертикальная LED-панель справа от оранжевого постера: корпус заподлицо, LED к комнате
  group.add(box(0.05, 0.75, 0.09, steelLeg(), wallX + 0.025, 1.9, 1.42));
  group.add(box(0.02, 0.68, 0.06, led(), wallX + 0.065, 1.9, 1.42));
}

/* ------------------------------ левая стена (ближний план): рейка, постеры, швабра ------------------------------ */

/** Чёрная рейка с крючками: рюкзак, мешок/полотенце, кепки, перчатки. */
function buildRailAndHangings(group: THREE.Group): void {
  // рейка 0.04×0.04: задняя грань ровно на стене (x = -width/2)
  const wallX = -ROOM.width / 2 + 0.02;
  const railY = 1.95;
  const railZ0 = 1.5;
  const railZ1 = 2.3;

  // рейка
  group.add(box(0.04, 0.04, railZ1 - railZ0, plasticBlack(), wallX, railY, (railZ0 + railZ1) / 2));

  // крючки — InstancedMesh
  const hookGeo = new THREE.TorusGeometry(0.028, 0.008, 6, 10);
  const hooks = makeInstanced(hookGeo, chrome(), 5, (dummy, index) => {
    dummy.position.set(wallX + 0.03, railY - 0.03, railZ0 + 0.08 + index * 0.17);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
  });
  group.add(hooks);

  // бежевый рюкзак: корпус + клапан + лямки
  group.add(box(0.22, 0.3, 0.12, fabricBeige(), wallX + 0.12, railY - 0.28, railZ0 + 0.08, { cast: true }));
  group.add(box(0.2, 0.12, 0.05, fabricBeige(), wallX + 0.14, railY - 0.16, railZ0 + 0.08));
  group.add(box(0.02, 0.24, 0.02, fabricBlack(), wallX + 0.03, railY - 0.26, railZ0 + 0.03));
  group.add(box(0.02, 0.24, 0.02, fabricBlack(), wallX + 0.03, railY - 0.26, railZ0 + 0.13));

  // светлый мешок/полотенце (висит на крючках, задник у рейки)
  group.add(box(0.18, 0.38, 0.06, fabricLight(), wallX + 0.07, railY - 0.3, railZ0 + 0.3, { cast: true }));

  // кепки: полусфера + козырёк (две штуки, одна синяя, одна чёрная)
  const capGeo = new THREE.SphereGeometry(0.055, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const brimGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.012, 10);
  const caps: Array<[number, THREE.Material]> = [
    [railZ0 + 0.45, fabricBlue()],
    [railZ0 + 0.6, fabricBlack()],
  ];
  for (const [z, mat] of caps) {
    const dome = new THREE.Mesh(capGeo, mat);
    dome.position.set(wallX + 0.07, railY - 0.16, z);
    group.add(dome);
    const brim = new THREE.Mesh(brimGeo, mat);
    brim.position.set(wallX + 0.11, railY - 0.165, z + 0.05);
    brim.rotation.z = Math.PI / 2;
    group.add(brim);
  }

  // перчатки: синяя и чёрная пары висят на крючках рейки
  group.add(box(0.05, 0.1, 0.02, fabricBlue(), wallX + 0.03, railY - 0.24, railZ1 - 0.22));
  group.add(box(0.05, 0.1, 0.02, fabricBlue(), wallX + 0.03, railY - 0.24, railZ1 - 0.15));
  group.add(box(0.05, 0.1, 0.02, fabricBlack(), wallX + 0.03, railY - 0.24, railZ1 - 0.07));
  group.add(box(0.05, 0.1, 0.02, fabricBlack(), wallX + 0.03, railY - 0.24, railZ1));
}

/** Зелёный и синий постеры в рамках, между ними вертикальная LED-панель и полка с инструментами/фигурками. */
function buildNearWallDecor(group: THREE.Group): void {
  // wallX — плоскость стены: постеры заподлицо, LED-корпус и полка касаются стены
  const wallX = -ROOM.width / 2;

  group.add(
    framedPoster(0.38, 0.52, posterTexture('poster.green', 256, 384, 71, drawGreenPoster), wallX, 2.5, 1.6, Math.PI / 2)
  );
  group.add(
    framedPoster(
      0.38,
      0.52,
      posterTexture('poster.blue.near', 256, 384, 77, drawBluePoster),
      wallX,
      2.5,
      2.05,
      Math.PI / 2
    )
  );

  // вертикальная LED-панель между постерами: корпус заподлицо, LED к комнате
  group.add(box(0.05, 0.55, 0.09, steelLeg(), wallX + 0.025, 2.45, 1.825));
  group.add(box(0.02, 0.5, 0.06, led(), wallX + 0.04, 2.45, 1.825));

  // полка с инструментами и фигурками: задние кромки на стене
  const shelfY = 1.35;
  const shelfZ = 1.85;
  group.add(box(0.22, 0.03, 0.5, plasticBlack(), wallX + 0.11, shelfY, shelfZ, { cast: true }));
  group.add(box(0.02, 0.1, 0.5, plasticBlack(), wallX + 0.01, shelfY - 0.05, shelfZ));

  // инструменты на полке — InstancedMesh
  const toolGeo = new THREE.BoxGeometry(0.03, 0.14, 0.02);
  const tools = makeInstanced(toolGeo, chrome(), 4, (dummy, index) => {
    dummy.position.set(wallX + 0.08, shelfY + 0.09, shelfZ - 0.18 + index * 0.07);
    dummy.rotation.set(0, 0, Math.PI / 2 + (index - 1.5) * 0.15);
    dummy.updateMatrix();
  });
  group.add(tools);

  // фигурки: три цветные мини-фигуры
  const figGeo = new THREE.CylinderGeometry(0.025, 0.035, 0.12, 8);
  const figMats: Array<THREE.Material> = [plasticRed(), plasticGreen(), plasticBlue()];
  figMats.forEach((mat, i) => {
    const fig = new THREE.Mesh(figGeo, mat);
    fig.position.set(wallX + 0.12, shelfY + 0.075, shelfZ + 0.08 + i * 0.09);
    fig.rotation.y = i * 0.8;
    group.add(fig);
  });
}

/** Швабра с фиолетово-чёрной насадкой: прислонена к левой стене у пола. */
function buildMop(group: THREE.Group): void {
  // наклон к стене rot.z = 0.15, длина 1.1: верх рукояти смещён на -sin(0.15)*0.55 ≈ -0.082,
  // поэтому центр рукояти = -width/2 + 0.082 — верх упирается в стену
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 8), chrome());
  handle.position.set(-ROOM.width / 2 + 0.082, 0.55, 2.2);
  handle.rotation.z = 0.15; // наклон к стене
  handle.rotation.x = -0.1; // наклон к углу
  handle.castShadow = true;
  group.add(handle);

  // насадка: фиолетовая основа + чёрные полоски у нижнего конца рукояти
  group.add(box(0.3, 0.05, 0.14, purple(), -ROOM.width / 2 + 0.32, 0.04, 2.14, { cast: true, recv: true }));
  const stripGeo = new THREE.BoxGeometry(0.28, 0.012, 0.03);
  const strips = makeInstanced(stripGeo, fabricBlack(), 4, (dummy, index) => {
    dummy.position.set(-ROOM.width / 2 + 0.32, 0.072, 2.08 + index * 0.045);
    dummy.rotation.set(0, 0.15, 0);
    dummy.updateMatrix();
  });
  group.add(strips);
}

/* ------------------------------ сборка ------------------------------ */

/**
 * Добавляет в группу гаража весь детальный реквизит.
 * Крупные объекты отбрасывают тени (castShadow), мелкие инстансы — нет, ради FPS.
 */
export function populateGarageProps(room: THREE.Group): void {
  buildRightWorkbench(room);
  buildShelfUnit(room, -1.65, 2.0);
  buildShelfUnit(room, 1.65, 2.0);
  populateShelves(room);
  buildBackWallPosters(room);
  buildCeilingGear(room);
  buildGate(room);
  buildGateWorkbench(room);
  buildLeftMidDecor(room);
  buildKettleAndCoffee(room);
  buildOrangePosterAndLed(room);
  buildRailAndHangings(room);
  buildNearWallDecor(room);
  buildMop(room);
}
