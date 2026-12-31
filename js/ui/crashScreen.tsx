/** Окно аварии: полётная шкала каличности и итоги заезда на React + shadcn/ui. */
import * as SliderPrimitive from '@radix-ui/react-slider';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Cross,
  Home,
  Play,
  Rocket,
  Send,
  Signpost,
  Zap,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { biomeDominant } from '../biomeState.js';
import { crash } from '../crash/state.js';
import { MEDKIT_PRICE } from '../economy/catalog.js';
import { rubles, runDistance, shortfall } from '../engine/economy/money.js';
import { canCallAmbulance, INJURY } from '../engine/ride/injury.js';
import type { RunCounters } from '../engine/ride/runHistory.js';
import { BIOMES, biomeRewardMultiplier } from '../engine/world/biomes.js';
import { type Key, t } from '../i18n/index.js';
import { biomeTitle, difficultyTier } from '../i18n/world.js';
import { runTimeline } from '../runStats.js';
import { G } from '../state.js';
import { renderMainMenu } from './mainMenu.js';
import { startGame } from './run.js';
import { onRunCrash, resumeAfterAmbulance } from './runEnd.js';
import { showReactMain, showReactSheet } from './screen.js';

const TELEGRAM_GROUP_URL = 'https://t.me/bajaj_go_play';

