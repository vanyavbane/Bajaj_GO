/**
 * Новогоднее настроение и зимние вкусности на дороге (чистая логика, без Three.js и DOM).
 *
 * 12 российских зимних находок — от мандаринов, имбирного печенья и тульского пряника
 * до оливье, термоса с горячим чаем, вязаных варежек, бенгальских огней и советского шара.
 */

export type NewYearTier = 'cozy' | 'treat' | 'festive';

export type NewYearVisual = 'mandarin' | 'cookie' | 'candy' | 'gift' | 'thermos' | 'ornament';

export type NewYearTreatId =
  | 'mandarin'
  | 'gingerbread'
  | 'pryanik'
  | 'bear_candy'
  | 'pinecone'
  | 'olivier'
  | 'thermos_tea'
  | 'sweet_gift'
  | 'mittens'
  | 'sparklers'
  | 'glass_ball'
  | 'ny_box';

export interface NewYearTreatDef {
  readonly id: NewYearTreatId;
  readonly tier: NewYearTier;
  readonly visual: NewYearVisual;
  readonly emoji: string;
  readonly primaryHex: number;
  readonly accentHex: number;
  readonly rewardRubles: number;
  readonly scoreBonus: number;
  /** Доля бака, которую восполняет согревающая вкусность (0…1). */
  readonly fuelBonusFrac: number;
  readonly nameKey: `nyItem_${NewYearTreatId}`;
  readonly descKey: `nyDesc_${NewYearTreatId}`;
}

export const NEW_YEAR_COLLECTION_BONUS = 2500;

export const NEW_YEAR_TREATS: readonly NewYearTreatDef[] = [
  {
    id: 'mandarin',
    tier: 'cozy',
    visual: 'mandarin',
    emoji: '🍊',
    primaryHex: 0xff8c1a,
    accentHex: 0x3ba64c,
    rewardRubles: 120,
    scoreBonus: 180,
    fuelBonusFrac: 0.03,
    nameKey: 'nyItem_mandarin',
    descKey: 'nyDesc_mandarin',
  },
  {
    id: 'gingerbread',
    tier: 'cozy',
    visual: 'cookie',
    emoji: '🍪',
    primaryHex: 0xb56734,
    accentHex: 0xfff5e4,
    rewardRubles: 140,
    scoreBonus: 200,
    fuelBonusFrac: 0.02,
    nameKey: 'nyItem_gingerbread',
    descKey: 'nyDesc_gingerbread',
  },
  {
    id: 'pryanik',
    tier: 'cozy',
    visual: 'cookie',
    emoji: '🥮',
    primaryHex: 0x9c5529,
    accentHex: 0xf7e3c6,
    rewardRubles: 150,
    scoreBonus: 220,
    fuelBonusFrac: 0.03,
    nameKey: 'nyItem_pryanik',
    descKey: 'nyDesc_pryanik',
  },
  {
    id: 'bear_candy',
    tier: 'cozy',
    visual: 'candy',
    emoji: '🍬',
    primaryHex: 0x2e7d52,
    accentHex: 0xf6c945,
    rewardRubles: 130,
    scoreBonus: 190,
    fuelBonusFrac: 0.02,
    nameKey: 'nyItem_bear_candy',
    descKey: 'nyDesc_bear_candy',
  },
  {
    id: 'pinecone',
    tier: 'cozy',
    visual: 'ornament',
    emoji: '🌲',
    primaryHex: 0x6e472b,
    accentHex: 0xe8f4ff,
    rewardRubles: 110,
    scoreBonus: 170,
    fuelBonusFrac: 0,
    nameKey: 'nyItem_pinecone',
    descKey: 'nyDesc_pinecone',
  },
  {
    id: 'olivier',
    tier: 'treat',
    visual: 'thermos',
    emoji: '🥗',
    primaryHex: 0xe8f0e4,
    accentHex: 0x4ca64c,
    rewardRubles: 220,
    scoreBonus: 320,
    fuelBonusFrac: 0.06,
    nameKey: 'nyItem_olivier',
    descKey: 'nyDesc_olivier',
  },
  {
    id: 'thermos_tea',
    tier: 'treat',
    visual: 'thermos',
    emoji: '🫖',
    primaryHex: 0xc62828,
    accentHex: 0xdce4ec,
    rewardRubles: 200,
    scoreBonus: 280,
    fuelBonusFrac: 0.08,
    nameKey: 'nyItem_thermos_tea',
    descKey: 'nyDesc_thermos_tea',
  },
  {
    id: 'sweet_gift',
    tier: 'treat',
    visual: 'gift',
    emoji: '🎁',
    primaryHex: 0x1e6bd6,
    accentHex: 0xffd54f,
    rewardRubles: 260,
    scoreBonus: 360,
    fuelBonusFrac: 0.04,
    nameKey: 'nyItem_sweet_gift',
    descKey: 'nyDesc_sweet_gift',
  },
  {
    id: 'mittens',
    tier: 'treat',
    visual: 'candy',
    emoji: '🧤',
    primaryHex: 0xc83246,
    accentHex: 0xf4f7fb,
    rewardRubles: 240,
    scoreBonus: 300,
    fuelBonusFrac: 0.03,
    nameKey: 'nyItem_mittens',
    descKey: 'nyDesc_mittens',
  },
  {
    id: 'sparklers',
    tier: 'treat',
    visual: 'ornament',
    emoji: '✨',
    primaryHex: 0xffd15c,
    accentHex: 0xfff8dc,
    rewardRubles: 250,
    scoreBonus: 350,
    fuelBonusFrac: 0,
    nameKey: 'nyItem_sparklers',
    descKey: 'nyDesc_sparklers',
  },
  {
    id: 'glass_ball',
    tier: 'festive',
    visual: 'ornament',
    emoji: '🔮',
    primaryHex: 0x4fc3f7,
    accentHex: 0xffd54f,
    rewardRubles: 420,
    scoreBonus: 600,
    fuelBonusFrac: 0.05,
    nameKey: 'nyItem_glass_ball',
    descKey: 'nyDesc_glass_ball',
  },
  {
    id: 'ny_box',
    tier: 'festive',
    visual: 'gift',
    emoji: '🎀',
    primaryHex: 0xd92638,
    accentHex: 0xffd740,
    rewardRubles: 550,
    scoreBonus: 800,
    fuelBonusFrac: 0.1,
    nameKey: 'nyItem_ny_box',
    descKey: 'nyDesc_ny_box',
  },
];

