/* =========================================================================
 * UI: ЕЖЕДНЕВНЫЕ ЗАДАНИЯ (экран 'quests')
 * -------------------------------------------------------------------------
 * Шапка: серия дней и счётчик выполненных; таймер до 00:00 обновляется
 * раз в секунду точечно (без полного рендера). Три карточки квестов дня
 * (дорога, гараж, сюрприз) — meterRow с прогресс-баром и кнопкой «Забрать».
 * Блок «Завтра»: тизер и недельный прогресс (X/7). Бонус за вход.
 *
 * Данные: getDailyQuestsState(); выдача наград: claimDailyQuest() /
 * claimDailyLoginBonus(). Тост — при выдаче награды.
 * ========================================================================= */
import { button, chip, type Html, html, meterRow, note, tag } from '@bajajgo/design';
import { claimDailyLoginBonus, claimDailyQuest, getDailyQuestsState } from '../dailyQuests.js';
import { rubles } from '../engine/economy/money.js';
import { type Key, t } from '../i18n/index.js';
import { registerScreenRedraw, showPage } from './screen.js';
import { showToast } from './toast.js';

let timerEl: HTMLElement | null = null;
let timerInterval: ReturnType<typeof setInterval> | undefined;

/** Время до ближайшей полночи в ЧЧ:ММ:СС. */
export function timeToMidnight(): string {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const ms = Math.max(0, end.getTime() - now.getTime());
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Тик таймера: обновляет только текст таймера. */
function tickTimer(): void {
  if (timerEl?.isConnected) timerEl.textContent = timeToMidnight();
}

/** Иконка категории квеста (зарегистрированные в packages/design/icons.ts). */
function categoryIcon(category: 'road' | 'garage' | 'surprise'): string {
  if (category === 'garage') return 'wrench';
  if (category === 'surprise') return 'info-circle';
  return 'journal-text';
}

/** Карточка квеста: строка-шкала с прогресс-баром и кнопкой «Забрать». */
function questCard(entry: ReturnType<typeof getDailyQuestsState>['quests'][number], redraw: () => void): Html {
  const { def, progress, completed, claimed } = entry;
  const pct = Math.min(100, Math.round((progress / def.target) * 100));

  const action =
    completed && !claimed
      ? button({
          variant: 'compact',
          label: `${t('claim')} · ${rubles(def.reward)}`,
          silent: true,
          onClick: () => {
            if (claimDailyQuest(def.id)) {
              showToast({ kicker: t('questsTitle'), title: t('questsRewardToast', { n: def.reward }) });
              redraw();
            }
          },
        })
      : button({
          variant: 'compact',
          label: claimed ? t('received') : t('questsInProgress'),
          disabled: true,
        });

  return meterRow({
    icon: categoryIcon(def.category),
    label: t(def.title as Key),
    pct,
    action: html`<small>${t(def.desc as Key)}</small>${action}`,
  });
}

/** Экран ежедневных заданий. */
export function renderQuests(onBack: () => void): void {
  clearInterval(timerInterval);
  const state = getDailyQuestsState();
  const redraw = () => renderQuests(onBack);
  registerScreenRedraw(redraw);

  const done = state.quests.filter((q) => q.completed).length;
  const claimable = state.quests.filter((q) => q.completed && !q.claimed).length;
  const rewardTotal = state.quests.reduce((sum, q) => sum + (q.claimed ? 0 : q.def.reward), 0);

  timerEl = null;
  showPage('quests', {
    title: t('questsTitle'),
    crumb: t('menu'),
    onBack,
    aside: html`${chip({ label: t('questsStreak'), value: String(state.streak) })}${chip({
      label: t('questsDone'),
      value: `${done}/3`,
    })}`,
    body: html`<div>
      <p class="ds-kicker">${t('questsToday')}</p>
      <p class="ds-kicker">${t('questsUntil')} · <span id="quests-timer">${timeToMidnight()}</span></p>
      <ul class="ds-acts">${state.quests.map((entry) => questCard(entry, redraw))}</ul>

      <section>
        <p class="ds-kicker">${t('questsTomorrow')}</p>
        ${note(t('questsTomorrowNote'))}
        <p>
          ${tag(`${t('questsWeekProgress', { n: state.weekDays.length })}/7`, state.weeklyChestAvailable ? 'good' : 'plain')}
        </p>
      </section>

      <section>
        <p class="ds-kicker">${t('questsLoginBonus')}</p>
        ${
          state.loginBonusClaimed
            ? note(t('questsBonusClaimed'))
            : button({
                variant: 'primary',
                label: `${t('questsBonusClaim')} · ${rubles(state.loginBonusToday)}`,
                onClick: () => {
                  if (claimDailyLoginBonus()) {
                    showToast({
                      kicker: t('questsLoginBonus'),
                      title: t('questsRewardToast', { n: state.loginBonusToday }),
                    });
                    redraw();
                  }
                },
              })
        }
      </section>
    </div>`,
    note: claimable > 0 ? t('questsClaimableNote', { n: claimable }) : t('questsRewardTotal', { n: rewardTotal }),
  });

  timerEl = document.getElementById('quests-timer');
  tickTimer();
  timerInterval = setInterval(tickTimer, 1000);
}
