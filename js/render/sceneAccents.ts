import * as THREE from 'three';

const textures = new Map<string, THREE.CanvasTexture>();

function radialTexture(key: string, inner: string, middle: string): THREE.CanvasTexture {
  const cached = textures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  const g = ctx.createRadialGradient(64, 64, 3, 64, 64, 63);
  g.addColorStop(0, inner);
  g.addColorStop(0.42, middle);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  textures.set(key, texture);
  return texture;
}

export function createContactShadow(width: number, length: number): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    map: radialTexture('blob', 'rgba(0,0,0,0.48)', 'rgba(0,0,0,0.16)'),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.name = 'fake-contact-shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(width, length, 1);
  mesh.position.y = 0.012;
  mesh.renderOrder = 1;
  mesh.userData.baseOpacity = 0.72;
  mesh.userData.baseWidth = width;
  mesh.userData.baseLength = length;
  return mesh;
}

export function updateContactShadow(mesh: THREE.Mesh, lift = 0): void {
  const h = Math.max(0, lift);
  const material = mesh.material as THREE.MeshBasicMaterial;
  material.opacity = (mesh.userData.baseOpacity as number) * Math.max(0.12, 1 - h * 0.42);
  mesh.scale.set(
    mesh.userData.baseWidth as number,
    (mesh.userData.baseLength as number) * (1 + Math.min(1.2, h * 0.18)),
    1
  );
  mesh.position.y = 0.012 - h;
}

export function createLampGlow(): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    map: radialTexture('lamp', 'rgba(255,190,92,0.52)', 'rgba(255,145,48,0.18)'),
    color: 0xffc477,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.name = 'fake-lamp-ground-glow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(8.5, 11, 1);
  mesh.position.y = 0.018;
  mesh.renderOrder = 2;
  return mesh;
}

export function setLampGlow(mesh: THREE.Mesh, x: number, y: number, z: number, strength: number): void {
  mesh.position.set(x, y, z);
  (mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.min(0.7, strength));
  mesh.visible = strength > 0.01;
}

export function createLampHalo(): THREE.Sprite {
  const material = new THREE.SpriteMaterial({
    map: radialTexture('lamp-halo', 'rgba(255,220,165,0.72)', 'rgba(255,155,70,0.24)'),
    color: 0xffc477,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.name = 'fake-lamp-distance-halo';
  sprite.scale.set(9, 9, 1);
  sprite.visible = false;
  return sprite;
}

export function setLampHalo(sprite: THREE.Sprite, x: number, y: number, z: number, strength: number): void {
  sprite.position.set(x, y, z);
  (sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, Math.min(0.42, strength));
  sprite.visible = strength > 0.005;
}


export function vehicleRoughnessTexture(): THREE.CanvasTexture {
  const texture = radialTexture('vehicle-roughness', 'rgba(150,150,150,1)', 'rgba(205,205,205,1)');
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}
