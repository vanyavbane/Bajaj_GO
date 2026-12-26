/** Проверки свободной камеры-дрона в 3D-кубе: базис, мышь, тангаж, стенки и потолок тоннеля. */
import { assert, log } from '../check.ts';
import { TUNNEL_CEILING_Y } from '../ride/rules.ts';
import {
  createFpvCubeState,
  FPV_CUBE,
  type FpvCameraPose,
  type FpvCubeInput,
  type FpvFocusAnchor,
  fpvRightVector,
  stepFpvCube,
} from './fpvCube.ts';

const zeroInput = (): FpvCubeInput => ({
  moveX: 0,
  moveZ: 0,
  lift: 0,
  turnX: 0,
  lookY: 0,
  mouseDX: 0,
  mouseDY: 0,
});

const baseFocus = (): FpvFocusAnchor => ({
  x: 100,
  y: 2,
  z: -200,
  fx: 0,
  fz: -1,
  groundY: 2,
  roof: 0,
});

const pose: FpvCameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0, roll: 0 };

// 1. Правосторонний базис: смотрим вдоль -Z (yaw = π) → «вправо» это +X.
const rightNegZ = fpvRightVector(Math.PI);
assert(Math.abs(rightNegZ.rx - 1) < 1e-9 && Math.abs(rightNegZ.rz) < 1e-9, 'при взгляде по -Z вправо = +X');

const rightPosZ = fpvRightVector(0);
assert(Math.abs(rightPosZ.rx + 1) < 1e-9 && Math.abs(rightPosZ.rz) < 1e-9, 'при взгляде по +Z вправо = -X');

// 2. Стрейф вправо (moveX = +1) при взгляде по -Z двигает дрон в +X.
{
  const st = createFpvCubeState();
  const f = baseFocus();
  stepFpvCube(st, f, zeroInput(), 0.016, pose);
  const x0 = pose.x;
  stepFpvCube(st, f, { ...zeroInput(), moveX: 1 }, 0.2, pose);
  assert(pose.x > x0 + 0.5, 'стрейф вправо (D) двигает дрон вправо (+X), а не влево');
}

// 3. Поворот вправо (turnX = +1 и mouseDX > 0) поворачивает взгляд вправо (+X при старте вдоль -Z).
{
  const st = createFpvCubeState();
  const f = baseFocus();
  stepFpvCube(st, f, zeroInput(), 0.016, pose);
  stepFpvCube(st, f, { ...zeroInput(), turnX: 1 }, 0.2, pose);
  assert(pose.lookX > pose.x, 'поворот вправо (E / стик вправо) уводит взгляд вправо');
}

// 4. Чувствительность мыши не зависит от dt.
{
  const stA = createFpvCubeState();
  const stB = createFpvCubeState();
  const f = baseFocus();
  stepFpvCube(stA, f, zeroInput(), 0.016, pose);
  stepFpvCube(stB, f, zeroInput(), 0.016, pose);
  stepFpvCube(stA, f, { ...zeroInput(), mouseDX: 100, mouseDY: 50 }, 1 / 60, pose);
  stepFpvCube(stB, f, { ...zeroInput(), mouseDX: 100, mouseDY: 50 }, 1 / 120, pose);
  assert(Math.abs(stA.yaw - stB.yaw) < 1e-9, 'поворот мышью не зависит от FPS/dt');
  assert(Math.abs(stA.pitch - stB.pitch) < 1e-9, 'наклон мышью не зависит от FPS/dt');
}

// 5. Куб двигается вместе с райдером и жёстко ограничивает вылет по X/Z.
{
  const st = createFpvCubeState();
  const f = baseFocus();
  stepFpvCube(st, f, zeroInput(), 0.016, pose);
  for (let i = 0; i < 60; i++) {
    stepFpvCube(st, f, { ...zeroInput(), moveX: 1, moveZ: 1 }, 0.2, pose);
  }
  assert(Math.abs(st.ox) <= FPV_CUBE.halfX + 1e-9, 'дрон не вылетает за стенку куба по X');
  assert(Math.abs(st.oz) <= FPV_CUBE.halfZ + 1e-9, 'дрон не вылетает за стенку куба по Z');

  // Фокус (райдер) уехал на +500 м по X — куб и дрон перенеслись вместе с ним.
  const movedFocus: FpvFocusAnchor = { ...f, x: f.x + 500 };
  stepFpvCube(st, movedFocus, zeroInput(), 0.016, pose);
  assert(Math.abs(pose.x - movedFocus.x) <= FPV_CUBE.halfX + 1e-9, 'куб движется вместе с фокусом райдера');
}

// 6. Пол и потолок тоннеля ограничивают высоту камеры.
{
  const st = createFpvCubeState();
  const tunnelFocus: FpvFocusAnchor = { ...baseFocus(), roof: 1 };
  stepFpvCube(st, tunnelFocus, zeroInput(), 0.016, pose);
  for (let i = 0; i < 40; i++) {
    stepFpvCube(st, tunnelFocus, { ...zeroInput(), lift: 1 }, 0.2, pose);
  }
  const maxTunnelY = tunnelFocus.groundY + TUNNEL_CEILING_Y - FPV_CUBE.tunnelRoofGap;
  assert(pose.y <= maxTunnelY + 1e-6, 'в тоннеле дрон не пробивает потолок');

  for (let i = 0; i < 40; i++) {
    stepFpvCube(st, tunnelFocus, { ...zeroInput(), lift: -1 }, 0.2, pose);
  }
  assert(pose.y >= tunnelFocus.groundY + FPV_CUBE.minClearance - 1e-6, 'дрон не проваливается под асфальт');
}

log('Проверка пройдена: свободная камера-дрон в кубе');
