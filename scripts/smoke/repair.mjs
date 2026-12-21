// smoke: ремонт. Ремонт дороги: площадка встаёт и видна.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function repair(t) {
  const { B, G, play, issues, step } = t;
  // Ремонт дороги: площадка встаёт и видна.
  step('ремонт');
  const repair = (t.out.repair = B.forceRepair({ force: true }));
  await play(300);
  if (repair.spawned && !(G.repairPool || []).some((slot) => slot.active && slot.group.visible))
    issues.push('ремонт есть, а площадки не видно');
  if (!Number.isFinite(G.repairEvent.s)) issues.push('NaN в месте ремонта');
}
