/* =========================================================================
 * УПРАВЛЕНИЕ: КАК ЭТО НАЗВАТЬ ИГРОКУ
 * -------------------------------------------------------------------------
 * Подсказки под выбранный способ управления и автогаз. Новый способ
 * управления или трюк — новая строка в таблице.
 * ========================================================================= */
import { G } from '../state.js';
import type { ControlMode } from './axis.js';
import { assist } from './state.js';

/** Подсказка: без автогаза и с ним. */
type Pair = readonly [manual: string, autoGas: string];
export type TrickName = 'wheelie' | 'stoppie' | 'flip' | 'overdrive';

const START: Record<ControlMode, Pair> = {
  stick: ['Вверх — газ · вниз — тормоз · влево/вправо — руль', 'Автогаз вкл · веди палец для руля · вниз — тормоз'],
  tilt: ['Наклон — руль · справа газ · слева тормоз', 'Автогаз вкл · наклон — руль · левая сторона — тормоз'],
  buttons: ['T — сменить вид', 'Автогаз вкл · слева руль · справа тормоз'],
};

const TRICKS: Record<TrickName, { title: string; stick: Pair; pedals: Pair }> = {
  wheelie: {
    title: 'Вилли',
    stick: ['дважды вверх до упора и держи', 'дважды вверх до упора и держи'],
    pedals: ['газ дважды и держи', 'жми ВИЛЛИ и держи баланс'],
  },
  stoppie: {
    title: 'Стоппи',
    stick: ['дважды вниз до упора и держи', 'дважды вниз до упора и держи'],
    pedals: ['тормоз дважды и держи', 'тормоз дважды и держи'],
  },
  flip: {
    title: 'Сальто',
    stick: ['отпусти и снова вверх до упора', 'вверх или вниз до упора в полёте'],
    pedals: ['отпусти и снова газ', 'ВИЛЛИ или ТОРМОЗ в полёте'],
  },
  overdrive: {
    title: 'Распердол',
    stick: ['качай рулём в ритм у лимита', 'качай рулём в ритм у лимита'],
    pedals: ['качай рулём в ритм у лимита', 'качай рулём в ритм у лимита'],
  },
};

const pick = (pair: Pair): string => pair[assist.autoGas ? 1 : 0];

/** Строка под спидометром в первых заездах. */
export function startHelp(): string {
  return pick(START[G.controlMode]);
}

export function trickHelp(trick: TrickName): { value: string; label: string } {
  const { title, stick, pedals } = TRICKS[trick];
  return { value: title, label: pick(G.controlMode === 'stick' ? stick : pedals) };
}
