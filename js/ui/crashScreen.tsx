/** Окно аварии: итоги заезда с графиками на React + shadcn/ui. */
import * as SliderPrimitive from '@radix-ui/react-slider';
import { AlertTriangle, ArrowLeftRight, Home, Play, Rocket, Signpost, Zap } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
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
import { enterScreen, showReactSheet } from './screen.js';

export function initCrashScreen(): void {
  onRunCrash({ enter: () => enterScreen('crash', renderMainMenu), show: showResults });
}

function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface TrendSpec {
  id: keyof RunCounters;
  icon: ReactNode;
  label: Key;
  text: (value: number) => string;
}

const TRENDS: readonly TrendSpec[] = [
  { id: 'distanceKm', icon: <Signpost className="size-3.5" />, label: 'crashDistance', text: runDistance },
  { id: 'jumps', icon: <Rocket className="size-3.5" />, label: 'crashJumps', text: String },
  { id: 'combos', icon: <Zap className="size-3.5" />, label: 'crashCombos', text: String },
  { id: 'chirks', icon: <ArrowLeftRight className="size-3.5" />, label: 'crashChirks', text: String },
];

function Sparkline({ values, at }: { values: readonly number[]; at: number }) {
  const max = Math.max(1e-6, ...values);
  const last = Math.max(1, values.length - 1);
  const pts = values
    .map((v, i) => {
      const x = (i / last) * 100;
      const y = 26 - (v / max) * 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const curX = at * 100;
  return (
    <svg viewBox="0 0 100 28" className="h-7 w-full overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-foreground/75"
        points={pts}
      />
      <line x1={curX} y1={2} x2={curX} y2={26} stroke="currentColor" strokeWidth="1" className="text-signal" />
    </svg>
  );
}

function CrashBody({ earned }: { earned: number }) {
  const { seconds, points } = runTimeline();
  const last = Math.max(0, points.length - 1);
  const [scrub, setScrub] = useState(1);
  const index = Math.min(last, Math.round(scrub * last));
  const at = last > 0 ? index / last : 1;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        {TRENDS.map(({ id, icon, label, text }) => (
          <Card key={id} className="flex flex-col gap-1.5 p-3">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="truncate">{t(label)}</span>
              {icon}
            </div>
            <div className="font-mono text-base font-semibold tabular-nums text-foreground">
              {text(points[index][id])}
            </div>
            <Sparkline values={points.map((p) => p[id])} at={at} />
          </Card>
        ))}
      </div>

      {last > 0 ? (
        <div className="flex flex-col gap-1.5">
          <SliderPrimitive.Root
            min={0}
            max={1}
            step={0.01}
            value={[scrub]}
            onValueChange={([v]) => {
              if (v !== undefined) setScrub(v);
            }}
            className="relative flex h-5 w-full touch-none select-none items-center"
          >
            <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-secondary">
              <SliderPrimitive.Range className="absolute h-full bg-primary" />
            </SliderPrimitive.Track>
            <SliderPrimitive.Thumb className="block size-3.5 cursor-pointer rounded-full bg-primary shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </SliderPrimitive.Root>
          <div className="flex justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
            <span>0:00</span>
            <span>{clock(at * seconds)}</span>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-signal-line/60 bg-signal-dim px-3.5 py-3">
          <div className="text-xs text-muted-foreground">{t('crashEarned')}</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-signal">+{rubles(earned)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card/85 px-3.5 py-3">
          <div className="text-xs text-muted-foreground">{t('balance')}</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-foreground">
            {rubles(G.bankPoints)}
          </div>
        </div>
      </div>
    </>
  );
}

function showResults(earned: number): void {
  const biome = BIOMES[biomeDominant] ?? BIOMES[0];
  const mult = biomeRewardMultiplier(biome.difficulty);
  showReactSheet(
    'crash',
    {
      title: t('crashTitle'),
      kicker: `${biomeTitle(biome)} · ${biome.difficulty}% ${difficultyTier(biome.difficulty)} · ×${mult.toFixed(2)}`,
      icon: <AlertTriangle className="size-5" />,
      tone: 'danger',
      body: <CrashBody earned={earned} />,
      actions: (
        <>
          <Button id="crash-restart" variant="default" size="lg" className="w-full" onClick={startGame}>
            <Play className="fill-current" />
            <span>{t('playAgain')}</span>
          </Button>
          <Button variant="secondary" className="w-full" onClick={renderMainMenu}>
            <Home />
            <span>{t('mainMenu')}</span>
          </Button>
        </>
      ),
    },
    { tone: 'danger', live: true, onBack: renderMainMenu }
  );
}
