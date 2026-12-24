/* =========================================================================
 * ЦИКЛ: ПОДСКАЗКИ О ТРЮКАХ
 * -------------------------------------------------------------------------
 * По одной за сеанс и только тому, кто этого трюка ещё ни разу не делал.
 * Слова под способ управления — controls/help.ts.
 * ========================================================================= */
import { type TrickName, trickHelp } from '../controls/help.js';
import { pushEvent } from '../effects/feed.js';
import { playerStats } from '../playerStats.js';

/** По какому счётчику видно, что игрок трюк уже умеет. У распердола счётчика нет. */
const DONE_STAT = {
  wheelie: 'wheelieDistanceM',
  stoppie: 'stoppieDistanceM',
  flip: 'flips',
  overdrive: null,
} as const satisfies Record<TrickName, string | null>;

const shown = new Set<TrickName>();

export function hintTrick(trick: TrickName): void {
  const stat = DONE_STAT[trick];
  if (shown.has(trick) || (stat && playerStats[stat] > 0)) return;
  shown.add(trick);
  pushEvent({ kind: 'land', ...trickHelp(trick), long: true, silent: true });
}
