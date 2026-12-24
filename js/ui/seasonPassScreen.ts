/* =========================================================================
 * UI: СЕЗОННЫЙ ПРОПУСК
 * -------------------------------------------------------------------------
 * 21 уровень за пробег сезона, сетка наград месяца и прогресс до
 * следующего. Достигнутые награды нужно забрать вручную нажатием.
 * ========================================================================= */

import { chip, type Html, html, icon, nothing, tag } from '@bajajgo/design';
import { stickerName } from '../customization/catalog.js';
import { stickerDataUrl } from '../customization/textures.js';
import { meters, rubles } from '../engine/economy/money.js';
import {
  SEASON_PASS_LEVEL_DISTANCES,
  SEASON_PASS_LEVELS,
  type SeasonRewardItem,
} from '../engine/economy/seasonPass.js';
import { getLocale, localeInfo, t } from '../i18n/index.js';
import { rich } from '../i18n/rich.js';
import { getSeasonSticker } from '../seasonCosmetics.js';
import { claimSeasonReward, getSeasonPass } from '../seasonPass.js';
import { showPage } from './screen.js';

/** Одна награда уровня: наклейка, деньги, тюнинг или жетон эвакуатора. */
function rewardItem(item: SeasonRewardItem): Html {
  if (item.kind === 'money') {
    return html`<span class="sp-reward is-money">
      <span class="sp-reward-ico" aria-hidden="true">₽</span>
      <span class="sp-reward-body"><b>${rubles(item.amount)}</b><small>${t('money')}</small></span>
    </span>`;
  }
  if (item.kind === 'tuning') {
    return html`<span class="sp-reward is-tuning">
      <span class="sp-reward-ico" aria-hidden="true">${icon('wrench')}</span>
      <span class="sp-reward-body"><b>${t('tuning')}</b><small>${t('freeOfCharge')}</small></span>
    </span>`;
  }
  if (item.kind === 'tow') {
    return html`<span class="sp-reward is-tow">
      <span class="sp-reward-ico" aria-hidden="true">${icon('truck-front')}</span>
      <span class="sp-reward-body"><b>${t('towToken')}</b><small>${t('freeTow')}</small></span>
    </span>`;
  }
  const src = stickerDataUrl(item.id, 64);
  return html`<span class="sp-reward is-sticker">
    ${src ? html`<img src=${src} alt="" />` : ''}
    <span class="sp-reward-body"><b>${stickerName(getSeasonSticker(item.id)!)}</b><small>${t('sticker')}</small></span>
  </span>`;
}

const resetLabel = (at: Date | null): string =>
  at?.toLocaleDateString(localeInfo(getLocale()).intl, { day: 'numeric', month: 'long', year: 'numeric' }) ??
  t('seasonMonthEnd');

export function renderSeasonPass(onBack: () => void): void {
  const data = getSeasonPass();

  const pct = data.progressPct;
  const nextLevel = data.nextLevel;
  const nextText = nextLevel == null ? t('maxLevel') : `${meters(data.progressM)} / ${meters(data.levelNeedM)}`;
  const leftLabel = String(data.level);
  const rightLabel = nextLevel == null ? 'MAX' : String(nextLevel);

  const bonus = (label: string, unit: string, count: number): Html =>
    count > 0 ? html`<span class="sp-bonus">${tag(label, 'good')} ${unit}: <b>${count}</b></span>` : '';

  const cards = data.rewards.map((reward) => {
    const { claimable } = reward;
    const claim = () => {
      if (claimSeasonReward(reward.level)) renderSeasonPass(onBack);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      claim();
    };
    const status = reward.claimed
      ? t('received')
      : claimable
        ? t('claim')
        : meters(SEASON_PASS_LEVEL_DISTANCES[reward.level - 1]);
    return html`<article
      class="sp-level ${reward.claimed ? 'is-done' : claimable ? 'is-ready' : 'is-locked'}"
      role=${claimable ? 'button' : nothing}
      tabindex=${claimable ? 0 : nothing}
      title=${claimable ? t('claimTooltip') : nothing}
      @click=${claimable ? claim : nothing}
      @keydown=${claimable ? onKey : nothing}
    >
      <header class="sp-level-head">
        <span class="sp-level-num">${t('levelN', { n: reward.level })}</span>
        <span class="sp-level-status">${status}</span>
      </header>
      <div class="sp-level-rewards">${reward.items.map(rewardItem)}</div>
    </article>`;
  });

  showPage('seasonPass', {
    title: t('seasonPass'),
    crumb: t('season'),
    onBack,
    aside: chip({ label: t('level'), value: `${data.level} / ${SEASON_PASS_LEVELS}` }),
    body: html`<section class="sp-hero">
      <div class="sp-hero-main">
        <p class="ds-kicker">${t('seasonDistance')}</p>
        <div class="sp-hero-level"><b>${data.level}</b><span>${t('seasonOf', { n: SEASON_PASS_LEVELS })}</span></div>
        <p class="sp-hero-dist">${nextText}</p>
        <div class="sp-track" aria-label=${t('seasonProgressAria')}>
          <span class="sp-track-edge">${leftLabel}</span>
          <div class="sp-bar"><span style="width:${pct.toFixed(1)}%"></span></div>
          <span class="sp-track-edge">${rightLabel}</span>
        </div>
        <div class="sp-hero-foot">
          <span>${rich('seasonReset', { label: resetLabel(data.resetAt) })}</span>
          ${bonus(t('tuning'), t('seasonFreeTuning'), data.freeTuningTokens)}${bonus(t('seasonTow'), t('seasonTowTokens'), data.towTokens)}
        </div>
      </div>
      <p class="sp-note">${t('seasonNote')}</p>
    </section>
    <div class="sp-grid">${cards}</div>`,
  });
}
