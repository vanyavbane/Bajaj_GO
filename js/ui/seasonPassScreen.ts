/* =========================================================================
 * UI: СЕЗОННЫЙ ПРОПУСК
 * -------------------------------------------------------------------------
 * 21 уровень за пробег сезона, сетка наград месяца и прогресс до
 * следующего. Достигнутые награды нужно забрать вручную нажатием.
 * ========================================================================= */
import { chip, icon, page, tag } from '@bajajgo/design';
import { meters, rubles } from '../engine/economy/money.js';
import { stickerDataUrl } from '../customization/index.js';
import { SEASON_PASS_LEVELS, SEASON_PASS_LEVEL_DISTANCES } from '../seasonPass.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';

const $ = G.$;

type SeasonRewardItem =
  | { kind: 'money'; amount: number }
  | { kind: 'tuning' }
  | { kind: 'tow' }
  | { kind: 'sticker'; id: string; name: string };

interface SeasonRewardRow {
  level: number;
  claimed?: boolean;
  items: SeasonRewardItem[];
}

interface SeasonPassView {
  level: number;
  nextLevel: number | null;
  progressM: number;
  levelNeedM: number;
  progressPct: number;
  resetLabel: string;
  freeTuningTokens: number;
  towTokens: number;
  rewards: SeasonRewardRow[];
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Одна награда уровня: наклейка, деньги, тюнинг или жетон эвакуатора. */
function rewardItem(item: SeasonRewardItem): string {
  if (item.kind === 'money') {
    return `<span class="sp-reward is-money">
      <span class="sp-reward-ico" aria-hidden="true">₽</span>
      <span class="sp-reward-body"><b>${rubles(item.amount)}</b><small>деньги</small></span>
    </span>`;
  }
  if (item.kind === 'tuning') {
    return `<span class="sp-reward is-tuning">
      <span class="sp-reward-ico" aria-hidden="true">${icon('wrench')}</span>
      <span class="sp-reward-body"><b>Тюнинг</b><small>бесплатно</small></span>
    </span>`;
  }
  if (item.kind === 'tow') {
    return `<span class="sp-reward is-tow">
      <span class="sp-reward-ico" aria-hidden="true">${icon('truck-front')}</span>
      <span class="sp-reward-body"><b>Жетон эвакуатора</b><small>бесплатный вызов</small></span>
    </span>`;
  }
  const src = stickerDataUrl(item.id, 64);
  return `<span class="sp-reward is-sticker">
    ${src ? `<img src="${src}" alt="">` : ''}
    <span class="sp-reward-body"><b>${esc(item.name)}</b><small>наклейка</small></span>
  </span>`;
}

export function renderSeasonPass(): void {
  G.currentScreen = 'seasonPass';
  G.leaveSeasonPass = G.renderMainMenu;

  const data: SeasonPassView | null = G.getSeasonPass ? G.getSeasonPass() : null;
  if (!data) {
    showScreen('page', page({
      title: 'Сезонный пропуск',
      crumb: 'Сезон',
      backId: 'season-back',
      body: '<p class="sp-empty">Сезонный пропуск пока недоступен.</p>',
    }));
    $('season-back').addEventListener('click', G.renderMainMenu);
    return;
  }

  const pct = data.progressPct;
  const nextLevel = data.nextLevel;
  const nextText = nextLevel == null
    ? 'Максимальный уровень'
    : `${meters(data.progressM)} / ${meters(data.levelNeedM)}`;
  const leftLabel = String(data.level);
  const rightLabel = nextLevel == null ? 'MAX' : String(nextLevel);

  const bonuses: string[] = [];
  if (data.freeTuningTokens > 0) {
    bonuses.push(`<span class="sp-bonus">${tag('Тюнинг', 'good')} бесплатных: <b>${data.freeTuningTokens}</b></span>`);
  }
  if (data.towTokens > 0) {
    bonuses.push(`<span class="sp-bonus">${tag('Эвакуатор', 'good')} жетонов: <b>${data.towTokens}</b></span>`);
  }
  const tokenText = bonuses.join('');

  const cards = data.rewards.map((reward) => {
    const reached = data.level >= reward.level;
    const claimed = !!reward.claimed;
    const claimable = reached && !claimed;
    const stateClass = claimed ? 'is-done' : (claimable ? 'is-ready' : 'is-locked');
    const status = claimed
      ? 'Получено'
      : claimable
        ? 'Забрать'
        : meters(SEASON_PASS_LEVEL_DISTANCES[reward.level - 1] || 0);
    const items = reward.items.map(rewardItem).join('');
    const attrs = claimable
      ? ` role="button" tabindex="0" data-claim-level="${reward.level}" title="Нажмите, чтобы забрать награду"`
      : '';
    return `<article class="sp-level ${stateClass}"${attrs}>
      <header class="sp-level-head">
        <span class="sp-level-num">Уровень ${reward.level}</span>
        <span class="sp-level-status">${status}</span>
      </header>
      <div class="sp-level-rewards">${items}</div>
    </article>`;
  }).join('');

  showScreen('page', page({
    title: 'Сезонный пропуск',
    crumb: 'Сезон',
    backId: 'season-back',
    aside: chip({ label: 'Уровень', value: `${data.level} / ${SEASON_PASS_LEVELS}` }),
    body: `<section class="sp-hero">
      <div class="sp-hero-main">
        <p class="ds-kicker">Пробег сезона</p>
        <div class="sp-hero-level"><b>${data.level}</b><span>из ${SEASON_PASS_LEVELS}</span></div>
        <p class="sp-hero-dist">${nextText}</p>
        <div class="sp-track" aria-label="Прогресс уровня">
          <span class="sp-track-edge">${leftLabel}</span>
          <div class="sp-bar"><span style="width:${pct.toFixed(1)}%"></span></div>
          <span class="sp-track-edge">${rightLabel}</span>
        </div>
        <div class="sp-hero-foot">
          <span>Сброс: <b>${esc(data.resetLabel)}</b></span>
          ${tokenText}
        </div>
      </div>
      <p class="sp-note">Нажмите на награду, чтобы забрать её. Каждый уровень набирается
        отдельно с нуля. Наклейки, бесплатный тюнинг и жетоны эвакуатора остаются
        навсегда, даже после месячного сброса.</p>
    </section>
    <div class="sp-grid">${cards}</div>`,
  }));

  $('season-back').addEventListener('click', G.renderMainMenu);

  // Ручной сбор награды по нажатию на уровень.
  const claimLevel = (level: number): void => {
    if (!G.claimSeasonReward) return;
    const ok = G.claimSeasonReward(level);
    if (ok) renderSeasonPass();
  };
  document.querySelectorAll('[data-claim-level]').forEach((el) => {
    const level = Number(el.getAttribute('data-claim-level'));
    if (!Number.isFinite(level)) return;
    el.addEventListener('click', () => claimLevel(level));
    el.addEventListener('keydown', (e) => {
      const key = (e as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ') {
        e.preventDefault();
        claimLevel(level);
      }
    });
  });
}
