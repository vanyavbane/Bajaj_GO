import * as THREE from 'three';
import { devToolsEnabled } from './dev-flag.js';
import { G } from './state.js';

export function initScene() {
  const $ = G.$;

  /* =========================================================================
   * 2. ИНИЦИАЛИЗАЦИЯ СЦЕНЫ, РЕНДЕРЕРА И PBR-МАТЕРИАЛОВ
   * ========================================================================= */
  const root = $('view');
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 560);

  try {
    const dpr = window.devicePixelRatio || 1;
    G.renderer = new THREE.WebGLRenderer({
      antialias: dpr < 1.5,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: devToolsEnabled()
    });
  } catch (e) {
    $('fatal').style.display = 'block';
    throw e;
  }
  G.renderer.outputColorSpace = THREE.SRGBColorSpace;
  G.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  G.renderer.shadowMap.enabled = true;
  G.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  root.appendChild(G.renderer.domElement);

  function createCanvasTexture(w, h, drawFn, repeatX = 1, repeatY = 1, isSRGB = true) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, G.renderer.capabilities.getMaxAnisotropy());
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    if (repeatX > 1 || repeatY > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  }
  G.createCanvasTexture = createCanvasTexture;

  function createAsphaltMap() {
    const w = 256, h = 256;
    return createCanvasTexture(w, h, (ctx) => {
      ctx.fillStyle = '#222733';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4500; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        const v = 28 + Math.floor(Math.random() * 26);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 7})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.fillStyle = 'rgba(14,18,26,0.34)';
      ctx.fillRect(w * 0.12, 0, w * 0.18, h);
      ctx.fillRect(w * 0.68, 0, w * 0.18, h);
    }, 1, 26, true);
  }

  function createSidewalkMap() {
    const w = 128, h = 128;
    return createCanvasTexture(w, h, (ctx) => {
      ctx.fillStyle = '#58606e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#39404c';
      ctx.lineWidth = 3;
      for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    }, 1, 40, true);
  }

  const envCanvas = document.createElement('canvas');
  envCanvas.width = 256;
  envCanvas.height = 128;
  const envCtx = envCanvas.getContext('2d');
  const envMapTex = new THREE.CanvasTexture(envCanvas);
  envMapTex.mapping = THREE.EquirectangularReflectionMapping;
  envMapTex.colorSpace = THREE.SRGBColorSpace;
  G.scene.environment = envMapTex;

  const envHold = {
    top: new THREE.Color(),
    mid: new THREE.Color(),
    bot: new THREE.Color(),
    ground: new THREE.Color(),
    key: ''
  };

  function paintEnvironment(top, mid, bot) {
    if (!envCtx || !top || !mid || !bot) return;
    const key = `${top.r.toFixed(3)}:${top.g.toFixed(3)}:${top.b.toFixed(3)}|${mid.r.toFixed(3)}:${mid.g.toFixed(3)}:${mid.b.toFixed(3)}|${bot.r.toFixed(3)}:${bot.g.toFixed(3)}:${bot.b.toFixed(3)}`;
    if (key === envHold.key) return;
    envHold.key = key;
    envHold.top.copy(top);
    envHold.mid.copy(mid);
    envHold.bot.copy(bot);
    envHold.ground.copy(bot).multiplyScalar(0.28);
    const g = envCtx.createLinearGradient(0, 0, 0, envCanvas.height);
    g.addColorStop(0, envHold.top.getStyle());
    g.addColorStop(0.4, envHold.mid.getStyle());
    g.addColorStop(0.5, envHold.bot.getStyle());
    g.addColorStop(0.56, envHold.ground.getStyle());
    g.addColorStop(1, '#0b0e14');
    envCtx.fillStyle = g;
    envCtx.fillRect(0, 0, envCanvas.width, envCanvas.height);
    envMapTex.needsUpdate = true;
    if (pmrem && envMode === 'pmrem') {
      pmrem.dispose();
      pmrem = null;
      setEnvironmentMode('pmrem');
    }
  }
  G.paintEnvironment = paintEnvironment;

  // Отражения: один процедурный equirect на все качества; PMREM строится один
  // раз и пересобирается только когда сменился градиент неба (биом/время).
  let pmrem = null;
  let envMode = 'static';

  function setEnvironmentMode(mode) {
    const next = mode === 'pmrem' ? 'pmrem' : 'static';
    if (next === 'pmrem' && !pmrem) {
      try {
        const generator = new THREE.PMREMGenerator(G.renderer);
        pmrem = generator.fromEquirectangular(envMapTex);
        generator.dispose();
      } catch {
        pmrem = null;
      }
    }
    envMode = next;
    G.scene.environment = next === 'pmrem' && pmrem ? pmrem.texture : envMapTex;
  }
  G.setEnvironmentMode = setEnvironmentMode;

  paintEnvironment(new THREE.Color(0x121a30), new THREE.Color(0x1e2a44), new THREE.Color(0x2c3a58));

  G.glowTex = createCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.35, 'rgba(255,205,120,0.48)');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const asphaltMap = createAsphaltMap();
  const sidewalkMap = createSidewalkMap();

  G.M = {
    road: new THREE.MeshStandardMaterial({
      map: asphaltMap,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.35
    }),
    sidewalk: new THREE.MeshStandardMaterial({ map: sidewalkMap, roughness: 0.92, metalness: 0.02 }),
    grass: new THREE.MeshLambertMaterial({ color: 0x264b2c, flatShading: true }),
    curbWhite: new THREE.MeshStandardMaterial({ color: 0xdadce0, roughness: 0.7, metalness: 0.03 }),
    lineWhite: new THREE.MeshStandardMaterial({ color: 0xf2f4f7, emissive: 0x22252a, roughness: 0.55, metalness: 0.02 }),
    lineYellow: new THREE.MeshStandardMaterial({ color: 0xffca28, emissive: 0x332400, roughness: 0.55, metalness: 0.02 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.4 }),
    goldMetal: new THREE.MeshStandardMaterial({ color: 0xffca28, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.4 }),
    copperMetal: new THREE.MeshStandardMaterial({ color: 0xd87a4a, roughness: 0.28, metalness: 0.82 }),
    filterRed: new THREE.MeshStandardMaterial({ color: 0xd32f2f, roughness: 0.55, metalness: 0.18 }),
    iridiumBlue: new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x0088cc, emissiveIntensity: 0.9, roughness: 0.25 }),
    smokedGlass: new THREE.MeshStandardMaterial({
      color: 0x111722,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.56,
      envMapIntensity: 1.6
    }),
    metalDark: new THREE.MeshStandardMaterial({ color: 0x1c222d, roughness: 0.45, metalness: 0.65 }),
    mattePlastic: new THREE.MeshStandardMaterial({ color: 0x151922, roughness: 0.78, metalness: 0.1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x89b4d4, roughness: 0.08, metalness: 0.85, envMapIntensity: 1.5 }),
    glassWindow: new THREE.MeshStandardMaterial({ color: 0x9ad0f5, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.32, envMapIntensity: 1.5 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.88, metalness: 0.05 }),
    rubberDark: new THREE.MeshStandardMaterial({ color: 0x080a0e, roughness: 0.96, metalness: 0.02 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.84, metalness: 0.05 }),
    headlightMat: new THREE.MeshStandardMaterial({ color: 0xfff8e1, emissive: 0xfff4d6, emissiveIntensity: 1.55, roughness: 0.18 }),
    drlMat: new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xdfe9ff, emissiveIntensity: 1.6, roughness: 0.2 }),
    amberMat: new THREE.MeshStandardMaterial({ color: 0xffb300, emissive: 0xffa500, emissiveIntensity: 1.15, roughness: 0.32 }),
    plateMat: new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.58, metalness: 0.08 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x737b88, roughness: 0.88, metalness: 0.04 }),
    bridgeSteel: new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.42, metalness: 0.55 }),
    tree1: new THREE.MeshLambertMaterial({ color: 0x28593a, flatShading: true }),
    tree2: new THREE.MeshLambertMaterial({ color: 0x366e45, flatShading: true }),
    trunk: new THREE.MeshLambertMaterial({ color: 0x4b382a }),
    neonCyan: new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00b8d4, emissiveIntensity: 2.2, roughness: 0.2 }),
    neonMagenta: new THREE.MeshStandardMaterial({ color: 0xff4081, emissive: 0xf50057, emissiveIntensity: 2.2, roughness: 0.2 }),
    neonYellow: new THREE.MeshStandardMaterial({ color: 0xffee58, emissive: 0xffab00, emissiveIntensity: 1.8, roughness: 0.25 })
  };

  // Номера: один материал на транспорт, текст детерминирован по id.
  const plateTexts = ['А123ВС 77', 'В456ЕК 50', 'Е789МН 99', 'К321ОР 47', 'М654СТ 78', 'Н987УХ 23', 'О147АВ 116', 'Р258ВЕ 61', 'С369КМ 36', 'Т741НР 52'];
  const plateMatCache = new Map();
  G.getPlateMat = (key = '') => {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    const text = plateTexts[hash % plateTexts.length];
    let mat = plateMatCache.get(text);
    if (!mat) {
      const tex = G.createCanvasTexture(256, 64, (ctx, w, h) => {
        ctx.fillStyle = '#f5f5f5';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#181818';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#111111';
        ctx.font = 'bold 38px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h / 2 + 2);
      });
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58, metalness: 0.08 });
      plateMatCache.set(text, mat);
    }
    return mat;
  };
}
