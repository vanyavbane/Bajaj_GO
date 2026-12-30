/** Водитель машины трафика: одно решение за встречу с байком и дверь. Без Three.js и DOM. */
import { runStream } from '../random.ts';
import { CRAZY_PARAMS } from './crazy.ts';

/** Случайность подсистемы «driver»: свой поток от зерна заезда. */
export const driverRandom = runStream('driver');

/** Что водитель сделал при встрече с байком. */
export type DriverAction = 'none' | 'trash' | 'kettlebell' | 'door';

export const DRIVER_PARAMS = Object.freeze({
  /** Водитель решает, когда машина впереди байка на этом расстоянии, м. */
  actMinM: 18,
  actMaxM: 85,
  /** Гиря — очень редко и только со встречной. */
  kettlebellChance: 0.004,
  trashChance: 0.06,
  /** Шанс открыть дверь на ходу и в пробке. */
  doorChance: 0.13,
  doorJamChance: 0.4,
  /** Медленнее этого машина считается стоящей в пробке, км/ч. */
  doorJamKmh: 18,
  /** Ближе этого дверь не открывают: игрок не успеет увернуться, м. */
  doorMinM: 45,
  /** Сколько секунд дверь стоит открытой: байк успевает доехать до неё. */
  doorHoldS: 5,
  /** Скорость открытия и закрытия двери, долей/с. */
  doorOpenSpeed: 4,
  /** Угол полностью открытой двери, рад. */
  doorOpenRad: 1.15,
} as const);

export interface DriverState {
  /** Решение на эту встречу уже принято: шанс не зависит от частоты кадров. */
  decided: boolean;
  /** Борт с водительской дверью: -1 левый, 1 правый. */
  doorSide: -1 | 1;
  /** 0 — закрыта, 1 — настежь. */
  doorAngle: number;
  /** Сколько ещё держать дверь открытой, с. */
  doorHold: number;
}

/** `seatX` — где сидит водитель поперёк машины: дверь с его стороны. */
export function createDriverState(seatX: number): DriverState {
  return { decided: false, doorSide: seatX > 0 ? 1 : -1, doorAngle: 0, doorHold: 0 };
}

/** Встреча водителя с байком. */
export interface DriverMeeting {
  oncoming: boolean;
  /** Метры от байка до машины вперёд по маршруту. */
  aheadM: number;
  /** Скорость машины, км/ч, если у неё есть дверь. Без неё дверь не открыть. */
  doorSpeedKmh?: number;
  /** Неадекватный водитель: выходки происходят заметно чаще. */
  crazy?: boolean;
}

function pickAction(meeting: DriverMeeting, roll: number): DriverAction {
  const { kettlebellChance, trashChance, doorChance, doorJamChance, doorJamKmh, doorMinM } = DRIVER_PARAMS;
  const mult = meeting.crazy ? CRAZY_PARAMS.driverActionMult : 1;
  const kChance = Math.min(0.25, kettlebellChance * mult);
  const tChance = Math.min(0.45, trashChance * mult);
  if (meeting.oncoming) {
    if (roll < kChance) return 'kettlebell';
    return roll < kChance + tChance ? 'trash' : 'none';
  }
  if (roll < tChance) return 'trash';
  if (meeting.doorSpeedKmh == null || meeting.aheadM < doorMinM) return 'none';
  const baseDoor = meeting.doorSpeedKmh < doorJamKmh ? doorJamChance : doorChance;
  const dChance = Math.min(0.85 - tChance, baseDoor * mult);
  return roll < tChance + dChance ? 'door' : 'none';
}

/** Решение водителя: один раз за встречу, когда машина подошла на видимое расстояние. */
export function decideDriverAction(
  state: DriverState,
  meeting: DriverMeeting,
  rng: () => number = driverRandom
): DriverAction {
  const { actMinM, actMaxM, doorHoldS } = DRIVER_PARAMS;
  if (state.decided || !(meeting.aheadM >= actMinM && meeting.aheadM <= actMaxM)) return 'none';
  state.decided = true;
  const action = pickAction(meeting, rng());
  if (action === 'door') state.doorHold = doorHoldS;
  return action;
}

/** Дверь плавно открывается, стоит и закрывается. */
export function stepDriverDoor(state: DriverState, dt: number): void {
  state.doorHold = Math.max(0, state.doorHold - dt);
  const swing = DRIVER_PARAMS.doorOpenSpeed * dt;
  state.doorAngle = state.doorHold > 0 ? Math.min(1, state.doorAngle + swing) : Math.max(0, state.doorAngle - swing);
}
