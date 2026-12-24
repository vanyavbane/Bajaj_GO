/* =========================================================================
 * ЧТО БАЙК ОТВЕЧАЕТ РУКЕ
 * -------------------------------------------------------------------------
 * Чистый перевод физики в знаки у джойстика: куда игрок просит, куда байк
 * едет, сколько осталось до срыва и когда щёлкнуть вибрацией.
 * Рисует и вибрирует loop/stickFeel.ts.
 * ========================================================================= */
import { clamp } from '../math.ts';
import type { Landing } from './flight.ts';
import { STEER_TUNING } from './steer.ts';

/** ok — баланс трюка или наклон для ровной посадки; edge — вот-вот сорвётся; slide — уже скользит. */
export type FeelMood = 'calm' | 'ok' | 'edge' | 'slide';

export interface Feel {
  /** Куда байк едет поперёк дороги, −1…1 в тех же долях, что и руль. */
  going: number;
  /** Разгон и торможение, −1…1. */
  thrust: number;
  /** Доля пути до срыва (или до переворота в трюке), 0…1. */
  load: number;
  mood: FeelMood;
  /** Куда повернуть руль, чтобы поймать занос; 0 — ловить нечего или уже ловит. */
  catchTo: -1 | 0 | 1;
}

export interface FeelInput {
  /** Боковая скорость вместе со сносом, м/с. */
  lateralMs: number;
  /** Продольное ускорение, км/ч за секунду. */
  accelKmhS: number;
  tractionRatio: number;
  sliding: boolean;
  /** Угол срыва заднего колеса: хвост вправо — плюс. */
  slipAngle: number;
  counterSteer: boolean;
  /** Шкала трюка, если он идёт (balanceGauge). */
  balance: { at: number; zoneFrom: number; zoneTo: number; danger: number } | null;
  /** В полёте: какой была бы посадка прямо сейчас (judgeLanding). */
  landing: Landing['how'] | null;
}

const FULL_LATERAL_MS = 10;
const FULL_THRUST_KMH_S = 60;
/** С этой доли сцепления предупреждаем: до срыва ещё есть запас. */
const EDGE_LOAD = 0.82;
const MIN_SLIP_ANGLE = 0.06;

export function readFeel(now: FeelInput): Feel {
  const { balance, sliding } = now;
  // Корень: руль нелинеен, и малый снос иначе не видно.
  const going = Math.sign(now.lateralMs) * Math.sqrt(clamp(Math.abs(now.lateralMs) / FULL_LATERAL_MS, 0, 1));
  const thrust = clamp(now.accelKmhS / FULL_THRUST_KMH_S, -1, 1);
  const load = clamp(balance ? balance.at : now.tractionRatio / STEER_TUNING.slideThreshold, 0, 1);

  if (now.landing) {
    const mood = now.landing === 'perfect' ? 'ok' : now.landing === 'soft' ? 'calm' : 'edge';
    return { going, thrust, load: 1, mood, catchTo: 0 };
  }

  let mood: FeelMood = 'calm';
  if (sliding) mood = 'slide';
  else if (balance) {
    if (balance.at > balance.danger) mood = 'edge';
    else if (balance.at >= balance.zoneFrom && balance.at <= balance.zoneTo) mood = 'ok';
  } else if (load >= EDGE_LOAD) mood = 'edge';

  // Хвост ушёл вправо — ловят рулём вправо.
  const needsCatch = sliding && !now.counterSteer && Math.abs(now.slipAngle) > MIN_SLIP_ANGLE;
  return { going, thrust, load, mood, catchTo: needsCatch ? (now.slipAngle > 0 ? 1 : -1) : 0 };
}

/** Рисунки вибрации, мс: чем хуже дела, тем длиннее. */
export const PULSE = {
  /** Байк встал в зону баланса. */
  balanced: 8,
  edge: 16,
  slide: 28,
  /** Два коротких: занос пойман. */
  caught: [10, 40, 10],
} as const;

/** Пока байк скользит, толчок повторяется с этим шагом, с. */
const SLIDE_REPEAT_S = 0.14;
/** Предупреждение о пределе не чаще этого, с: у самой черты оно бы дребезжало. */
const EDGE_PAUSE_S = 0.5;

export interface PulseState {
  mood: FeelMood;
  countering: boolean;
  /** Через сколько секунд можно толкнуть снова. */
  waitS: number;
}

export const noPulse = (): PulseState => ({ mood: 'calm', countering: false, waitS: 0 });

/** Что сказать пальцу в этом кадре; null — молчать. Об опасности трюка говорит сам трюк. */
export function stepPulse(
  s: PulseState,
  dt: number,
  now: { mood: FeelMood; counterSteer: boolean; stunt: boolean }
): { state: PulseState; pulse: keyof typeof PULSE | null } {
  const { mood, counterSteer, stunt } = now;
  let waitS = Math.max(0, s.waitS - dt);
  let pulse: keyof typeof PULSE | null = null;
  if (mood === 'slide') {
    if (s.mood !== 'slide' || waitS === 0) {
      pulse = 'slide';
      waitS = SLIDE_REPEAT_S;
    }
  } else if (s.mood === 'slide') {
    if (s.countering) pulse = 'caught';
    waitS = EDGE_PAUSE_S;
  } else if (mood === 'ok' && s.mood !== 'ok') pulse = 'balanced';
  else if (mood === 'edge' && s.mood !== 'edge' && !stunt && waitS === 0) {
    pulse = 'edge';
    waitS = EDGE_PAUSE_S;
  }
  const countering = mood === 'slide' && (counterSteer || (s.mood === 'slide' && s.countering));
  return { state: { mood, countering, waitS }, pulse };
}
