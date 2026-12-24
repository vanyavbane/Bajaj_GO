/**
 * Сетка обочины: шаг домов и фонарей, щиты, мосты над дорогой, щиты остановок.
 * Всё стоит по s дороги, поэтому места не спорят друг с другом.
 */

/** Дома и фонари стоят через столько метров; щиты и остановки — посередине промежутка. */
export const ROADSIDE_STEP_M = 20;
/** Мосты и тоннели: первый и шаг. Попадают в середину промежутка между домами, мимо щитов и порталов. */
const OVERPASS_FIRST_M = 50;
const OVERPASS_STEP_M = 360;
/** Каждая четвёртая конструкция — короткий тоннель. */
const TUNNEL_EVERY = 4;
/** Ближе этого к мосту щит остановки не встаёт. */
const OVERPASS_CLEAR_M = 30;
/** Рекламный щит справа стоит в промежутке после номера 5 из 24. */
const BOARD_SLOT = 5;
const SLOTS = 24;

export type OverpassKind = 'bridge' | 'tunnel';

export const overpassS = (m: number): number => OVERPASS_FIRST_M + m * OVERPASS_STEP_M;

/** Номер первой конструкции не раньше s. */
export const overpassFrom = (s: number): number => Math.ceil((s - OVERPASS_FIRST_M) / OVERPASS_STEP_M);

export function overpassKind(m: number): OverpassKind {
  return ((m % TUNNEL_EVERY) + TUNNEL_EVERY) % TUNNEL_EVERY === 2 ? 'tunnel' : 'bridge';
}

/** На сколько метров вперёд сдвинуть щит у обочины, чтобы он встал между домами, не на рекламу и не под мост. */
export function signShift(s: number): number {
  let k = Math.ceil((s - ROADSIDE_STEP_M / 2) / ROADSIDE_STEP_M);
  for (;;) {
    const at = (k + 0.5) * ROADSIDE_STEP_M;
    const over = overpassS(Math.round((at - OVERPASS_FIRST_M) / OVERPASS_STEP_M));
    const board = ((k % SLOTS) + SLOTS) % SLOTS === BOARD_SLOT;
    if (!board && Math.abs(at - over) >= OVERPASS_CLEAR_M) return at - s;
    k++;
  }
}
