/* =========================================================================
 * ПОЛОТНО: КЛИН РАЗВЯЗКИ, УКАЗАТЕЛЬ И ЗЕБРА ЧЕРЕЗ СЪЕЗД
 * -------------------------------------------------------------------------
 * Пока полоса торможения прилегает к ходу, между ними штрих. Когда открылся
 * зазор, клин обведён двумя сплошными и заштрихован косыми полосами.
 * На носу — указатель «↑ прямо / ↗ съезд». Дальше, где клин стал травой,
 * стоят низкие кусты. В городе сразу за носом клина поперёк съезда
 * лежит пешеходный переход.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';
import { updateLateralStrip } from './route.js';
import { RIBBON_LEN, dummy, makeRibbon, placeAlongLane, placeEdgeToEdge, sampleS } from './rows.js';

const MAX_CHEVRONS = 48;
const CROSS_BARS = 6;

function goreLat(r, side) {
  const gore = G.roads.marks(sampleS[r]).gore;
  if (!gore) return null;
  return side < 0 ? gore.from + 0.1 : gore.to - 0.1;
}

export function initGore() {
  const goreEdgeA = makeRibbon(0.18, G.M.lineWhite);
  const goreEdgeB = makeRibbon(0.18, G.M.lineWhite);
  const chevronMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.035, 1), G.M.lineWhite, MAX_CHEVRONS);
  chevronMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chevronMesh.frustumCulled = false;
  G.scene.add(chevronMesh);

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

  /* Указатель на носу клина: стрелка прямо и биом прямого хода, стрелка направо и биом съезда. */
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
  const shrubs = new THREE.Group();
  // Локальная −Z уходит от байка, за нос клина, туда, где асфальт уже кончился.
  [[-1.3, -3.4, 0.7], [0.5, -4.8, 0.95], [1.7, -3.9, 0.6], [-0.3, -6.4, 1.15], [1.2, -7.1, 0.75]].forEach((spot, i) => {
    const bush = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, spot[2], 0.75),
      i % 2 ? G.M.tree2 : G.M.tree1
    );
    bush.position.set(spot[0], spot[2] / 2, spot[1]);
    shrubs.add(bush);
  });
  goreSign.add(shrubs);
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

  return function updateGore(playerS) {
    updateLateralStrip(goreEdgeA, (r) => goreLat(r, -1), 0.18, 0.03);
    updateLateralStrip(goreEdgeB, (r) => goreLat(r, 1), 0.18, 0.03);
    updateChevrons(playerS);
    updateGoreSign();
    updateCrosswalk();
  };
}
