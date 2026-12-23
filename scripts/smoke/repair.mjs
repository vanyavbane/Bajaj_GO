// smoke: ремонт. Ремонт дороги: площадка встаёт и видна.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function repair(t) {
  const { B, play, issues, step } = t;
  // Ремонт дороги: площадка встаёт и видна.
  step('ремонт');
  const repair = (t.out.repair = B.forceRepair());
  await play(300);
  if (!repair.spawned) return;
  const { active, s } = B.repairSnapshot();
  if (!active || !Number.isFinite(s)) issues.push('ремонт пропал сразу: ' + JSON.stringify({ active, s }));
}
