/* =========================================================================
 * UI: СЕЗОННЫЙ ПРОПУСК
 * -------------------------------------------------------------------------
 * 21 уровень за пробег сезона, сетка наград месяца и прогресс до
 * следующего. Награды уже выданы автоматически: экран только показывает
 * состояние и напоминает про месячный сброс.
 * ========================================================================= */
import { chip, icon, page, tag } from '@bajajgo/design';
import { meters, rubles } from '../engine/economy/money.js';
import { stickerDataUrl } from '../customization.js';
import { SEASON_PASS_LEVELS, SEASON_PASS_THRESHOLDS } from '../seasonPass.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';

const $ = G.$;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Одна награда уровня: наклейка, деньги, тюнинг или жетон эвакуатора. */
function rewardItem(item) {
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

/** Прогресс внутри текущего уровня, а не по всей шкале: так виднее шаг. */
function levelProgress(data) {
  if (data.level >= SEASON_PASS_LEVELS || data.nextThresholdM == null) return 100;
  const prev = data.level > 0 ? SEASON_PASS_THRESHOLDS[data.level - 1] : 0;
  const span = Math.max(1, data.nextThresholdM - prev);
  return Math.max(0, Math.min(100, ((data.distanceM - prev) / span) * 100));
}

export function renderSeasonPass() {
  G.currentScreen = 'seasonPass';
  G.leaveSeasonPass = G.renderMainMenu;

  const data = G.getSeasonPass ? G.getSeasonPass() : null;
  if (!data) {
    showScreen('page', page({
      title: 'Сезонный пропуск',
      crumb: 'Сезон',
      backId: 'season-back',
      body: '<p class="sp-empty">Сезонный пропуск пока недоступен.</p>'
    }));
    $('season-back').addEventListener('click', G.renderMainMenu);
    return;
  }

  const pct = levelProgress(data);
  const nextText = data.nextThresholdM == null
    ? 'Максимальный уровень'
    : `${meters(data.toNextM)} до следующего`;
  const bonuses = [];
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
    const stateClass = claimed ? 'is-done' : (reached ? 'is-ready' : 'is-locked');
    const status = claimed
      ? 'Получено'
      : reached
        ? 'Готово'
        : meters(SEASON_PASS_THRESHOLDS[reward.level - 1]);
    const items = reward.items.map(rewardItem).join('');
    return `<article class="sp-level ${stateClass}">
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
        <p class="sp-hero-dist">${meters(data.distanceM)} · ${nextText}</p>
        <div class="sp-bar"><span style="width:${pct.toFixed(1)}%"></span></div>
        <div class="sp-hero-foot">
          <span>Сброс: <b>${esc(data.resetLabel)}</b></span>
          ${tokenText}
        </div>
      </div>
      <p class="sp-note">Награды выдаются автоматически за пройденный пробег.
        Наклейки, бесплатный тюнинг и жетоны эвакуатора остаются навсегда,
        даже после месячного сброса.</p>
    </section>
    <div class="sp-grid">${cards}</div>`
  }));

  $('season-back').addEventListener('click', G.renderMainMenu);
}
