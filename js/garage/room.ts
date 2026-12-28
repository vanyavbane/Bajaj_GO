import * as THREE from 'three';

/**
 * Гараж — базовая коробка вокруг центра координат (там стоит байк, пол на y = 0).
 * Масштаб подогнан под витрину (js/shopPreview.ts): байк ≈ 2.2 × 0.9 × 1.2 м,
 * камера витрины на расстоянии ≈ 4.8 м от центра и вращается вместе с комнатой
 * на 360°. Чтобы ни один объект у стен не попал между камерой и байком,
 * расстояние от центра (0, 0, 0) до стен и декора строго больше 4.8 м:
 * полуины 6 м, комната ≈ 12 × 12 × 3.2 м.
 * Материалы и процедурные Canvas-текстуры кэшируются на уровне модуля.
 */

const ROOM = {
  width: 12,
  depth: 12,
  height: 3.2,
};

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

type DrawMode = 'color' | 'bump' | 'rough';

function canvasTexture(
  key: string,
  size: number,
  srgb: boolean,
  seed: number,
  mode: DrawMode,
  draw: (ctx: CanvasRenderingContext2D, size: number, rand: () => number, mode: DrawMode) => void
): THREE.CanvasTexture {
  const hit = textureCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(`garage: canvas unavailable for "${key}"`);
  draw(ctx, size, mulberry32(seed), mode);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

/** Кирпич: серо-зелёные / серо-бирюзовые ряды со смещением на половину кирпича. */
const BRICK = { w: 118, h: 50, mortar: 6 };

function drawBricks(ctx: CanvasRenderingContext2D, size: number, rand: () => number, mode: DrawMode): void {
  const { w, h, mortar } = BRICK;
  const cols = Math.ceil(size / (w + mortar)) + 2;
  const rows = Math.ceil(size / (h + mortar)) + 1;
  // фон — шовный раствор
  ctx.fillStyle = mode === 'bump' ? '#303030' : mode === 'rough' ? '#d8d8d8' : '#9b9d96';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < rows; row++) {
    const y = row * (h + mortar);
    const shift = row % 2 === 1 ? -(w + mortar) / 2 : 0;
    for (let col = -1; col < cols; col++) {
      const x = shift + col * (w + mortar);
      if (mode === 'color') {
        const hue = 138 + rand() * 42; // серо-зелёный → серо-бирюзовый
        const sat = 0.05 + rand() * 0.13;
        const lig = 0.4 + rand() * 0.16;
        ctx.fillStyle = `hsl(${hue.toFixed(1)} ${(sat * 100).toFixed(1)}% ${(lig * 100).toFixed(1)}%)`;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.10)'; // тень нижней кромки — лёгкий объём
        ctx.fillRect(x, y + h - 3, w, 3);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(x, y, w, 2);
        for (let i = 0; i < 6; i++) {
          // крапины фактуры
          ctx.fillStyle = `rgba(0, 0, 0, ${(0.05 + rand() * 0.1).toFixed(2)})`;
          ctx.fillRect(x + rand() * w, y + rand() * h, 2 + rand() * 3, 1 + rand() * 2);
        }
      } else if (mode === 'bump') {
        ctx.fillStyle = '#cfcfcf';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(x, y, w, 2);
      } else {
        // шероховатость: кирпич матовый, шов ещё шероховатее
        ctx.fillStyle = '#b0b0b0';
        ctx.fillRect(x, y, w, h);
      }
    }
  }
}

