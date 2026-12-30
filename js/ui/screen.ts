/* =========================================================================
 * UI: ПОКАЗ ЭКРАНА В ОВЕРЛЕЕ
 * -------------------------------------------------------------------------
 * Любой экран — один из трёх каркасов пакета оформления (hubScreen, page,
 * sheet). Здесь оверлей получает режим под каркас: 'main' — хаб поверх
 * сцены, 'page' — страница на весь экран, 'sheet' — шторка поверх заезда.
 * Повторный вызов с тем же экраном обновляет его на месте.
 *
 * Имя открытого экрана (G.currentScreen) меняется только здесь. Вместе с ним
 * экран говорит, куда ведёт «Назад»: туда же ведёт Escape (js/controls/keyboard.ts).
 * ========================================================================= */
import { type Html, nothing, type PageOptions, page, render } from '@bajajgo/design';
import type * as React from 'react';
import type { ScreenId } from '../game-state.d.ts';
import { onLocaleChange, t } from '../i18n/index.js';
import { G } from '../state.js';
import { PageShell } from './components/PageShell.js';
import { mountReactScreen, unmountReactScreen } from './react/mount.js';
import { captureMorphSnapshot, clearScreenTransition, playScreenTransition } from './screenTransition.js';

type ScreenKind = 'main' | 'page' | 'sheet';

interface ShowScreenOptions {
  tone?: 'danger';
  /** Сцена под окном живая: фон почти прозрачный. */
  live?: boolean;
  /** Куда ведёт Escape. Без него экран закрывают только его кнопки. */
  onBack?: () => void;
}

let back: (() => void) | undefined;
let refresh: (() => void) | undefined;
let redraw: (() => void) | undefined;
let currentKind: ScreenKind | undefined;

onLocaleChange(() => {
  if (G.currentScreen !== 'playing') redraw?.();
});

/** Регистрирует перерисовку текущего экрана при смене языка. */
export function registerScreenRedraw(fn: () => void): void {
  redraw = fn;
}

export function enterScreen(id: ScreenId, onBack?: () => void): void {
  G.currentScreen = id;
  back = onBack;
  refresh = undefined;
}

/** Состояние сменилось не на экране (датчики замолчали): открытый экран показывает новое, если умеет. */
export function refreshScreen(): void {
  refresh?.();
}

/** «Назад» открытого экрана. false — идти некуда. */
export function goBack(): boolean {
  if (!back) return false;
  back();
  return true;
}

export function showScreen(id: ScreenId, kind: ScreenKind, view: Html, opts: ShowScreenOptions = {}): void {
  // Снимок и координаты общих якорей снимаем до смены состояния и до замены контента.
  const prev = G.currentScreen;
  const prevKind = currentKind;
  const snapshot = overlaySnapshot();
  const morphCaptures = captureMorphSnapshot(prev, id);
  enterScreen(id, opts.onBack);
  currentKind = kind;
  const overlay = G.$('overlay');
  overlay.style.display = 'block';
  overlay.className = `mode-${kind}${opts.tone ? ` tone-${opts.tone}` : ''}${opts.live ? ' live' : ''}`;
  unmountReactScreen();
  render(view, overlay);
  playScreenTransition(prev, prevKind, id, snapshot, kind, morphCaptures);
}

function showReactScreen(id: ScreenId, kind: ScreenKind, view: React.ReactNode, opts: ShowScreenOptions = {}): void {
  const prev = G.currentScreen;
  const prevKind = currentKind;
  const snapshot = overlaySnapshot();
  const morphCaptures = captureMorphSnapshot(prev, id);
  enterScreen(id, opts.onBack);
  currentKind = kind;
  const overlay = G.$('overlay');
  overlay.style.display = 'block';
  overlay.className = `mode-${kind}${opts.tone ? ` tone-${opts.tone}` : ''}${opts.live ? ' live' : ''}`;
  render(nothing, overlay);
  mountReactScreen(overlay, view);
  playScreenTransition(prev, prevKind, id, snapshot, kind, morphCaptures);
}

interface ReactScreenPage {
  title: string;
  onBack: () => void;
  crumb?: string;
  aside?: React.ReactNode;
  note?: string;
  actions?: React.ReactNode;
  pad?: boolean;
  body: React.ReactNode;
  onRefresh?: () => void;
}

/** Страница раздела на React + shadcn/ui (поэтапная замена showPage). */
export function showReactPage(
  id: ScreenId,
  { title, onBack, crumb = t('menu'), aside, note, actions, pad, body, onRefresh }: ReactScreenPage
): void {
  showReactScreen(
    id,
    'page',
    PageShell({ title, crumb, backLabel: t('back'), onBack, aside, note, actions, pad, children: body }),
    {
      onBack,
    }
  );
  refresh = onRefresh;
}

/** Клон содержимого оверлея для слайд-перехода; null, если экран ещё пуст. */
function overlaySnapshot(): HTMLElement | null {
  const first = G.$('overlay').firstElementChild;
  if (!first) return null;
  const clone = first.cloneNode(true) as HTMLElement;
  // Убираем id в клоне, чтобы улетающий слой не перехватывал getElementById (shop-preview, canvas и т.д.).
  clone.removeAttribute('id');
  for (const el of clone.querySelectorAll('[id]')) el.removeAttribute('id');
  return clone;
}

/** Страница раздела. Без `crumb` она ведёт в главное меню. */
interface ScreenPage extends Omit<PageOptions, 'crumb' | 'back'> {
  crumb?: string;
  onRefresh?: () => void;
}

export function showPage(id: ScreenId, { onRefresh, crumb = t('menu'), ...options }: ScreenPage): void {
  showScreen(id, 'page', page({ ...options, crumb, back: t('back') }), { onBack: options.onBack });
  refresh = onRefresh;
}

/** Убирает экран: дальше идёт заезд. */
export function hideScreen(): void {
  clearScreenTransition();
  redraw = undefined;
  currentKind = undefined;
  enterScreen('playing');
  const overlay = G.$('overlay');
  overlay.style.display = 'none';
  unmountReactScreen();
  render(nothing, overlay);
}
