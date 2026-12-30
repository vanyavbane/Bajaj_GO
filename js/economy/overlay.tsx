/* =========================================================================
 * ЭКОНОМИКА: ОКНА И СООБЩЕНИЯ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Модальная шторка поверх заезда (меню остановки, авария, пустой бак)
 * и всплывающее сообщение в HUD.
 * ========================================================================= */
import { ArrowLeft } from 'lucide-react';
import type * as React from 'react';
import type { SheetShellProps } from '@/ui/components/SheetShell.js';
import { Button } from '@/ui/components/ui/button.js';
import { syncControlUi } from '../controls/ui.js';
import { t } from '../i18n/index.js';
import { G } from '../state.js';
import { hideScreen, showReactSheet } from '../ui/screen.js';

const $ = G.$;
let toastTimer = 0;

/** Открывает шторку shadcn/ui поверх заезда. */
export function openModal(
  sheetProps: Omit<SheetShellProps, 'children'> & { body: React.ReactNode },
  opts: { tone?: 'danger'; onBack?: () => void } = {}
): void {
  G.uiModal = true;
  showReactSheet('modal', sheetProps, opts);
}

/** Закрывает окно и возвращает HUD заезда. */
export function closeOverlayToGame(): void {
  G.uiModal = false;
  hideScreen();
  if (G.started && !G.ended) {
    $('hud').hidden = false;
    syncControlUi();
  }
}

/** Кнопка «Продолжить путь» в меню остановки. */
export function exitButton(onClick: () => void = closeOverlayToGame): React.ReactNode {
  return (
    <Button variant="outline" className="w-full" onClick={() => onClick()}>
      <ArrowLeft />
      <span>{t('continueRoute')}</span>
    </Button>
  );
}

/** Сообщение экономики в HUD на 4.5 с. `bad` — красное. */
export function showEcoToast(value: string, bad = false, label = ''): void {
  const el = $('eco-toast');
  if (!el) return;
  el.replaceChildren();
  const strong = document.createElement('b');
  strong.textContent = value;
  el.appendChild(strong);
  if (label) {
    const span = document.createElement('span');
    span.textContent = label;
    el.appendChild(span);
  }
  el.className = `show${bad ? ' bad' : ''}`;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.className = '';
  }, 4500);
}

export function hideEcoToast(): void {
  $('eco-toast').className = '';
}
