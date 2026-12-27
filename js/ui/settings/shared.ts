/** Общие типы и хелперы вкладок настроек. */
import { button, type Html, inline } from '@bajajgo/design';
import { t } from '../../i18n/index.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound' | 'language';

/** Что нужно вкладке от экрана: перерисовать его или вернуться на неё с подэкрана. */
export interface TabActions {
  redraw: () => void;
  reopen: () => void;
  /** Сразу в заезд — есть, если настройки открыты из паузы. */
  resume?: () => void;
}

/** Кнопка «Вкл / Выкл». */
export const onOff = (label: string, on: boolean, onClick: () => void, disabled = false): Html =>
  inline(
    label,
    button({ variant: 'compact', label: on ? t('on') : t('gReflectionsOff'), pressed: on, disabled, onClick })
  );
