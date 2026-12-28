/**
 * Семантический маршрутизатор слайд-переходов в стиле классического PowerPoint (97–2007).
 * Каждый эффект имеет пространственный якорь и смысл, чтобы игрок интуитивно читал
 * структуру меню:
 *   - box-out    — титульная рамка из центра (первый вход / возврат из заезда в хаб);
 *   - garage-up  — подъём гаражных рольставней вверх (вход в 3D-гараж);
 *   - split-out  — две створки разъезжаются от центра (витрины: магазин, экип, сезон, ачивки);
 *   - wipe-right — жёсткая шторка слева направо с кромкой-сканером (настройки, лог, авторы);
 *   - push-left  — сдвиг встык влево (углубление в подэкран / вход в реплей);
 *   - push-right — сдвиг встык вправо (возврат «Назад» с подэкрана к родителю);
 *   - fall-over  — опрокидывание листа вокруг нижней грани (сброс раздела → возврат в меню).
 *
 * Чистый модуль без DOM — проверяется в Node (`transitions.check.ts`).
 */

export type TransitionKind =
  'none' | 'box-out' | 'garage-up' | 'split-out' | 'wipe-right' | 'push-left' | 'push-right' | 'fall-over';

export type ScreenShellKind = 'main' | 'page' | 'sheet';

/** Длительность каждого эффекта в мс (совпадает с CSS-анимациями .st-*). */
export const TRANSITION_DURATION_MS: Readonly<Record<Exclude<TransitionKind, 'none'>, number>> = {
  'box-out': 460,
  'garage-up': 440,
  'split-out': 420,
  'wipe-right': 380,
  'push-left': 360,
  'push-right': 360,
  'fall-over': 520,
};

/** Родительские связи для навигации «вглубь / назад» (Push Left ↔ Push Right). */
const PARENT_SCREEN: Readonly<Record<string, string>> = {
  customize: 'garage',
  effect: 'settings',
  camsettings: 'settings',
};

/** Экраны-витрины: открываются классическими створками от центра (Split Out). */
const SHOWCASE_SCREENS: ReadonlySet<string> = new Set(['shop', 'outfit', 'seasonPass', 'achievements']);

/** Системные и справочные экраны: открываются шторкой-сканером слева направо (Wipe Right). */
const UTILITY_SCREENS: ReadonlySet<string> = new Set(['settings', 'changelog', 'credits', 'camsettings']);

/**
 * Подбирает классический PowerPoint-переход по паре экранов `(prev → next)`
 * и каркасу нового экрана (`kind`).
 */
export function pickScreenTransition(prev: string | undefined, next: string, kind: ScreenShellKind): TransitionKind {
  if (prev === next || kind === 'sheet' || next === 'playing') return 'none';

  // Первый запуск или выход из заезда/паузы/аварии в главное меню — титульная рамка Box Out.
  if (next === 'main' && (!prev || prev === 'playing' || prev === 'pause' || prev === 'crash' || prev === 'modal')) {
    return 'box-out';
  }

  // Возврат в главное меню из любого полноценного раздела — опрокидывание листа вниз (Fall Over).
  if (next === 'main') return 'fall-over';

  // Иерархия «родитель ↔ подэкран»: жёсткий сдвиг встык (Push Left / Push Right).
  if (prev && PARENT_SCREEN[next] === prev) return 'push-left';
  if (prev && PARENT_SCREEN[prev] === next) return 'push-right';

  // Вход в 3D-гараж — подъём гаражных ворот вверх.
  if (next === 'garage') return 'garage-up';

  // Вход в плеер реплея — сдвиг влево на монтажную дорожку.
  if (next === 'replay') return 'push-left';

  // Витрины и прогресс — две створки от центра.
  if (SHOWCASE_SCREENS.has(next)) return 'split-out';

  // Системные и текстовые страницы — шторка-сканер слева направо.
  if (UTILITY_SCREENS.has(next)) return 'wipe-right';

  return 'fall-over';
}
