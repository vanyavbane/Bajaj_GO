/** Тип кузова. Qute и Юра делят кабину, Юра — отдельная ветка внутри неё. */

export function isYuraType(vType: string | undefined): vType is 'yura' {
  return vType === 'yura';
}

export function isQuteBody(vType: string | undefined): vType is 'qute' | 'yura' {
  return vType === 'qute' || vType === 'yura';
}

export interface PaintBike {
  id: string;
  color: number;
}

export interface PaintCustomization {
  color?: number | null;
}

/** Заводской цвет каталога остаётся на месте. Выбранная окраска только перекрывает его. */
export function bikePaint(
  bike: PaintBike | null | undefined,
  customColors: Record<string, number> | null | undefined,
  customization?: PaintCustomization | null,
): number {
  if (!bike) return 0;
  // Кастомизация хранит цвет на байк; null — «заводской», тогда работает
  // старое сохранение customColors.
  const custom = customization?.color;
  if (typeof custom === 'number' && Number.isFinite(custom)) return custom;
  const legacy = customColors?.[bike.id];
  if (typeof legacy === 'number' && Number.isFinite(legacy)) return legacy;
  return bike.color;
}
