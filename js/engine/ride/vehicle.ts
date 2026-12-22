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
  color: number | null;
}

/** Цвет кузова: выбранный игроком или заводской. */
export function bikePaint(bike: PaintBike, customization: PaintCustomization): number {
  return customization.color ?? bike.color;
}
