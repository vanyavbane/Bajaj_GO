import * as THREE from 'three';

/** Общая настройка тайлинга дорожных накладок: один тайл занимает 4.5 м мира. */
function finishRoadsideTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 4.5, 1 / 4.5);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Прозрачный материал: пыль, песок и редкие мелкие камешки у кромки асфальта. */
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
    const angle = random() * Math.PI;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -rx || x + ox > size + rx || y + oy < -ry || y + oy > size + ry) continue;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, angle, 0, Math.PI * 2);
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

  return new THREE.MeshBasicMaterial({
    map: finishRoadsideTexture(canvas),
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    toneMapped: false,
  });
}

/** Прозрачный материал: мелкие бумажки, листва и фрагменты упаковки для городских дорог. */
export function createRoadLitterMaterial(): THREE.MeshBasicMaterial {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Road litter texture: 2D canvas context unavailable');

  let seed = 0x71c4a93;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const wrapped = (draw: (x: number, y: number) => void, x: number, y: number): void => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -12 || x + ox > size + 12 || y + oy < -12 || y + oy > size + 12) continue;
        draw(x + ox, y + oy);
      }
    }
  };

  // Бумага и картон: мелкие неровные фрагменты, без крупных читаемых пятен.
  for (let i = 0; i < 112; i++) {
    const x = random() * size;
    const y = random() * size;
    const w = 1.8 + random() * 3.8;
    const h = 1.2 + random() * 2.8;
    const angle = random() * Math.PI;
    const tone = Math.round(125 + random() * 82);
    const alpha = 0.2 + random() * 0.25;
    wrapped(
      (px, py) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.fillStyle = `rgba(${tone},${tone - 3},${tone - 12},${alpha})`;
        ctx.beginPath();
        ctx.moveTo(-w, -h * 0.55);
        ctx.lineTo(w * 0.72, -h);
        ctx.lineTo(w, h * 0.45);
        ctx.lineTo(-w * 0.55, h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      },
      x,
      y
    );
  }

  // Сухие листья и небольшие растительные фрагменты.
  for (let i = 0; i < 76; i++) {
    const x = random() * size;
    const y = random() * size;
    const rx = 1.1 + random() * 2.5;
    const ry = 0.7 + random() * 1.4;
    const angle = random() * Math.PI;
    const palette = random();
    const color = palette < 0.55 ? '126,112,69' : palette < 0.82 ? '91,111,65' : '151,91,54';
    const alpha = 0.25 + random() * 0.28;
    wrapped(
      (px, py) => {
        ctx.fillStyle = `rgba(${color},${alpha})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, angle, 0, Math.PI * 2);
        ctx.fill();
      },
      x,
      y
    );
  }

  // Редкие цветные обрывки упаковки — очень маленькие и приглушённые.
  const wrapperColors = ['105,132,139', '154,117,77', '119,126,91', '143,91,86'];
  for (let i = 0; i < 22; i++) {
    const x = random() * size;
    const y = random() * size;
    const w = 2 + random() * 3.2;
    const h = 1 + random() * 1.8;
    const angle = random() * Math.PI;
    const color = wrapperColors[Math.floor(random() * wrapperColors.length)]!;
    const alpha = 0.28 + random() * 0.18;
    wrapped(
      (px, py) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.fillStyle = `rgba(${color},${alpha})`;
        ctx.fillRect(-w, -h, w * 2, h * 2);
        ctx.restore();
      },
      x,
      y
    );
  }

  return new THREE.MeshBasicMaterial({
    map: finishRoadsideTexture(canvas),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    toneMapped: false,
  });
}
