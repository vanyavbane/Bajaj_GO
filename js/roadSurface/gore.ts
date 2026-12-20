/* =========================================================================
 * ПОЛОТНО: КЛИН РАЗВЯЗКИ И УКАЗАТЕЛЬ НА ОСТРОВКЕ
 * -------------------------------------------------------------------------
 * Края и штриховку клина рисует кусок дороги (chunk.ts) по разметке.
 * На островке за носом клина стоит компактный дорожный щит «↑ прямо / ↗ съезд»,
 * не свешивающийся над полосами, и сигнальная тумба на самом острие.
 * ========================================================================= */
import { canvasFont } from '@bajajgo/design';
import * as THREE from 'three';
import type { BiomeDef } from '../engine/world/biomes.js';
import { G } from '../state.js';
import { placeOnNetwork } from '../road.js';
import { BIOMES } from '../engine/world/biomes.js';

export function initGore(): () => void {
  /* Указатель на островке клина: компактный щит, чёткий текст без засвета, сигнальная тумба на носу. */
  const signTexCanvas = document.createElement('canvas');
  signTexCanvas.width = 512;
  signTexCanvas.height = 256;
  const signTex = new THREE.CanvasTexture(signTexCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;

  const goreSign = new THREE.Group();
  {
    const boardMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.45,
      metalness: 0.05,
      emissiveMap: signTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
    });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.55), boardMat);
    // Локальная +Z смотрит назад по ходу дороги — на подъезжающий байк.
    board.position.set(0, 2.75, -5.0);
    goreSign.add(board);

    const back = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.65, 0.08), G.M.concrete);
    back.position.set(0, 2.75, -5.06);
    goreSign.add(back);

    for (const x of [-1.0, 1.0]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.0, 0.11), G.M.chrome);
      post.position.set(x, 1.0, -5.08);
      goreSign.add(post);
    }

    // Сигнальная тумба (буфер безопасности) на самом острие островка.
    const bollard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.95, 10),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.5 }),
    );
    bollard.position.set(0, 0.48, -0.5);
    goreSign.add(bollard);
  }
  goreSign.visible = false;

  const shrubs = new THREE.Group();
  // Кусты стоят глубоко на травяном островке за щитом, не залезая на асфальт.
  const shrubSpots: [number, number, number][] = [[-0.8, -7.8, 0.65], [0.6, -9.2, 0.85], [0.0, -11.4, 0.95]];
  shrubSpots.forEach((spot, i) => {
    const bush = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, spot[2], 0.7),
      i % 2 ? G.M.tree2 : G.M.tree1,
    );
    bush.position.set(spot[0], spot[2] / 2, spot[1]);
    shrubs.add(bush);
  });
  goreSign.add(shrubs);
  G.scene.add(goreSign);
  let signKey = '';

  function drawSign(straight: number, exit: number, side: number): void {
    const ctx = signTexCanvas.getContext('2d');
    if (!ctx) return;
    const w = signTexCanvas.width;
    const h = signTexCanvas.height;
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    const half = (x0: number, arrow: string, biome: BiomeDef): void => {
      ctx.fillStyle = '#f8fafc';
      ctx.font = canvasFont(700, 82);
      ctx.textAlign = 'center';
      ctx.fillText(arrow, x0 + w / 4, 102);
      ctx.font = canvasFont(700, 44);
      ctx.fillText(biome.short.toUpperCase(), x0 + w / 4, 194);
    };
    if (side === -1) {
      half(0, '↖', BIOMES[exit]);
      half(w / 2, '↑', BIOMES[straight]);
    } else {
      half(0, '↑', BIOMES[straight]);
      half(w / 2, '↗', BIOMES[exit]);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(w / 2 - 2, 26, 4, h - 52);
    signTex.needsUpdate = true;
  }

  function updateGoreSign(): void {
    const ix = G.roads.interchange();
    if (!ix || ix.goreIn > 600 || ix.goreIn < -60) {
      goreSign.visible = false;
      return;
    }
    const side = ix.zone.branch.side;
    const key = `${ix.host.id}|${ix.straight}|${ix.exit}|${side}`;
    if (key !== signKey) {
      signKey = key;
      drawSign(ix.straight, ix.exit, side);
      const nose = ix.zone.nose();
      placeOnNetwork(goreSign, ix.host, nose.s, nose.lat, 0, 0);
    }
    goreSign.visible = true;
  }

  return function updateGore(): void {
    updateGoreSign();
  };
}
