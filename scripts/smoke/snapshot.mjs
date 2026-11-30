// smoke: снимок. Отладочный снимок дорог собирается.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function snapshot(t) {
  const { B, issues, step } = t;
  // 5. Отладочный снимок дорог собирается.
  step('снимок дорог');
  const roads = B.roads();
  if (!roads.text || !roads.text.includes('сеть:')) issues.push('__bajaj.roads() не собрал снимок');
  if (B.errors.length) issues.push('ошибки страницы: ' + B.errors.slice(0, 3).join(' | '));
}
