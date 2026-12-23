/** Ремонт дороги: текущий участок. Пишет repair/index.ts, читает трафик. */
import type { RoadAnchor } from '../roads/anchor.js';

export interface RepairSite {
  /** Место на дороге: байк может свернуть на съезд, яма останется. */
  anchor: RoadAnchor;
  /** Одометр ямы; null — её дорога вне маршрута. */
  s: number | null;
  length: number;
  /** Байк уже попал в эту яму: второй раз она не бьёт. */
  hit: boolean;
}

export const repair: { site: RepairSite | null } = { site: null };