export function initCrashScreen(): void {
  onRunCrash({ enter: showFlightControls, show: showResults });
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

function injurySummary(injury: number): { pct: number; survivable: boolean; text: string } {
  const pct = Math.min(INJURY.MAX, Math.round(injury));
  const survivable = canCallAmbulance(injury);
  return { pct, survivable, text: `${pct}%${survivable ? '' : ` · ${t('crashWrecked')}`}` };
}

function RestartMenuButtons({ primary = false, size }: { primary?: boolean; size?: 'sm' | 'lg' }) {
  return (
    <div className="grid w-full grid-cols-2 gap-2">
      <Button
        id="crash-restart"
        variant={primary ? 'default' : 'secondary'}
        size={size}
        className="w-full"
        onClick={startGame}
      >
        <Play className="fill-current" />
        <span>{t('playAgain')}</span>
      </Button>
      <Button variant="secondary" size={size} className="w-full" onClick={renderMainMenu}>
        <Home />
        <span>{t('mainMenu')}</span>
      </Button>
    </div>
  );
}

/** Компактная нижняя панель во время 3-секундного полёта: шкала каличности + мгновенный рестарт/меню. */
function CrashFlightOverlay() {
  const [snap, setSnap] = useState(() => ({ injury: crash.injury, left: crash.evalLeftS }));

  useEffect(() => {
    let raf = 0;
    const tick = (): void => {
      setSnap({ injury: crash.injury, left: crash.evalLeftS });
      if (crash.phase === 'crash') raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const { pct, survivable, text } = injurySummary(snap.injury);
  const barColor = !survivable ? 'bg-destructive' : pct >= 70 ? 'bg-signal' : 'bg-ok';

  return (
    <div
      data-crash-flight=""
      className="pointer-events-none box-border flex h-full w-full items-end justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2.5 rounded-2xl border border-border/80 bg-background/88 p-3 text-foreground shadow-2xl backdrop-blur-md">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Activity className={!survivable ? 'size-3.5 text-destructive' : 'size-3.5 text-signal'} />
              <span>{t('crashInjury')}</span>
              <span
                className={
                  !survivable
                    ? 'font-mono font-bold tabular-nums text-destructive'
                    : 'font-mono font-semibold tabular-nums text-foreground'
                }
              >
                {text}
              </span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {snap.left.toFixed(1)} {t('unitSec')}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div className={`h-full transition-[width] duration-75 ${barColor}`} style={{ width: `${pct}%` }} />
          </div>
        </div>

        <RestartMenuButtons primary size="sm" />
      </div>
    </div>
  );
}

function showFlightControls(): void {
  showReactMain('crash', <CrashFlightOverlay />, { live: true, onBack: renderMainMenu });
}

function Sparkline({ values, at }: { values: readonly number[]; at: number }) {
  const max = Math.max(1e-6, ...values);
  const src = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const last = src.length - 1;
  const coords = src.map((v, i) => {
    const x = (i / last) * 100;
    const y = 26 - (v / max) * 23;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const pts = coords.join(' ');
  const area = `0,27 ${pts} 100,27`;
  const curX = Math.max(0.5, Math.min(99.5, at * 100));
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="block h-7 w-full" aria-hidden="true">
      <polygon fill="currentColor" className="text-foreground/10" points={area} />
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className="text-foreground/80"
        points={pts}
      />
      <line
        x1={curX}
        y1={1}
        x2={curX}
        y2={27}
        stroke="currentColor"
        strokeWidth="1.25"
        vectorEffect="non-scaling-stroke"
        className="text-signal"
      />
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
    <div data-crash-body="" className="flex flex-col gap-2.5">
      <div data-crash-trends="" className="grid grid-cols-2 gap-2">
        {TRENDS.map(({ id, icon, label, text }) => (
          <Card key={id} className="flex min-w-0 flex-col gap-1 p-2.5">
            <div className="flex items-center justify-between gap-1.5 text-[11px] leading-none text-muted-foreground">
              <span className="truncate">{t(label)}</span>
              <span className="shrink-0">{icon}</span>
            </div>
            <div className="font-mono text-sm font-semibold leading-tight tabular-nums text-foreground">
              {text(points[index][id])}
            </div>
            <Sparkline values={points.map((p) => p[id])} at={at} />
          </Card>
        ))}
      </div>

      {last > 0 ? (
        <div className="flex items-center gap-2.5">
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">0:00</span>
          <SliderPrimitive.Root
            min={0}
            max={1}
            step={0.01}
            value={[scrub]}
            onValueChange={([v]) => {
              if (v !== undefined) setScrub(v);
            }}
            className="relative flex h-4 flex-1 touch-none select-none items-center"
          >
            <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-secondary">
              <SliderPrimitive.Range className="absolute h-full bg-primary" />
            </SliderPrimitive.Track>
            <SliderPrimitive.Thumb className="block size-3.5 cursor-pointer rounded-full bg-primary shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </SliderPrimitive.Root>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
            {clock(at * seconds)}
          </span>
        </div>
      ) : null}

      <div data-crash-bottom="" className="flex flex-col gap-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col justify-center rounded-xl border border-signal-line/60 bg-signal-dim px-3 py-2">
            <div className="text-[11px] leading-tight text-muted-foreground">{t('crashEarned')}</div>
            <div className="mt-0.5 font-mono text-base font-semibold leading-tight tabular-nums text-signal">
              +{rubles(earned)}
            </div>
          </div>
          <div className="flex flex-col justify-center rounded-xl border border-border bg-card/85 px-3 py-2">
            <div className="text-[11px] leading-tight text-muted-foreground">{t('balance')}</div>
            <div className="mt-0.5 font-mono text-base font-semibold leading-tight tabular-nums text-foreground">
              {rubles(G.bankPoints)}
            </div>
          </div>
        </div>

        <a
          id="crash-telegram"
          href={TELEGRAM_GROUP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative flex shrink-0 items-center gap-3 overflow-hidden rounded-2xl border border-white/35 bg-gradient-to-r from-sky-500 via-blue-500 to-cyan-400 px-3.5 py-2.5 text-white no-underline shadow-[0_12px_30px_-6px_rgba(14,165,233,0.75)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.015] hover:shadow-[0_16px_38px_-6px_rgba(56,189,248,0.9)] hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span
            aria-hidden="true"
            className="tg-cta-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent"
          />
          <span
            aria-hidden="true"
            className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-white/20 text-white ring-1 ring-white/35 backdrop-blur-sm transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-6"
          >
            <Send className="size-4 fill-current" />
          </span>
          <span className="relative flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.12em] text-white/95 uppercase">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
                <span className="relative inline-flex size-2 rounded-full bg-white" />
              </span>
              <span>{t('crashTgBadge')}</span>
            </span>
            <span className="truncate text-sm font-bold leading-tight text-white drop-shadow-xs">
              {t('crashTgTitle')}
            </span>
            <span data-crash-tg-sub="" className="text-[11px] font-medium leading-tight text-white/90">
              {t('crashTgSub')}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="relative grid size-7 shrink-0 place-items-center rounded-full bg-white text-sky-600 shadow-sm transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          >
            <ArrowUpRight className="size-4 stroke-[2.5]" />
          </span>
        </a>
      </div>
    </div>
  );
}

function showResults(earned: number): void {
  const biome = BIOMES[biomeDominant] ?? BIOMES[0];
  const mult = biomeRewardMultiplier(biome.difficulty);
  const { survivable, text } = injurySummary(crash.injury);
  const canPay = G.bankPoints >= MEDKIT_PRICE;
  const missing = shortfall(MEDKIT_PRICE, G.bankPoints);

  showReactSheet(
    'crash',
    {
      title: t('crashTitle'),
      kicker: `${biomeTitle(biome)} · ${biome.difficulty}% ${difficultyTier(biome.difficulty)} · ×${mult.toFixed(2)}`,
      icon: <AlertTriangle className="size-5" />,
      aside: (
        <Badge variant={survivable ? 'warm' : 'warn'}>
          {t('crashInjury')} {text}
        </Badge>
      ),
      tone: 'danger',
      body: <CrashBody earned={earned} />,
      actions: survivable ? (
        <>
          <Button
            id="crash-ambulance"
            variant="default"
            size="lg"
            className="w-full"
            disabled={!canPay}
            title={!canPay ? t('notEnough', { amount: rubles(missing) }) : undefined}
            onClick={() => {
              resumeAfterAmbulance();
            }}
          >
            <Cross />
            <span>
              {canPay
                ? t('accAmbulance', { price: MEDKIT_PRICE })
                : `${t('accAmbulance', { price: MEDKIT_PRICE })} (${t('notEnough', { amount: rubles(missing) })})`}
            </span>
          </Button>
          <RestartMenuButtons />
        </>
      ) : (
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
