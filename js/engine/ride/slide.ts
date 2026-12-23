/** Занос мотоцикла: очки за метры боком и за то, чем он кончился. Без Three.js и DOM. */

const SLIDE = {
  /** Меньше этого угла — ещё не занос, рад. */
  MIN_ANGLE: 0.1,
  /** Очки за метр на угле FULL_ANGLE. */
  POINTS_PER_M: 0.6,
  FULL_ANGLE: 0.35,
  /** Сорвался глубже этого и не поймал контррулём — байк дёргает обратно. */
  SNAP_ANGLE: 0.24,
} as const;

export interface SlideState {
  meters: number;
  points: number;
  peak: number;
  /** Игрок повернул руль в сторону заноса. */
  caught: boolean;
}

export interface SlideEnd {
  /** Пойман контррулём, просто погас, дёрнул байк или кончился о кромку. */
  how: 'caught' | 'faded' | 'snap' | 'scraped';
  meters: number;
  points: number;
}

export const noSlide = (): SlideState => ({ meters: 0, points: 0, peak: 0, caught: false });

export function stepSlide(
  s: SlideState,
  now: { meters: number; sliding: boolean; angle: number; counterSteer: boolean; scraped: boolean }
): { state: SlideState; end: SlideEnd | null } {
  const angle = Math.abs(now.angle);
  if (now.scraped) {
    return { state: noSlide(), end: s.meters > 0 ? { how: 'scraped', meters: s.meters, points: 0 } : null };
  }
  if (now.sliding && angle >= SLIDE.MIN_ANGLE) {
    const points = s.points + now.meters * SLIDE.POINTS_PER_M * Math.min(1, angle / SLIDE.FULL_ANGLE);
    return {
      state: {
        meters: s.meters + now.meters,
        points,
        peak: Math.max(s.peak, angle),
        caught: s.caught || now.counterSteer,
      },
      end: null,
    };
  }
  if (now.sliding || s.meters === 0) return { state: s, end: null };
  const how = s.caught ? 'caught' : s.peak > SLIDE.SNAP_ANGLE ? 'snap' : 'faded';
  return {
    state: noSlide(),
    end: { how, meters: s.meters, points: Math.round(s.points * (s.caught ? 1 : 0.4)) },
  };
}
