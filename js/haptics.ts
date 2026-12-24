/** Виброотклик. Там, где его нет, вызов ничего не делает. */
export function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* браузер запретил вибрацию */
  }
}
