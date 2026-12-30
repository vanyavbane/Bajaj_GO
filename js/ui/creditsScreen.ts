/* =========================================================================
 * UI: РАЗРАБОТЧИКИ (CREDITS)
 * -------------------------------------------------------------------------
 * Страница со всеми участниками разработки: люди и ИИ-соавторы
 * (Antigravity / Gemini, Claude, Big Pickle / OpenCode, DeepSeek, Qwen 3.5 / 4).
 * ========================================================================= */
import { chip, type Html, html, note, tag } from '@bajajgo/design';
import { t } from '../i18n/index.js';
import type { Key } from '../i18n/types.js';
import { registerScreenRedraw, showPage } from './screen.js';

type BadgeTone = 'plain' | 'warm' | 'warn' | 'good';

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
    tone: 'plain',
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

function creditCard(entry: CreditEntry): Html {
  return html`
    <article class="credits-card ${entry.tone === 'warn' ? 'is-unknown' : ''}">
      <div class="credits-icon" aria-hidden="true">${entry.icon}</div>
      <div class="credits-body">
        <div class="credits-head">
          <h3 class="credits-name">${entry.name}</h3>
          ${tag(t(entry.badge), entry.tone)}
        </div>
        <p class="credits-role">${t(entry.role)}</p>
      </div>
    </article>`;
}

export function renderCredits(onBack: () => void): void {
  registerScreenRedraw(() => renderCredits(onBack));
  const total = HUMANS.length + AI_CONTRIBUTORS.length;
  const body = html`
    <div class="credits-wrap">
      <section class="credits-section">
        <h2 class="credits-heading">${t('creditsHumans')}</h2>
        <div class="credits-grid">${HUMANS.map(creditCard)}</div>
      </section>
      <section class="credits-section">
        <h2 class="credits-heading">${t('creditsAi')}</h2>
        <div class="credits-grid">${AI_CONTRIBUTORS.map(creditCard)}</div>
      </section>
      ${note(t('creditsFooterNote'))}
    </div>`;

  showPage('credits', {
    title: t('creditsTitle'),
    onBack,
    aside: chip({ label: t('creditsTeam'), value: String(total) }),
    body,
  });
}
