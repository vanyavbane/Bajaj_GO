/* =========================================================================
 * ЖИЗНЕННЫЙ ЦИКЛ ИГРЫ
 * -------------------------------------------------------------------------
 * Подсистемы сами подписываются на переходы (вход в меню, старт заезда),
 * чтобы UI не держал жёсткий список импортов всех движковых модулей.
 * ========================================================================= */
import { createLifecycle } from './engine/lifecycle.js';

export type AppPhase = 'enterMenu' | 'beforeRunStart';

const appLifecycle = createLifecycle<AppPhase>();

export const onLifecycle = (phase: AppPhase, fn: () => void, key?: string): (() => void) =>
  appLifecycle.on(phase, fn, key);

export const emitLifecycle = (phase: AppPhase): void => appLifecycle.emit(phase);
