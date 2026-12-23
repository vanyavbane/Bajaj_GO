/* =========================================================================
 * ЦИКЛ: ПОДСКАЗКИ О ТРЮКАХ
 * -------------------------------------------------------------------------
 * По одной за сеанс и только тому, кто этого трюка ещё ни разу не делал.
 * ========================================================================= */
import { pushEvent } from '../effects/feed.js';
import { playerStats } from '../playerStats.js';

const HINTS = {
  wheelieDistanceM: { value: 'Вилли', label: 'газ дважды и держи' },
  stoppieDistanceM: { value: 'Стоппи', label: 'тормоз дважды и держи' },
  flips: { value: 'Сальто', label: 'отпусти и снова газ' },
} as const;
const shown = new Set<keyof typeof HINTS>();

export function hintTrick(trick: keyof typeof HINTS): void {
  if (shown.has(trick) || playerStats[trick] > 0) return;
  shown.add(trick);
  pushEvent({ kind: 'land', ...HINTS[trick], long: true, silent: true });
}
