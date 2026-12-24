/* =========================================================================
 * UI: ДОСТИЖЕНИЯ
 * -------------------------------------------------------------------------
 * Сетка достижений с уровнями I–V и прогрессом до следующего.
 * ========================================================================= */
import { type Html, chip, html } from '@bajajgo/design';
import { runDistance } from '../engine/economy/money.js';
import { ACHIEVEMENTS, type Achievement } from '../engine/progress/achievements.js';
import { ACHIEVEMENT_KEYS } from '../i18n/achievementKeys.js';
import { t } from '../i18n/index.js';
import { levelOf, openAchievements, playerStats } from '../playerStats.js';
import { registerScreenRedraw, showPage } from './screen.js';

export const achievementRoman = (level: number): string => ['—', 'I', 'II', 'III', 'IV', 'V'][level];

function valueText({ unit }: Achievement, value: number): string {
  if (unit === 'm') return runDistance(value / 1000);
  if (unit === 'kmh') return `${Math.round(value)} ${t('hudSpeedUnit')}`;
  return `${Math.floor(value)}`;
}

/** Уровень, полоска до следующего и числа. */
function progress(def: Achievement, level: number): Html {
  const { levels } = def;
  if (levels.length === 1) return html`<div class="ach-state">${level ? t('opened') : t('notOpened')}</div>`;
  const value = def.value(playerStats);
  const done = level === levels.length;
  const from = levels[level - 1] ?? 0;
  const pct = done ? 100 : ((value - from) / (levels[level] - from)) * 100;
  const text = done
    ? `${valueText(def, value)} · ${t('achMax')}`
    : `${valueText(def, value)} / ${valueText(def, levels[level])}`;
  // Уровень — только когда он есть: «Уровень —» на каждой плитке ничего не говорит.
  return html`
    ${level > 0 ? html`<div class="ach-level">${t('levelRoman', { roman: achievementRoman(level) })}</div>` : ''}
    <div class="ach-bar"><span style="width:${pct.toFixed(1)}%"></span></div>
    <div class="ach-value">${text}</div>`;
}

export function renderAchievements(onBack: () => void): void {
  registerScreenRedraw(() => renderAchievements(onBack));
  const tiles = ACHIEVEMENTS.map((def) => {
    const level = levelOf(def.id);
    const state = level === def.levels.length ? 'is-done' : level > 0 ? 'is-progress' : 'is-locked';
    const keys = ACHIEVEMENT_KEYS[def.id];
    return html`
      <article class="ach-tile ${state}">
        <div class="ach-icon" aria-hidden="true">${def.icon}</div>
        <div class="ach-body">
          <h3 class="ach-title">${keys ? t(keys.title) : def.title}</h3>
          <p class="ach-desc">${keys ? t(keys.description) : def.description}</p>
          ${progress(def, level)}
        </div>
      </article>`;
  });
  showPage('achievements', {
    title: t('achTitle'),
    onBack,
    aside: chip({ label: t('achOpened'), value: `${openAchievements()} / ${ACHIEVEMENTS.length}` }),
    body: html`<div class="ach-grid">${tiles}</div>`,
  });
}
