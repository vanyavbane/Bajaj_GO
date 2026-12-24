/** Окно аварии: итоги заезда с графиками, «Играть снова» и выход в меню. */
import { button, sheet, stats, trends } from '@bajajgo/design';
import { biomeDominant } from '../biomeState.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { BIOMES, biomeRewardMultiplier } from '../engine/world/biomes.js';
import { biomeTitle, difficultyTier } from '../i18n/world.js';
import type { RunCounters } from '../engine/ride/runHistory.js';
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

const TRENDS: { id: keyof RunCounters; icon: string; label: string; text: (value: number) => string }[] = [
  { id: 'distanceKm', icon: 'signpost-2', label: 'Дистанция', text: runDistance },
  { id: 'jumps', icon: 'rocket-takeoff', label: 'Прыжки', text: String },
  { id: 'combos', icon: 'lightning-charge', label: 'Комбо', text: String },
  { id: 'chirks', icon: 'arrow-left-right', label: 'Чирки', text: String },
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
      title: 'Авария',
      kicker: `${biomeTitle(biome)} · ${biome.difficulty}% ${difficultyTier(biome.difficulty)} · ×${mult.toFixed(2)}`,
      icon: 'exclamation-triangle-fill',
      tone: 'danger',
      body: [
        trends({
          items: TRENDS.map((t) => ({
            icon: t.icon,
            label: t.label,
            value: t.text(points[index][t.id]),
            points: points.map((p) => p[t.id]),
          })),
          from: '0:00',
          to: clock(scrub === null ? seconds : at * seconds),
          at: scrub === null ? null : at,
          onScrub: (next) => showResults(earned, next),
        }),
        stats([
          { label: 'Заработано', value: `+${rubles(earned)}`, tone: 'gold' },
          { label: 'Баланс', value: rubles(G.bankPoints) },
        ]),
      ],
      actions: [
        button({
          id: 'crash-restart',
          variant: 'primary',
          icon: 'play-fill',
          label: 'Играть снова',
          onClick: startGame,
        }),
        button({ label: 'В главное меню', onClick: renderMainMenu }),
      ],
    }),
    { tone: 'danger', live: true, onBack: renderMainMenu }
  );
}
