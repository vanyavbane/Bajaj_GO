/* =========================================================================
 * UI: СЕЗОННЫЙ ПРОПУСК
 * -------------------------------------------------------------------------
 * 21 уровень за пробег сезона, сетка наград месяца и прогресс до
 * следующего. Достигнутые награды нужно забрать вручную нажатием.
 * ========================================================================= */
import { type Html, chip, html, icon, nothing, page, tag } from '@bajajgo/design';
import { meters, rubles } from '../engine/economy/money.js';
import { stickerDataUrl } from '../customization/index.js';
import { SEASON_PASS_LEVELS, SEASON_PASS_LEVEL_DISTANCES, claimSeasonReward, getSeasonPass } from '../seasonPass.js';
import type { SeasonPassRewardItem } from '../game-state.d.ts';
import { G } from '../state.js';
import { showScreen } from './screen.js';
import { renderMainMenu } from './mainMenu.js';

/** Одна награда уровня: наклейка, деньги, тюнинг или жетон эвакуатора. */
function rewardItem(item: SeasonPassRewardItem): Html {
  if (item.kind === 'money') {
    return html`<span class="sp-reward is-money">
      <span class="sp-reward-ico" aria-hidden="true">₽</span>
      <span class="sp-reward-body"><b>${rubles(item.amount)}</b><small>деньги</small></span>
    </span>`;
  }
  if (item.kind === 'tuning') {
    return html`<span class="sp-reward is-tuning">
      <span class="sp-reward-ico" aria-hidden="true">${icon('wrench')}</span>
      <span class="sp-reward-body"><b>Тюнинг</b><small>бесплатно</small></span>
    </span>`;
  }
  if (item.kind === 'tow') {
    return html`<span class="sp-reward is-tow">
      <span class="sp-reward-ico" aria-hidden="true">${icon('truck-front')}</span>
      <span class="sp-reward-body"><b>Жетон эвакуатора</b><small>бесплатный вызов</small></span>
    </span>`;
  }
  const src = stickerDataUrl(item.id, 64);
  return html`<span class="sp-reward is-sticker">
    ${src ? html`<img src=${src} alt="" />` : ''}
    <span class="sp-reward-body"><b>${item.name}</b><small>наклейка</small></span>
  </span>`;
}

export function renderSeasonPass(): void {
  G.currentScreen = 'seasonPass';

  const data = getSeasonPass();

  const pct = data.progressPct;
  const nextLevel = data.nextLevel;
  const nextText =
    nextLevel == null ? 'Максимальный уровень' : `${meters(data.progressM)} / ${meters(data.levelNeedM)}`;
  const leftLabel = String(data.level);
  const rightLabel = nextLevel == null ? 'MAX' : String(nextLevel);

  const bonus = (label: string, unit: string, count: number): Html =>
    count > 0 ? html`<span class="sp-bonus">${tag(label, 'good')} ${unit}: <b>${count}</b></span>` : '';

  const cards = data.rewards.map((reward) => {
    const claimable = data.level >= reward.level && !reward.claimed;
    const claim = () => {
      if (claimSeasonReward(reward.level)) renderSeasonPass();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      claim();
    };
    const status = reward.claimed
      ? 'Получено'
      : claimable
        ? 'Забрать'
        : meters(SEASON_PASS_LEVEL_DISTANCES[reward.level - 1] || 0);
    return html`<article
      class="sp-level ${reward.claimed ? 'is-done' : claimable ? 'is-ready' : 'is-locked'}"
      role=${claimable ? 'button' : nothing}
      tabindex=${claimable ? 0 : nothing}
      title=${claimable ? 'Нажмите, чтобы забрать награду' : nothing}
      @click=${claimable ? claim : nothing}
      @keydown=${claimable ? onKey : nothing}
    >
      <header class="sp-level-head">
        <span class="sp-level-num">Уровень ${reward.level}</span>
        <span class="sp-level-status">${status}</span>
      </header>
      <div class="sp-level-rewards">${reward.items.map(rewardItem)}</div>
    </article>`;
  });

  showScreen(
    'page',
    page({
      title: 'Сезонный пропуск',
      crumb: 'Сезон',
      onBack: renderMainMenu,
      aside: chip({ label: 'Уровень', value: `${data.level} / ${SEASON_PASS_LEVELS}` }),
      body: html`<section class="sp-hero">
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
          <span>Сброс: <b>${data.resetLabel}</b></span>
          ${bonus('Тюнинг', 'бесплатных', data.freeTuningTokens)}${bonus('Эвакуатор', 'жетонов', data.towTokens)}
        </div>
      </div>
      <p class="sp-note">Нажмите на награду, чтобы забрать её. Каждый уровень набирается
        отдельно с нуля. Наклейки, бесплатный тюнинг и жетоны эвакуатора остаются
        навсегда, даже после месячного сброса.</p>
    </section>
    <div class="sp-grid">${cards}</div>`,
    })
  );
}
