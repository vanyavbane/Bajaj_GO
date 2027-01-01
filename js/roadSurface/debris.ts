import * as THREE from 'three';

/** Один бесшовный тайл мелкой дорожной пыли, песка и редких камешков. */
export function createRoadDebrisMaterial(): THREE.MeshBasicMaterial {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Road debris texture: 2D canvas context unavailable');

  // Локальный PRNG не расходует игровой RNG и даёт одинаковый рисунок.
  let seed = 0x51f15e;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const fleck = (x: number, y: number, rx: number, ry: number, color: string): void => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -rx || x + ox > size + rx || y + oy < -ry || y + oy > size + ry) continue;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Частая пылевая фракция и немного более крупных песчинок.
  for (let i = 0; i < 520; i++) {
    const x = random() * size;
    const y = random() * size;
    const r = 0.45 + random() * 1.25;
    const alpha = 0.12 + random() * 0.22;
    const tone = Math.round(92 + random() * 72);
    fleck(x, y, r, r * (0.55 + random() * 0.8), `rgba(${tone},${tone - 5},${tone - 12},${alpha})`);
  }
  for (let i = 0; i < 46; i++) {
    const x = random() * size;
    const y = random() * size;
    const r = 1.1 + random() * 2.2;
    const tone = Math.round(105 + random() * 65);
    fleck(x, y, r, r * (0.45 + random() * 0.55), `rgba(${tone},${tone - 7},${tone - 17},${0.22 + random() * 0.24})`);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 4.5, 1 / 4.5);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    toneMapped: false,
  });
}
