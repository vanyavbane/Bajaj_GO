/** Палец остаётся за элементом, даже если съехал с него. */
export function capture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* жест уже закончился */
  }
}
