// smoke: прогрессия, кастомизация, HUD и биом тоннеля.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function progression(t) {
  const { G, issues, step } = t;
  step('прогрессия и HUD');

  // Сезонный пропуск
  const pass = typeof G.getSeasonPass === 'function' ? G.getSeasonPass() : null;
  if (!pass || !Number.isFinite(pass.level) || pass.level < 0 || !Number.isFinite(pass.levelNeedM)) {
    issues.push('сезонный пропуск не инициализирован');
  }

  // Экономика и кастомизация
  if (!Number.isFinite(G.bankPoints)) issues.push('G.bankPoints не число: ' + G.bankPoints);
  if (!Number.isFinite(G.fuelM)) issues.push('G.fuelM не число: ' + G.fuelM);
  if (!G.bikeCustomization || typeof G.bikeCustomization !== 'object') {
    issues.push('G.bikeCustomization не инициализирован');
  }
  if (!Array.isArray(G.ownedStickers)) {
    issues.push('G.ownedStickers не массив');
  }

  // Бейдж встречки соответствует множителю x1.3 (не старому x2)
  const oncomingBadge = document.getElementById('badge-oncoming');
  if (!oncomingBadge || !oncomingBadge.textContent || !oncomingBadge.textContent.includes('1.3')) {
    issues.push('бейдж встречки не показывает ×1.3: ' + (oncomingBadge && oncomingBadge.textContent));
  }

  // Биом «Тоннель» в каталоге и его иконка
  const tunnel = (G.BIOMES || []).find((b) => b.id === 'tunnel');
  if (!tunnel || !tunnel.route) {
    issues.push('биом tunnel отсутствует или не на маршруте');
  }
}
