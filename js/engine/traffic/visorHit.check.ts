import { assert, log } from '../check.ts';
import { seedRun } from '../random.ts';
/** Проверки мусора на визоре: рывки в обе стороны, пятно держится и сходит. */
import { stepVisorHit, VISOR_FADE_S, VISOR_HOLD_S, visorHit } from './visorHit.ts';

seedRun(77777);
for (let n = 0; n < 20; n++) {
  const hit = visorHit(n);
  let left = false;
  let right = false;
  for (let i = 0; i < 60; i++) {
    const { opacity, steer } = stepVisorHit(hit, 1 / 60);
    left ||= steer < -0.1;
    right ||= steer > 0.1;
    assert(opacity === 1, 'первую секунду пятно не сходит');
  }
  assert(left && right, 'руль дёргает в обе стороны');
  assert(hit.variant === n % 3, 'пятно того же вида, что мусор');

  const fading = stepVisorHit(hit, VISOR_HOLD_S - 1 + VISOR_FADE_S / 2);
  assert(fading.opacity > 0 && fading.opacity < 1 && fading.steer === 0, 'потом пятно сходит, а руль свободен');
  assert(stepVisorHit(hit, VISOR_FADE_S).opacity === 0, 'визор чист');
}

log('visorHit ok');
