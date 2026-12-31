import { assert } from '../check.ts';
import { emptyDailyQuestsData } from '../save/schemas.ts';
import {
  ALL_DAILY_QUESTS,
  dailyQuestsForDate,
  isoWeekKey,
  LOGIN_BONUS_LADDER,
  localDateKey,
  loginBonusForDay,
  nextLoginStreakDay,
  pruneOldQuestDays,
  updateStreakAndWeek,
} from './dailyQuests.ts';

// 1. Каталог из 27 уникальных квестов и лимит наград ≤ 250 ₽ в любой день.
assert(ALL_DAILY_QUESTS.length === 27, 'в каталоге 27 ежедневных квестов');
const ids = new Set(ALL_DAILY_QUESTS.map((q) => q.id));
assert(ids.size === ALL_DAILY_QUESTS.length, 'все id квестов уникальны');

for (let day = 1; day <= 31; day += 1) {
  const date = `2026-12-${String(day).padStart(2, '0')}`;
  const list = dailyQuestsForDate(date);
  assert(list.length === 3, `3 квеста за ${date}`);
  assert(
    list[0].category === 'road' && list[1].category === 'garage' && list[2].category === 'surprise',
    `по одному из каждой категории за ${date}`
  );
  const sum = list.reduce((acc, q) => acc + q.reward, 0);
  assert(sum <= 250, `сумма наград за ${date} не выше 250 ₽ (${sum})`);
}

// 2. Детерминированность от даты и ключи дат.
const firstDay = dailyQuestsForDate('2026-12-31')
  .map((q) => q.id)
  .join();
const repeatDay = dailyQuestsForDate('2026-12-31')
  .map((q) => q.id)
  .join();
assert(firstDay === repeatDay, 'одна дата даёт одинаковый набор квестов');
assert(localDateKey(new Date(2026, 11, 31)) === '2026-12-31', 'формат локальной даты');
assert(isoWeekKey(new Date(2026, 11, 31)) === '2026-W53', 'ISO-неделя');

// 3. Лестница бонусов за вход: 1-based день, совпадение превью и выплаты.
assert(LOGIN_BONUS_LADDER.reduce((a, b) => a + b, 0) === 185, 'сумма лестницы 185 ₽');
assert(loginBonusForDay(1) === 10 && loginBonusForDay(7) === 50 && loginBonusForDay(12) === 50, 'лестница 1..7+');

const fresh = emptyDailyQuestsData();
assert(nextLoginStreakDay(fresh, '2026-12-31', '2026-12-30') === 1, 'первый вход — день 1 (10 ₽)');
fresh.lastLoginDate = '2026-12-30';
fresh.loginStreak = 3;
assert(nextLoginStreakDay(fresh, '2026-12-31', '2026-12-30') === 4, 'подряд со вчера — день 4');
fresh.lastLoginDate = '2026-12-20';
assert(nextLoginStreakDay(fresh, '2026-12-31', '2026-12-30') === 1, 'пропуск сбрасывает серию в день 1');

// 4. Серия и недельный счётчик: засчитывается при ≥2 закрытых квестах.
const streakSave = emptyDailyQuestsData();
const today = '2026-12-31';
const todayQuests = dailyQuestsForDate(today);
const progress: Record<string, number> = { [todayQuests[0].id]: todayQuests[0].target };
assert(
  !updateStreakAndWeek(streakSave, today, '2026-W53', progress) || streakSave.streak === 0,
  '1 квест не даёт серию'
);
progress[todayQuests[1].id] = todayQuests[1].target;
assert(updateStreakAndWeek(streakSave, today, '2026-W53', progress), '2 квеста обновляют серию');
assert(streakSave.streak === 1 && streakSave.weekDays.length === 1, 'серия 1 и 1 день в неделе');

// 5. Прунинг старых дней ограничивает размер сохранения 14 днями.
const bloated = emptyDailyQuestsData();
for (let i = 1; i <= 20; i += 1) {
  const key = `2026-12-${String(i).padStart(2, '0')}`;
  bloated.progress[key] = { long_haul: i };
  bloated.claimed[key] = ['long_haul'];
}
pruneOldQuestDays(bloated, '2026-12-20');
assert(Object.keys(bloated.progress).length === 14 && '2026-12-20' in bloated.progress, 'оставлено 14 последних дней');
assert(Object.keys(bloated.claimed).length === 14 && !('2026-12-01' in bloated.claimed), 'старые дни удалены');
