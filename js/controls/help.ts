/* =========================================================================
 * УПРАВЛЕНИЕ: КАК ЭТО НАЗВАТЬ ИГРОКУ
 * -------------------------------------------------------------------------
 * Подсказки под выбранный способ управления и автогаз. Новый способ
 * управления или трюк — новая строка в таблице.
 * ========================================================================= */
import { type Key, t } from '../i18n/index.js';
import { G } from '../state.js';
import type { ControlMode } from './axis.js';
import { assist } from './state.js';

/** На сенсорном экране клавиш нет. */
const touch = matchMedia('(pointer: coarse)').matches;

/** Подсказка: без автогаза и с ним. */
type Pair = readonly [manual: Key, autoGas: Key];
export type TrickName = 'wheelie' | 'stoppie' | 'flip' | 'overdrive';

const START: Record<ControlMode, Pair> = {
  stick: ['helpStick', 'helpStickAuto'],
  tilt: ['helpTilt', 'helpTiltAuto'],
  buttons: [touch ? 'helpButtons' : 'hudHintSub', 'helpButtonsAuto'],
};

const TRICKS: Record<TrickName, { title: Key; stick: Pair; pedals: Pair }> = {
  wheelie: {
    title: 'feedWheelie',
    stick: ['helpWheelieStick', 'helpWheelieStickAuto'],
    pedals: ['feedWheelieHint', 'helpWheelieAuto'],
  },
  stoppie: {
    title: 'feedStoppie',
    stick: ['helpStoppieStick', 'helpStoppieStick'],
    pedals: ['feedStoppieHint', 'feedStoppieHint'],
  },
  flip: {
    title: 'feedFlip',
    stick: ['helpFlipStick', 'helpFlipStickAuto'],
    pedals: ['feedFlipHint', 'helpFlipAuto'],
  },
  overdrive: { title: 'odName', stick: ['odHint', 'odHint'], pedals: ['odHint', 'odHint'] },
};

const pick = (pair: Pair): string => t(pair[assist.autoGas ? 1 : 0]);

/** Строка под спидометром в первых заездах. */
export function startHelp(): string {
  return pick(START[G.controlMode]);
}

export function trickHelp(trick: TrickName): { value: string; label: string } {
  const { title, stick, pedals } = TRICKS[trick];
  return { value: t(title), label: pick(G.controlMode === 'stick' ? stick : pedals) };
}
