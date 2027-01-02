/* =========================================================================
 * UI: ПОКАЗ ЭКРАНА В ОВЕРЛЕЕ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Все экраны игры (хаб, страницы разделов, шторки поверх заезда) монтируются
 * в #overlay через React 19 + shadcn/ui (showReactMain / showReactPage /
 * showReactSheet). Имя открытого экрана (G.currentScreen) и обработчик Escape
 * управляются только здесь.
 * ========================================================================= */
import type * as React from 'react';
import type { ScreenId } from '../game-state.d.ts';
import { onLocaleChange, t } from '../i18n/index.js';
import { G } from '../state.js';
import { PageShell } from './components/PageShell.js';
import { SheetShell, type SheetShellProps } from './components/SheetShell.js';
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

function enterScreen(id: ScreenId, onBack?: () => void): void {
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

function showReactScreen(id: ScreenId, kind: ScreenKind, view: React.ReactNode, opts: ShowScreenOptions = {}): void {
  const prev = G.currentScreen;
  const prevKind = currentKind;
  const sameScreen = prev === id && prevKind === kind;
  const snapshot = sameScreen ? null : overlaySnapshot();
  const morphCaptures = sameScreen ? [] : captureMorphSnapshot(prev, id);
  enterScreen(id, opts.onBack);
  currentKind = kind;
  const overlay = G.$('overlay');
  overlay.style.display = 'block';
  overlay.className = `mode-${kind}${opts.tone ? ` tone-${opts.tone}` : ''}${opts.live ? ' live' : ''}`;
  mountReactScreen(overlay, view);
  if (!sameScreen) playScreenTransition(prev, prevKind, id, snapshot, kind, morphCaptures);
}

interface ReactScreenPage {
  title: string;
  onBack: () => void;
  crumb?: string;
  aside?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  pad?: boolean;
  body: React.ReactNode;
  onRefresh?: () => void;
}

/** Главный экран (хаб поверх живой 3D-сцены) на React + shadcn/ui. */
export function showReactMain(id: ScreenId, view: React.ReactNode, opts: ShowScreenOptions = {}): void {
  showReactScreen(id, 'main', view, opts);
  refresh = undefined;
}

/** Боковая/нижняя шторка поверх заезда (пауза, авария, остановки, реплей) на React + shadcn/ui. */
export function showReactSheet(
  id: ScreenId,
  sheetProps: Omit<SheetShellProps, 'children'> & { body: React.ReactNode },
  opts: ShowScreenOptions = {}
): void {
  const { body, ...rest } = sheetProps;
  showReactScreen(id, 'sheet', SheetShell({ ...rest, children: body }), opts);
  refresh = undefined;
}

/** Страница раздела на React + shadcn/ui. */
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

/** Убирает экран: дальше идёт заезд. */
export function hideScreen(): void {
  clearScreenTransition();
  redraw = undefined;
  currentKind = undefined;
  enterScreen('playing');
  const overlay = G.$('overlay');
  overlay.style.display = 'none';
  unmountReactScreen();
}
