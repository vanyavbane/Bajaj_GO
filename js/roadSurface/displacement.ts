/**
 * Детерминированное визуальное смещение поверхности обочины.
 *
 * Только world-space координаты: результат не зависит от порядка сборки чанков,
 * кадров, маршрута или RNG заезда. Используется исключительно геометрией грунта.
 */

/** Плавная маска от нуля у кромки до единицы у внешнего края откоса. */
export function terrainMask(absLat: number, slope: readonly { lat: number }[]): number {
  if (slope.length < 3) return 0;
  const start = slope[0].lat;
  const end = slope[2].lat;
  const span = end - start;
  if (!(span > 0)) return 0;
  const t = Math.max(0, Math.min(1, (absLat - start) / span));
  return t * t * (3 - 2 * t);
}

/**
 * Низкочастотный рельеф с двумя масштабами. Синусоидальная сумма непрерывна
 * в мировых координатах, поэтому соседние дорожные чанки не образуют швов.
 */
export function terrainDisplacement(x: number, z: number, amplitude: number): number {
  if (!(amplitude > 0)) return 0;
  const broad = Math.sin(x * 0.047 + Math.sin(z * 0.031) * 1.7) * 0.62;
  const cross = Math.sin(z * 0.083 - x * 0.019) * 0.26;
  const detail = Math.sin((x + z) * 0.17) * 0.12;
  return amplitude * (broad + cross + detail);
}
