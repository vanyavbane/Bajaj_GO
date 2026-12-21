/** Окно вдоль дороги. Новый объект на трассе не пишет свои «если уехал за спину». */

/** Ставит объект, когда сменилась точка s или поза.
 *  pose — число или строка ключа. Без позы ключ равен s, как раньше. */
export function placeIfMoved(placedKey: number | string | undefined, s: number, place: (at: number) => void): number;
export function placeIfMoved(
  placedKey: number | string | undefined,
  s: number,
  place: (at: number) => void,
  pose: null
): number;
export function placeIfMoved(
  placedKey: number | string | undefined,
  s: number,
  place: (at: number) => void,
  pose: number | string
): string;
export function placeIfMoved(
  placedKey: number | string | undefined,
  s: number,
  place: (at: number) => void,
  pose: number | string | null = null
): number | string {
  const key = pose == null ? s : `${s}|${pose}`;
  if (placedKey === key) return placedKey;
  place(s);
  return key;
}
