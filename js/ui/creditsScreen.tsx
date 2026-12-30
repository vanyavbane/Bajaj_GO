/* =========================================================================
 * UI: РАЗРАБОТЧИКИ (CREDITS) — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Пилотный экран на React 19 + Tailwind v4 + shadcn/ui в стиле BF3.
 * Все участники разработки: люди и ИИ-соавторы
 * (Antigravity / Gemini, Claude, ChatGPT, Big Pickle / OpenCode, DeepSeek, Qwen 3.5 / 4).
 * ========================================================================= */
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { t } from '../i18n/index.js';
import type { Key } from '../i18n/types.js';
import { registerScreenRedraw, showReactPage } from './screen.js';

type BadgeTone = 'default' | 'warm' | 'warn' | 'good';

interface CreditEntry {
  icon: string;
  name: string;
  role: Key;
  badge: Key;
  tone: BadgeTone;
}

const HUMANS: readonly CreditEntry[] = [
  {
    icon: '🏍️',
    name: 'impressa',
    role: 'creditsImpressaRole',
    badge: 'creditsTagHuman',
    tone: 'good',
  },
  {
    icon: '🛠️',
    name: 'vanyavbane',
    role: 'creditsVanyaRole',
    badge: 'creditsTagHuman',
    tone: 'good',
  },
  {
    icon: '📣',
    name: 'slidercrank',
    role: 'creditsSlidercrankRole',
    badge: 'creditsTagHuman',
    tone: 'good',
  },
];

const AI_CONTRIBUTORS: readonly CreditEntry[] = [
  {
    icon: '✨',
    name: 'Antigravity (Gemini)',
    role: 'creditsAntigravityRole',
    badge: 'creditsTagAi',
    tone: 'warm',
  },
  {
    icon: '🧠',
    name: 'Claude (Opus 5.5 / 5.6)',
    role: 'creditsClaudeRole',
    badge: 'creditsTagAi',
    tone: 'warm',
  },
  {
    icon: '🤖',
    name: 'ChatGPT (GPT-6)',
    role: 'creditsChatGPT6Role',
    badge: 'creditsTagAi',
    tone: 'warm',
  },
  {
    icon: '🥒',
    name: 'Big Pickle (OpenCode)',
    role: 'creditsBigPickleRole',
    badge: 'creditsTagAi',
    tone: 'warm',
  },
  {
    icon: '🧭',
    name: 'DeepSeek',
    role: 'creditsDeepSeekRole',
    badge: 'creditsTagAi',
    tone: 'default',
  },
  {
    icon: '🧪',
    name: 'Qwen 3.5',
    role: 'creditsQwenRole',
    badge: 'creditsTagQuarantine',
    tone: 'warn',
  },
  {
    icon: '🎬',
    name: 'Qwen 4',
    role: 'creditsQwen4Role',
    badge: 'creditsTagAi',
    tone: 'warm',
  },
];

function CreditCard({ entry }: { entry: CreditEntry }) {
  return (
    <Card
      className={cn(
        'credits-card flex min-w-0 gap-3.5 p-4 transition-colors hover:border-border-strong',
        entry.tone === 'warn' && 'border-signal-line bg-signal-dim'
      )}
    >
      <div
        className="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-xl leading-none"
        aria-hidden="true"
      >
        {entry.icon}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-sm font-semibold tracking-tight text-foreground">{entry.name}</h3>
          <Badge variant={entry.tone}>{t(entry.badge)}</Badge>
        </div>
        <p className="m-0 text-xs leading-relaxed text-muted-foreground">{t(entry.role)}</p>
      </div>
    </Card>
  );
}

function CreditsView() {
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-semibold tracking-tight text-muted-foreground">{t('creditsHumans')}</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
          {HUMANS.map((entry) => (
            <CreditCard key={entry.name} entry={entry} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-semibold tracking-tight text-muted-foreground">{t('creditsAi')}</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
          {AI_CONTRIBUTORS.map((entry) => (
            <CreditCard key={entry.name} entry={entry} />
          ))}
        </div>
      </section>

      <p className="m-0 rounded-xl border border-border bg-muted/70 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        {t('creditsFooterNote')}
      </p>
    </div>
  );
}

export function renderCredits(onBack: () => void): void {
  registerScreenRedraw(() => renderCredits(onBack));
  const total = HUMANS.length + AI_CONTRIBUTORS.length;
  showReactPage('credits', {
    title: t('creditsTitle'),
    onBack,
    aside: <StatChip label={t('creditsTeam')} value={String(total)} />,
    body: <CreditsView />,
  });
}
