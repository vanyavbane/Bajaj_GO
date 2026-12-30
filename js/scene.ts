import * as THREE from 'three';
import { devToolsEnabled } from './dev-flag.js';
import { initEnvironment } from './render/environment.js';
import { initMaterialTier, refreshMaterialTierMaps } from './render/materialTier.js';
import { applyPbrMaps, CITY_PBR } from './render/pbrTextures.js';
import { roadDryState, wetAsphalt } from './roadSurface/materials.js';
import { G } from './state.js';
import { createCanvasTexture } from './render/canvasTexture.js';
import { fxRandom } from './engine/random.js';

export let glowTex: THREE.CanvasTexture;

export function initScene(): void {
  const $ = G.$;

  /* =========================================================================
   * 2. ИНИЦИАЛИЗАЦИЯ СЦЕНЫ, РЕНДЕРЕРА И PBR-МАТЕРИАЛОВ
   * ========================================================================= */
  const root = $('view');
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 560);

  try {
    // Весь 3D-рендер идёт в offscreen SceneBuffers.scene, на экран рисуется один полноэкранный квад —
    // MSAA дефолтного бэкбуфера не нужен и только тратит память и пропускную способность.
    G.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: devToolsEnabled(),
    });
  } catch (e) {
    $('fatal').style.display = 'block';
    throw e;
  }
  G.renderer.outputColorSpace = THREE.SRGBColorSpace;
  G.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  G.renderer.shadowMap.enabled = true;
  G.renderer.shadowMap.type = THREE.PCFShadowMap;
  root.appendChild(G.renderer.domElement);

  /** Одна плитка асфальта, метры. */
  const ASPHALT_TILE_M = 14;

  function createAsphaltMap(): THREE.CanvasTexture {
    const w = 256;
    const h = 256;
    return createCanvasTexture(
      w,
      h,
      (ctx) => {
        ctx.fillStyle = '#222733';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 4500; i++) {
          const x = fxRandom() * w;
          const y = fxRandom() * h;
          const v = 28 + Math.floor(fxRandom() * 26);
          ctx.fillStyle = `rgb(${v},${v + 2},${v + 7})`;
          ctx.fillRect(x, y, 2, 2);
        }
      },
      // Развёртка асфальта — метры мира (roadSurface/chunk.ts).
      1 / ASPHALT_TILE_M,
      1 / ASPHALT_TILE_M,
      true
    );
  }

  function createSidewalkMap(): THREE.CanvasTexture {
    const w = 128;
    const h = 128;
    return createCanvasTexture(
      w,
      h,
      (ctx) => {
        ctx.fillStyle = '#58606e';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#39404c';
        ctx.lineWidth = 3;
        for (let x = 0; x <= w; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 0; y <= h; y += 32) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      },
      1,
      40,
      true
    );
  }

  // Окружение (equirect неба и PMREM) — render/environment.ts.
  initEnvironment();

  glowTex = createCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.35, 'rgba(255,205,120,0.48)');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const asphaltMap = createAsphaltMap();
  const sidewalkMap = createSidewalkMap();

  // Настоящие PBR-карты Asphalt 02 (Poly Haven). Процедурная карта остаётся
  // безопасным fallback, пока браузер асинхронно загружает файлы.
  const asphaltTextureLoader = new THREE.TextureLoader();
  const asphaltTextureUrls: Record<string, string> = {
    'asphalt_02_diff_2k.jpg': new URL('../assets/textures/asphalt_02/asphalt_02_diff_2k.jpg', import.meta.url).href,
    'asphalt_02_nor_gl_2k.png': new URL('../assets/textures/asphalt_02/asphalt_02_nor_gl_2k.png', import.meta.url).href,
    'asphalt_02_rough_2k.jpg': new URL('../assets/textures/asphalt_02/asphalt_02_rough_2k.jpg', import.meta.url).href,
  };
  const asphaltAnisotropy = Math.min(8, G.renderer.capabilities.getMaxAnisotropy());
  const configureAsphaltTexture = (texture: THREE.Texture, colorMap = false): THREE.Texture => {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    // UV дорожного полотна заданы в метрах; одна плитка — 14 × 14 м.
    texture.repeat.set(1 / ASPHALT_TILE_M, 1 / ASPHALT_TILE_M);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = asphaltAnisotropy;
    texture.colorSpace = colorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return texture;
  };
  const loadAsphaltMap = (file: string, onLoad: (texture: THREE.Texture) => void, colorMap = false): void => {
    asphaltTextureLoader.load(
      asphaltTextureUrls[file],
      (texture) => onLoad(configureAsphaltTexture(texture, colorMap)),
      undefined,
      (error) => console.warn(`[Bajaj GO] Не удалось загрузить PBR-карту асфальта: ${file}`, error)
    );
  };

  G.M = {
    road: new THREE.MeshStandardMaterial({
      map: asphaltMap,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.35,
    }),
    sidewalk: new THREE.MeshStandardMaterial({ map: sidewalkMap, roughness: 0.92, metalness: 0.02 }),
    grass: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 }),
    forestGround: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98 }),
    dirt: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98 }),
    curbWhite: new THREE.MeshStandardMaterial({ color: 0xdadce0, roughness: 0.7, metalness: 0.03 }),
    lineWhite: new THREE.MeshStandardMaterial({
      color: 0xf2f4f7,
      emissive: 0x22252a,
      roughness: 0.55,
      metalness: 0.02,
    }),
    lineYellow: new THREE.MeshStandardMaterial({
      color: 0xffca28,
      emissive: 0x332400,
      roughness: 0.55,
      metalness: 0.02,
    }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.4 }),
    goldMetal: new THREE.MeshStandardMaterial({
      color: 0xffca28,
      roughness: 0.22,
      metalness: 0.88,
      envMapIntensity: 1.4,
    }),
    copperMetal: new THREE.MeshStandardMaterial({ color: 0xd87a4a, roughness: 0.28, metalness: 0.82 }),
    filterRed: new THREE.MeshStandardMaterial({ color: 0xd32f2f, roughness: 0.55, metalness: 0.18 }),
    iridiumBlue: new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x0088cc,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
    smokedGlass: new THREE.MeshStandardMaterial({
      color: 0x111722,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.56,
      envMapIntensity: 1.6,
    }),
    metalDark: new THREE.MeshStandardMaterial({ color: 0x1c222d, roughness: 0.45, metalness: 0.65 }),
    mattePlastic: new THREE.MeshStandardMaterial({ color: 0x151922, roughness: 0.78, metalness: 0.1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x89b4d4, roughness: 0.08, metalness: 0.85, envMapIntensity: 1.5 }),
    glassWindow: new THREE.MeshStandardMaterial({
      color: 0x9ad0f5,
      roughness: 0.08,
      metalness: 0.3,
      transparent: true,
      opacity: 0.32,
      envMapIntensity: 1.5,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.88, metalness: 0.05 }),
    rubberDark: new THREE.MeshStandardMaterial({ color: 0x080a0e, roughness: 0.96, metalness: 0.02 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.84, metalness: 0.05 }),
    headlightMat: new THREE.MeshStandardMaterial({
      color: 0xfff8e1,
      emissive: 0xfff4d6,
      emissiveIntensity: 1.55,
      roughness: 0.18,
    }),
    drlMat: new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: 0xdfe9ff,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    }),
    amberMat: new THREE.MeshStandardMaterial({
      color: 0xffb300,
      emissive: 0xffa500,
      emissiveIntensity: 1.15,
      roughness: 0.32,
    }),
    plateMat: new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.58, metalness: 0.08 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x737b88, roughness: 0.88, metalness: 0.04 }),
    bridgeSteel: new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.42, metalness: 0.72 }),
    quayPaving: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 }),
    brick: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    brickAlt: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    brick3: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    plaster: new THREE.MeshStandardMaterial({ color: 0xd8cdbb, roughness: 0.92 }),
    metalRoof: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.72 }),
    rustedMetal: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.58 }),
    tree1: new THREE.MeshLambertMaterial({ color: 0x28593a, flatShading: true }),
    tree2: new THREE.MeshLambertMaterial({ color: 0x366e45, flatShading: true }),
    trunk: new THREE.MeshLambertMaterial({ color: 0x4b382a }),
    neonCyan: new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00b8d4,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
    neonMagenta: new THREE.MeshStandardMaterial({
      color: 0xff4081,
      emissive: 0xf50057,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
    neonYellow: new THREE.MeshStandardMaterial({
      color: 0xffee58,
      emissive: 0xffab00,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    }),
  };

  // PBR-карты городской инфраструктуры: базовые цвета, OpenGL normal и roughness.
  const refreshLiteMaps = () => refreshMaterialTierMaps();
  const cityAniso = Math.min(4, G.renderer.capabilities.getMaxAnisotropy());
  applyPbrMaps(G.M.sidewalk as THREE.MeshStandardMaterial, CITY_PBR.paving, {
    repeat: [1, 40],
    normalScale: 0.55,
    anisotropy: cityAniso,
    onUpdate: refreshLiteMaps,
    onDiffuseLoad: () => sidewalkMap.dispose(),
  });
  applyPbrMaps(G.M.quayPaving as THREE.MeshStandardMaterial, CITY_PBR.paving, {
    repeat: 4,
    normalScale: 0.55,
    anisotropy: cityAniso,
  });
  applyPbrMaps(G.M.curbWhite as THREE.MeshStandardMaterial, CITY_PBR.curb, {
    repeat: [1, 40],
    normalScale: 0.45,
    anisotropy: cityAniso,
    onUpdate: refreshLiteMaps,
  });
  applyPbrMaps(G.M.concrete as THREE.MeshStandardMaterial, CITY_PBR.concrete, {
    repeat: 1.8,
    normalScale: 0.5,
    anisotropy: cityAniso,
    onUpdate: refreshLiteMaps,
  });
  applyPbrMaps(G.M.bridgeSteel as THREE.MeshStandardMaterial, CITY_PBR.bridgeMetal, {
    repeat: 4,
    normalScale: 0.55,
    anisotropy: cityAniso,
    onUpdate: refreshLiteMaps,
  });
  applyPbrMaps(G.M.brick as THREE.MeshStandardMaterial, CITY_PBR.brick, {
    repeat: 4,
    normalScale: 0.5,
    anisotropy: cityAniso,
    fallbackColor: 0x985b49,
  });
  applyPbrMaps(G.M.brickAlt as THREE.MeshStandardMaterial, CITY_PBR.brickAlt, {
    repeat: 4,
    normalScale: 0.5,
    anisotropy: cityAniso,
    fallbackColor: 0x776052,
  });
  applyPbrMaps(G.M.brick3 as THREE.MeshStandardMaterial, CITY_PBR.brick3, {
    repeat: 4,
    normalScale: 0.5,
    anisotropy: cityAniso,
    fallbackColor: 0xb5a184,
  });
  applyPbrMaps(G.M.dirt as THREE.MeshStandardMaterial, CITY_PBR.dirt, {
    repeat: 3,
    normalScale: 0.5,
    anisotropy: cityAniso,
    fallbackColor: 0x806044,
  });
  applyPbrMaps(G.M.grass as THREE.MeshStandardMaterial, CITY_PBR.grass, {
    repeat: 4,
    normalScale: 0.55,
    anisotropy: cityAniso,
    fallbackColor: 0x456b36,
  });
  applyPbrMaps(G.M.forestGround as THREE.MeshStandardMaterial, CITY_PBR.forestGround, {
    repeat: 4,
    normalScale: 0.55,
    anisotropy: cityAniso,
    fallbackColor: 0x354b2b,
  });
  applyPbrMaps(G.M.plaster as THREE.MeshStandardMaterial, CITY_PBR.concrete, {
    repeat: 2.5,
    normalScale: 0.28,
    anisotropy: cityAniso,
    fallbackColor: 0xc3b59f,
  });
  applyPbrMaps(G.M.metalRoof as THREE.MeshStandardMaterial, CITY_PBR.roofMetal, {
    repeat: 3,
    normalScale: 0.45,
    anisotropy: cityAniso,
    fallbackColor: 0x4c535b,
  });
  applyPbrMaps(G.M.rustedMetal as THREE.MeshStandardMaterial, CITY_PBR.rustedMetal, {
    repeat: 3,
    normalScale: 0.6,
    anisotropy: cityAniso,
  });

  // Подменяем процедурную заглушку на PBR-карты по мере их загрузки —
  // синхронно для всех полотен асфальта (шоссе + съезды из wetAsphalt).
  // Normal OpenGL (nor_gl) используется без инверсии зелёного канала.
  const roadMaterial = G.M.road;
  const roadTargets = (): THREE.MeshStandardMaterial[] => (wetAsphalt.length > 0 ? wetAsphalt : [roadMaterial]);
  loadAsphaltMap(
    'asphalt_02_diff_2k.jpg',
    (texture) => {
      for (const mat of roadTargets()) {
        mat.map = texture;
        mat.needsUpdate = true;
      }
      asphaltMap.dispose();
    },
    true
  );
  loadAsphaltMap('asphalt_02_nor_gl_2k.png', (texture) => {
    for (const mat of roadTargets()) {
      mat.normalMap = texture;
      mat.normalScale.set(0.65, 0.65);
      mat.needsUpdate = true;
    }
  });
  loadAsphaltMap('asphalt_02_rough_2k.jpg', (texture) => {
    roadDryState.roughness = 1;
    roadDryState.version += 1;
    for (const mat of roadTargets()) {
      mat.roughnessMap = texture;
      mat.roughness = 1;
      mat.needsUpdate = true;
    }
  });

  // Пары PBR/Lambert для дорожного окружения (render/materialTier.ts).
  initMaterialTier();
}
