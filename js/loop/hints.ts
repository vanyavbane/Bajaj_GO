/* =========================================================================
 * ЦИКЛ: ПОДСКАЗКИ О ТРЮКАХ
 * -------------------------------------------------------------------------
 * По одной за сеанс и только тому, кто этого трюка ещё ни разу не делал.
 * Формулировка подстраивается под текущий способ управления (стик / кнопки / ПК).
 * ========================================================================= */
import { assist } from '../controls/state.js';
import { pushEvent } from '../effects/feed.js';
import { playerStats } from '../playerStats.js';
import { G } from '../state.js';

type TrickHintKey = 'wheelieDistanceM' | 'stoppieDistanceM' | 'flips' | 'overdrive';

const shown = new Set<TrickHintKey>();

function hintCopy(trick: TrickHintKey): { value: string; label: string } {
  const onStick = G.controlMode === 'stick';
  if (trick === 'overdrive') {
    return { value: 'Распердол', label: 'качай рулём в ритм у лимита' };
  }
  if (trick === 'wheelieDistanceM') {
    return {
      value: 'Вилли',
      label: assist.autoGas
        ? onStick
          ? 'потяни стик вверх и держи баланс'
          : 'жми ВИЛЛИ и держи баланс'
        : onStick
          ? 'дважды вверх на стике'
          : 'газ дважды и держи',
    };
  }
  if (trick === 'stoppieDistanceM') {
    return { value: 'Стоппи', label: onStick ? 'дважды вниз на стике' : 'тормоз дважды и держи' };
  }
  return {
    value: 'Сальто',
    label: onStick
      ? assist.autoGas
        ? 'вверх или вниз в полёте'
        : 'отпусти и снова вверх'
      : assist.autoGas
        ? 'ВИЛЛИ или ТОРМОЗ в полёте'
        : 'отпусти и снова газ',
  };
}

export function hintTrick(trick: TrickHintKey): void {
  if (shown.has(trick) || (trick !== 'overdrive' && playerStats[trick] > 0)) return;
  shown.add(trick);
  pushEvent({ kind: 'land', ...hintCopy(trick), long: true, silent: true });
}
