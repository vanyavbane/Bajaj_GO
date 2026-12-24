/** Окно аварии: итоги заезда с графиками, «Играть снова» и выход в меню. */

import { button, sheet, stats, trends } from '@bajajgo/design';
import { biomeDominant } from '../biomeState.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import type { RunCounters } from '../engine/ride/runHistory.js';
import { BIOMES, biomeRewardMultiplier } from '../engine/world/biomes.js';
import { type Key, t } from '../i18n/index.js';
import { biomeTitle, difficultyTier } from '../i18n/world.js';
import { runTimeline } from '../runStats.js';
import { G } from '../state.js';
import { renderMainMenu } from './mainMenu.js';
import { startGame } from './run.js';
import { onRunCrash } from './runEnd.js';
import { enterScreen, showScreen } from './screen.js';

export function initCrashScreen(): void {
  onRunCrash({ enter: () => enterScreen('crash', renderMainMenu), show: showResults });
}

function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const TRENDS: { id: keyof RunCounters; icon: string; label: Key; text: (value: number) => string }[] = [
  { id: 'distanceKm', icon: 'signpost-2', label: 'crashDistance', text: runDistance },
  { id: 'jumps', icon: 'rocket-takeoff', label: 'crashJumps', text: String },
  { id: 'combos', icon: 'lightning-charge', label: 'crashCombos', text: String },
  { id: 'chirks', icon: 'arrow-left-right', label: 'crashChirks', text: String },
];

/** Итоги заезда. `scrub` — момент под пальцем на графике (0…1): все четыре показывают его. */
function showResults(earned: number, scrub: number | null = null): void {
  const { seconds, points } = runTimeline();
  const last = points.length - 1;
  const index = scrub === null ? last : Math.round(scrub * last);
  const at = index / Math.max(1, last);
  const biome = BIOMES[biomeDominant] ?? BIOMES[0];
  const mult = biomeRewardMultiplier(biome.difficulty);
  showScreen(
    'crash',
    'sheet',
    sheet({
      title: t('crashTitle'),
      kicker: `${biomeTitle(biome)} · ${biome.difficulty}% ${difficultyTier(biome.difficulty)} · ×${mult.toFixed(2)}`,
      icon: 'exclamation-triangle-fill',
      tone: 'danger',
      body: [
        trends({
          items: TRENDS.map(({ id, icon, label, text }) => ({
            icon,
            label: t(label),
            value: text(points[index][id]),
            points: points.map((p) => p[id]),
          })),
          from: '0:00',
          to: clock(scrub === null ? seconds : at * seconds),
          at: scrub === null ? null : at,
          onScrub: (next) => showResults(earned, next),
        }),
        stats([
          { label: t('crashEarned'), value: `+${rubles(earned)}`, tone: 'gold' },
          { label: t('balance'), value: rubles(G.bankPoints) },
        ]),
      ],
      actions: [
        button({
          id: 'crash-restart',
          variant: 'primary',
          icon: 'play-fill',
          label: t('playAgain'),
          onClick: startGame,
        }),
        button({ label: t('mainMenu'), onClick: renderMainMenu }),
      ],
    }),
    { tone: 'danger', live: true, onBack: renderMainMenu }
  );
}
