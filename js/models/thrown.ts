/* =========================================================================
 * ТО, ЧТО КИДАЮТ ВОДИТЕЛИ: МУСОР И ГИРЯ
 * -------------------------------------------------------------------------
 * Деталь — строка таблицы: размер, цвет, место, поворот. Каждая модель после
 * склейки — один меш (у гири отдельно пояс с цифрами). Лёгкое свечение, чтобы
 * предмет читался ночью на тёмном асфальте.
 * ========================================================================= */
import { canvasFont } from '@bajajgo/design';
import * as THREE from 'three';
import type { ThrownKind } from '../engine/traffic/thrown.js';
import { mergeStatic } from '../mergeStatic.js';
import { createCanvasTexture } from '../render/canvasTexture.js';

type Triple = readonly [number, number, number];
/** Размер, материал, место, поворот. */
type Part = readonly [size: Triple, mat: THREE.Material, at: Triple, turn?: Triple];

function paint(color: number, emissive: number, emissiveIntensity: number, roughness: number, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness, metalness });
}

function assemble(parts: readonly Part[], scale: number): THREE.Group {
  const group = new THREE.Group();
  for (const [size, mat, at, turn] of parts) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...at);
    if (turn) mesh.rotation.set(...turn);
    group.add(mesh);
  }
  mergeStatic(group, { palette: 'all', disposeSources: true });
  group.scale.setScalar(scale);
  return group;
}

/** Скомканный пакет с голубой полосой. */
function paperBag(): THREE.Group {
  const paper = paint(0xf7f8fb, 0x454f5e, 0.55, 0.85);
  const crease = paint(0xe3eaf2, 0x333d4a, 0.5, 0.88);
  const stripe = paint(0x2ec4f6, 0x104c68, 0.55, 0.55, 0.05);
  const turn: Triple = [0.14, 0.22, -0.1];
  return assemble(
    [
      [[0.21, 0.16, 0.19], paper, [0, -0.01, 0], turn],
      [[0.22, 0.045, 0.198], stripe, [0, -0.01, 0], turn],
      [[0.16, 0.13, 0.15], crease, [0.03, 0.065, -0.015], [-0.28, 0.42, 0.32]],
      [[0.14, 0.11, 0.16], paper, [-0.05, 0.02, 0.04], [0.36, -0.3, 0.24]],
    ],
    1.6
  );
}

function bottle(): THREE.Group {
  const plastic = paint(0x2fd4ff, 0x105b78, 0.62, 0.22, 0.1);
  const label = paint(0xffffff, 0x4a5463, 0.55, 0.6);
  const cap = paint(0xff3b30, 0x6b1612, 0.55, 0.4, 0.05);
  return assemble(
    [
      [[0.115, 0.27, 0.115], plastic, [0, 0, 0]],
      [[0.088, 0.055, 0.088], plastic, [0, 0.145, 0]],
      [[0.124, 0.095, 0.124], label, [0, -0.01, 0]],
      [[0.062, 0.048, 0.062], cap, [0, 0.19, 0]],
    ],
    1.6
  );
}

function can(): THREE.Group {
  const body = paint(0xf2382c, 0x621510, 0.58, 0.3, 0.45);
  const rim = paint(0xe8eff7, 0x444f5c, 0.52, 0.24, 0.72);
  const stripe = paint(0xffd740, 0x6b5510, 0.62, 0.35, 0.2);
  return assemble(
    [
      [[0.118, 0.22, 0.118], body, [0, 0, 0]],
      [[0.122, 0.032, 0.122], rim, [0, 0.105, 0]],
      [[0.122, 0.032, 0.122], rim, [0, -0.105, 0]],
      [[0.125, 0.072, 0.125], stripe, [0, 0.01, 0]],
    ],
    1.6
  );
}

/** Белый пояс гири с цифрами «15». */
function bandMaterial(): THREE.Material {
  const map = createCanvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f5f8fc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b2029';
    ctx.fillRect(0, 0, w, 6);
    ctx.fillRect(0, h - 6, w, 6);
    ctx.font = canvasFont(900, 44);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('15', w / 2, h / 2 + 2);
  });
  const mat = paint(0xffffff, 0x7b8899, 0.65, 0.62, 0.08);
  mat.map = map;
  mat.emissiveMap = map;
  return mat;
}

function kettlebell(): THREE.Group {
  const iron = paint(0x2a303a, 0x181e28, 0.55, 0.42, 0.68);
  const handle = paint(0x3b4352, 0x222936, 0.6, 0.38, 0.72);
  return assemble(
    [
      [[0.3, 0.26, 0.3], iron, [0, -0.03, 0]],
      [[0.24, 0.32, 0.24], iron, [0, -0.02, 0]],
      [[0.34, 0.19, 0.22], iron, [0, -0.03, 0]],
      [[0.22, 0.19, 0.34], iron, [0, -0.03, 0]],
      [[0.352, 0.115, 0.352], bandMaterial(), [0, -0.03, 0]],
      // Дужка: две стойки, два угла, перекладина.
      [[0.072, 0.175, 0.072], handle, [-0.118, 0.175, 0], [0, 0, -0.14]],
      [[0.072, 0.175, 0.072], handle, [0.118, 0.175, 0], [0, 0, 0.14]],
      [[0.078, 0.074, 0.072], handle, [-0.088, 0.258, 0], [0, 0, 0.52]],
      [[0.078, 0.074, 0.072], handle, [0.088, 0.258, 0], [0, 0, -0.52]],
      [[0.195, 0.074, 0.074], handle, [0, 0.285, 0]],
    ],
    1.45
  );
}

/** Модели каждого вида. Номер мусора — он же вид пятна на визоре. */
export const THROWN_MODELS: Readonly<Record<ThrownKind, readonly (() => THREE.Group)[]>> = {
  trash: [paperBag, bottle, can],
  kettlebell: [kettlebell],
};