/** Потолок: почти чёрный матовый бетон с мелкими крапинами. */
function drawConcrete(ctx: CanvasRenderingContext2D, size: number, rand: () => number, mode: DrawMode): void {
  ctx.fillStyle = mode === 'bump' ? '#666666' : '#0b0d0f';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const v = mode === 'bump' ? 70 + Math.floor(rand() * 40) : 16 + Math.floor(rand() * 12);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 4})`;
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 3);
  }
  ctx.strokeStyle = 'rgba(28, 32, 36, 0.8)'; // редкие швы плит
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    const y = rand() * size;
    ctx.moveTo(rand() * size, y);
    ctx.lineTo(rand() * size, y + (rand() - 0.5) * 40);
    ctx.stroke();
  }
}

function brickTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return {
    map: canvasTexture('garage.brick.color', 512, true, 7, 'color', drawBricks),
    bumpMap: canvasTexture('garage.brick.bump', 512, false, 7, 'bump', drawBricks),
    roughnessMap: canvasTexture('garage.brick.rough', 512, false, 7, 'rough', drawBricks),
  };
}

function concreteTexture(mode: DrawMode): THREE.CanvasTexture {
  return canvasTexture(`garage.ceiling.${mode}`, 256, mode === 'color', 11, mode, drawConcrete);
}

/* ------------------------------ материалы ------------------------------ */

const materialCache = new Map<string, THREE.Material>();

function cachedMaterial<T extends THREE.Material>(key: string, build: () => T): T {
  const hit = materialCache.get(key);
  if (hit) return hit as T;
  const mat = build();
  materialCache.set(key, mat);
  return mat;
}

function floorMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('garage.floor', () => {
    // гладкий почти белый глянцевый наливной пол
    return new THREE.MeshStandardMaterial({ color: 0xf3f5f6, roughness: 0.1, metalness: 0.05, envMapIntensity: 1.1 });
  }) as THREE.MeshStandardMaterial;
}

function stripMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('garage.strip', () => {
    // тёмная центральная полоса под байком — прямоугольные секции
    return new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.35, metalness: 0.25 });
  }) as THREE.MeshStandardMaterial;
}

function ceilingMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('garage.ceiling', () => {
    // чёрный матовый бетон
    const map = concreteTexture('color');
    return new THREE.MeshStandardMaterial({
      map,
      bumpMap: concreteTexture('bump'),
      bumpScale: 0.4,
      roughness: 0.95,
      metalness: 0,
    });
  }) as THREE.MeshStandardMaterial;
}

function wireMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('garage.wire', () => {
    // открытая чёрная проводка: трубы и кабель-каналы
    return new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.55, metalness: 0.25 });
  }) as THREE.MeshStandardMaterial;
}

function housingMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('garage.housing', () => {
    // алюминиевый корпус светильников
    return new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.45, metalness: 0.7 });
  }) as THREE.MeshStandardMaterial;
}

function ledMaterial(): THREE.MeshStandardMaterial {
  return cachedMaterial('garage.led', () => {
    // эмиссивные плафоны LED
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdcefff,
      emissiveIntensity: 2.6,
      roughness: 0.4,
    });
  }) as THREE.MeshStandardMaterial;
}

/** Стена: кирпичная плоскость с собственным репитом текстуры под длину стены. */
function makeWall(length: number): THREE.Mesh {
  const tex = brickTextures();
  const map = tex.map.clone();
  const bumpMap = tex.bumpMap.clone();
  const roughnessMap = tex.roughnessMap.clone();
  for (const t of [map, bumpMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    // одна область текстуры ≈ 1.4 × 1.4 м
    t.repeat.set(length / 1.4, ROOM.height / 1.4);
    t.needsUpdate = true;
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(length, ROOM.height),
    new THREE.MeshStandardMaterial({ map, bumpMap, roughnessMap, bumpScale: 0.4, roughness: 1, metalness: 0.05 })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addWalls(group: THREE.Group): void {
  const { width, depth, height } = ROOM;
  const back = makeWall(width);
  back.position.set(0, height / 2, -depth / 2);
  const front = makeWall(width);
  front.rotation.y = Math.PI;
  front.position.set(0, height / 2, depth / 2);
  const left = makeWall(depth);
  left.rotation.y = Math.PI / 2;
  left.position.set(-width / 2, height / 2, 0);
  const right = makeWall(depth);
  right.rotation.y = -Math.PI / 2;
  right.position.set(width / 2, height / 2, 0);
  group.add(back, front, left, right);
}

function addFloor(group: THREE.Group): void {
  const { width, depth } = ROOM;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMaterial());
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = true;
  floor.receiveShadow = true;
  group.add(floor);

  // центральная тёмная полоса из прямоугольных секций: строго по центру (0, 0),
  // вдоль продольной оси мотоцикла (X — байк стоит длиной по X, см. js/shopPreview.ts).
  // Байк ≈ 2.2 × 0.9 м — запас по длине 5.6 м и по ширине 1.6 м.
  const sections = 6;
  const stripWidth = 1.6;
  const totalLength = 5.6;
  const gap = 0.12;
  const sectionLength = (totalLength - gap * (sections - 1)) / sections;
  const geometry = new THREE.BoxGeometry(sectionLength, 0.024, stripWidth);
  const startX = -totalLength / 2 + sectionLength / 2;
  for (let i = 0; i < sections; i++) {
    const section = new THREE.Mesh(geometry, stripMaterial());
    section.position.set(startX + i * (sectionLength + gap), 0.012, 0);
    section.castShadow = true;
    section.receiveShadow = true;
    group.add(section);
  }
}

function addCeiling(group: THREE.Group): void {
  const { width, depth, height } = ROOM;
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilingMaterial());
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = height;
  ceiling.castShadow = true;
  ceiling.receiveShadow = true;
  group.add(ceiling);
}

/* ------------------------------ открытая чёрная проводка ------------------------------ */

function addWiring(group: THREE.Group): void {
  const { width, depth, height } = ROOM;
  const wire = wireMaterial();
  const pipeRadius = 0.045;
  const pipeLength = width - 0.4;
  const pipeGeometry = new THREE.CylinderGeometry(pipeRadius, pipeRadius, pipeLength, 10);

  // горизонтальные трубы под потолком вдоль длинных стен
  for (const z of [-depth / 2 + 0.09, depth / 2 - 0.09]) {
    const pipe = new THREE.Mesh(pipeGeometry, wire);
    pipe.rotation.z = Math.PI / 2; // ось цилиндра вдоль X
    pipe.position.set(0, height - 0.3, z);
    pipe.castShadow = true;
    group.add(pipe);
  }

  // вертикальные трубы в углах
  const dropGeometry = new THREE.CylinderGeometry(pipeRadius, pipeRadius, height - 0.5, 10);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const drop = new THREE.Mesh(dropGeometry, wire);
      drop.position.set(sx * (width / 2 - 0.12), (height - 0.5) / 2, sz * (depth / 2 - 0.12));
      drop.castShadow = true;
      group.add(drop);
    }
  }

  // кабель-каналы вдоль боковых стен
  const channelGeometry = new THREE.BoxGeometry(0.07, 0.07, depth - 0.4);
  for (const sx of [-1, 1]) {
    const channel = new THREE.Mesh(channelGeometry, wire);
    channel.position.set(sx * (width / 2 - 0.05), 2.3, 0);
    channel.castShadow = true;
    group.add(channel);
  }
}

/* ------------------------------ LED-освещение ------------------------------ */

/** Ряды длинных линейных потолочных светильников: корпус + эмиссивная линейка + источник света. */
function addCeilingFixtures(group: THREE.Group): void {
  const { height } = ROOM;
  const led = ledMaterial();
  const housingGeometry = new THREE.BoxGeometry(0.14, 0.06, 2.3);
  const panelGeometry = new THREE.BoxGeometry(0.1, 0.012, 2.2);
  const rows = [-3, 3];
  const columns = [-3.6, 0, 3.6];
  for (const z of rows) {
    for (const x of columns) {
      const housing = new THREE.Mesh(housingGeometry, housingMaterial());
      housing.position.set(x, height - 0.05, z);
      housing.castShadow = true;
      const panel = new THREE.Mesh(panelGeometry, led);
      panel.position.set(x, height - 0.085, z);
      group.add(housing, panel);
    }
    // один источник света на ряд (тени не включаем — экономим FPS)
    const light = new THREE.PointLight(0xeaf4ff, 18, 7, 2);
    light.position.set(0, height - 0.35, z);
    group.add(light);
  }
}

/** Вертикальные узкие настенные LED-панели на боковых стенах (разведены вдоль новых стен). */
function addWallLeds(group: THREE.Group): void {
  const { width, depth } = ROOM;
  const led = ledMaterial();
  const panelGeometry = new THREE.BoxGeometry(0.05, 1.7, 0.1);
  const zs = [-depth / 3, 0, depth / 3];
  for (const sx of [-1, 1]) {
    for (const z of zs) {
      const panel = new THREE.Mesh(panelGeometry, led);
      panel.position.set(sx * (width / 2 - 0.03), 1.5, z);
      group.add(panel);
    }
    // мягкая подсветка стены от панелей
    const light = new THREE.PointLight(0xdcefff, 8, 4, 2);
    light.position.set(sx * (width / 2 - 0.4), 1.6, 0);
    group.add(light);
  }
}

/**
 * Ключевое освещение: тени включены только на одном источнике (key),
 * чтобы не просадить FPS. Остальное — эмиссивные плафоны и слакие point-света.
 */
function addLighting(group: THREE.Group): void {
  group.add(new THREE.HemisphereLight(0xe6f2fb, 0x12161a, 0.5));

  const key = new THREE.DirectionalLight(0xf4f9ff, 2.3);
  key.position.set(1.9, 4.6, 1.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 3.2;
  key.shadow.camera.bottom = -3.2;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.bias = -0.0004;
  group.add(key, key.target);

  const fill = new THREE.DirectionalLight(0xbcd6e4, 0.55);
  fill.position.set(-3, 2.4, -2.2);
  group.add(fill);
}

/* ------------------------------ сборка ------------------------------ */

/** Строит и возвращает группу базовой коробки гаража вокруг центра координат. */
export function createGarageRoom(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garageRoom';
  addFloor(group);
  addWalls(group);
  addCeiling(group);
  addWiring(group);
  addCeilingFixtures(group);
  addWallLeds(group);
  addLighting(group);
  return group;
}