const BY_TIER: Record<NewYearTier, readonly NewYearTreatDef[]> = {
  cozy: NEW_YEAR_TREATS.filter((t) => t.tier === 'cozy'),
  treat: NEW_YEAR_TREATS.filter((t) => t.tier === 'treat'),
  festive: NEW_YEAR_TREATS.filter((t) => t.tier === 'festive'),
};

export interface NewYearBagState {
  enabled: boolean;
  counts: Partial<Record<NewYearTreatId, number>>;
  totalCollected: number;
  collectionBonusClaimed: boolean;
}

export function emptyNewYearBag(): NewYearBagState {
  return {
    enabled: true,
    counts: {},
    totalCollected: 0,
    collectionBonusClaimed: false,
  };
}

export function sanitizeNewYearBag(raw: unknown): NewYearBagState {
  const base = emptyNewYearBag();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.enabled === 'boolean') base.enabled = obj.enabled;
  if (typeof obj.collectionBonusClaimed === 'boolean') base.collectionBonusClaimed = obj.collectionBonusClaimed;
  if (obj.counts && typeof obj.counts === 'object') {
    const validIds = new Set<string>(NEW_YEAR_TREATS.map((t) => t.id));
    let sum = 0;
    for (const [k, v] of Object.entries(obj.counts as Record<string, unknown>)) {
      if (!validIds.has(k)) continue;
      const n = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
      if (n > 0) {
        base.counts[k as NewYearTreatId] = n;
        sum += n;
      }
    }
    base.totalCollected = sum;
  }
  return base;
}

export function countUniqueNewYear(bag: Readonly<NewYearBagState>): number {
  let unique = 0;
  for (const item of NEW_YEAR_TREATS) {
    if ((bag.counts[item.id] ?? 0) > 0) unique++;
  }
  return unique;
}

export function recordNewYearPickup(
  bag: Readonly<NewYearBagState>,
  id: NewYearTreatId
): { next: NewYearBagState; isNew: boolean; completedNow: boolean } {
  const prev = bag.counts[id] ?? 0;
  const wasComplete = countUniqueNewYear(bag) >= NEW_YEAR_TREATS.length;
  const next: NewYearBagState = {
    enabled: bag.enabled,
    counts: { ...bag.counts, [id]: prev + 1 },
    totalCollected: bag.totalCollected + 1,
    collectionBonusClaimed: bag.collectionBonusClaimed,
  };
  const completedNow = !wasComplete && countUniqueNewYear(next) >= NEW_YEAR_TREATS.length;
  return { next, isNew: prev === 0, completedNow };
}

export function canClaimNewYearBonus(bag: Readonly<NewYearBagState>): boolean {
  return !bag.collectionBonusClaimed && countUniqueNewYear(bag) >= NEW_YEAR_TREATS.length;
}

/** Детерминированный выбор новогодней находки по двум случайным числам [0, 1). */
export function rollNewYearTreat(tierRoll: number, itemRoll: number): NewYearTreatDef {
  const tier: NewYearTier = tierRoll < 0.58 ? 'cozy' : tierRoll < 0.88 ? 'treat' : 'festive';
  const pool = BY_TIER[tier];
  const idx = Math.min(pool.length - 1, Math.floor(Math.max(0, Math.min(0.999999, itemRoll)) * pool.length));
  return pool[idx]!;
}

/** Дистанция до следующего подарка на маршруте (95…175 м). */
export function newYearSpawnGapM(roll: number): number {
  const clamped = Math.max(0, Math.min(1, roll));
  return 95 + clamped * 80;
}

/** Щедрый хитбокс подбора подарка на скорости. */
export function newYearCollision(
  bikeS: number,
  bikeLat: number,
  giftS: number,
  giftLat: number,
  bikeHalfW: number
): boolean {
  return Math.abs(bikeS - giftS) < 3.6 && Math.abs(bikeLat - giftLat) < bikeHalfW + 1.35;
}
