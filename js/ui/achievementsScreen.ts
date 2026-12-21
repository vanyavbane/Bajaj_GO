/* =========================================================================
 * UI: ДОСТИЖЕНИЯ
 * -------------------------------------------------------------------------
 * Сетка достижений с уровнями I–V и прогрессом до следующего.
 * ========================================================================= */
import { chip, page } from '@bajajgo/design';
import { runDistance } from '../engine/economy/money.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';
import { ACHIEVEMENT_DEFS, ACHIEVEMENT_THRESHOLDS } from '../achievements.js';
import type { AchievementDef } from '../achievements.js';
import { getPlayerStats } from '../playerStats.js';
import { renderMainMenu } from './mainMenu.js';

const $ = G.$;

interface AchievementProgressItem {
  id: string;
  value?: number;
  level?: number;
  unlocked?: boolean;
}

export function achievementRoman(level: number): string {
  return ['—', 'I', 'II', 'III', 'IV', 'V'][Math.max(0, Math.min(5, level))] || '—';
}

function achievementValueText(def: AchievementDef, value: number): string {
  const v = Number(value) || 0;
  if (def.unit === 'm') return runDistance(v / 1000);
  if (def.unit === 'kmh') return `${Math.round(v)} км/ч`;
  return `${Math.floor(v)}`;
}

export function renderAchievements(): void {
  G.currentScreen = 'achievements';

  const stats = getPlayerStats();
  const progress: AchievementProgressItem[] = Array.isArray(stats.achievements) ? stats.achievements : [];
  const byId = new Map<string, AchievementProgressItem>(progress.map((p) => [p.id, p]));

  const tiles = ACHIEVEMENT_DEFS.map((def) => {
    const p = byId.get(def.id) || { id: def.id, value: 0, level: 0, unlocked: false };
    const thresholds = ACHIEVEMENT_THRESHOLDS[def.id] || [];
    const level = def.type === 'boolean' ? (p.unlocked ? 1 : 0) : Math.max(0, Math.min(5, p.level || 0));
    const stateClass =
      def.type === 'boolean'
        ? p.unlocked
          ? 'is-done'
          : 'is-locked'
        : level >= 5
          ? 'is-done'
          : level > 0
            ? 'is-progress'
            : 'is-locked';

    let progressHtml = '';
    if (def.type === 'boolean') {
      progressHtml = `<div class="ach-state">${p.unlocked ? 'Открыто' : 'Не открыто'}</div>`;
    } else {
      const cur = Number(p.value) || 0;
      const next = (level < 5 ? thresholds[level] : thresholds[4]) ?? 1;
      const prev = level > 0 ? (thresholds[level - 1] ?? 0) : 0;
      const pct = level >= 5 ? 100 : Math.max(0, Math.min(100, ((cur - prev) / Math.max(1, next - prev)) * 100));
      const levelText = achievementRoman(level);
      const valueText =
        level >= 5
          ? `${achievementValueText(def, cur)} · макс.`
          : `${achievementValueText(def, cur)} / ${achievementValueText(def, next)}`;
      // Уровень — только когда он есть: «Уровень —» на каждой плитке ничего не говорит.
      progressHtml = `
        ${level > 0 ? `<div class="ach-level">Уровень ${levelText}</div>` : ''}
        <div class="ach-bar"><span style="width:${pct.toFixed(1)}%"></span></div>
        <div class="ach-value">${valueText}</div>`;
    }

    return `
      <article class="ach-tile ${stateClass}">
        <div class="ach-icon" aria-hidden="true">${def.icon}</div>
        <div class="ach-body">
          <h3 class="ach-title">${def.title}</h3>
          <p class="ach-desc">${def.description}</p>
          ${progressHtml}
        </div>
      </article>`;
  }).join('');

  const open = progress.filter((p) => (Number(p.level) || 0) > 0).length;
  showScreen(
    'page',
    page({
      title: 'Достижения',
      backId: 'ach-back',
      aside: chip({ label: 'Открыто', value: `${open} / ${ACHIEVEMENT_DEFS.length}` }),
      body: `<div class="ach-grid">${tiles}</div>`,
    })
  );

  $('ach-back').addEventListener('click', renderMainMenu);
}
