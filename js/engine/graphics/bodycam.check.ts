/** Проверки настроек бодикама: границы и дефолты. */
import {
  BODYCAM_DEFAULTS,
  applyBodycamValue,
  bodycamShake,
  sanitizeBodycam
} from './bodycam.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

const defaults = sanitizeBodycam(null);
assert(defaults.firstPerson === false && defaults.enabled === false, 'бодикам выключен по умолчанию');
assert(defaults.fov === 85, 'широкий угол по умолчанию');
assert(JSON.stringify(defaults) === JSON.stringify(BODYCAM_DEFAULTS), 'дефолты стабильны');

const sanitized = sanitizeBodycam({ fov: 999, shake: -20, grain: '55', enabled: 'true' });
assert(sanitized.fov === 160, 'FOV ограничен');
assert(sanitized.shake === 0, 'тряска не бывает отрицательной');
assert(sanitized.grain === 55, 'зерно читается из строки');
assert(sanitized.enabled === true, 'флаг читается из строки');

const s = sanitizeBodycam(null);
assert(applyBodycamValue(s, 'firstPerson', true) && s.firstPerson, 'первое лицо включается');
assert(applyBodycamValue(s, 'vignette', 40) && s.vignette === 40, 'виньетка меняется');
assert(!applyBodycamValue(s, 'vignette', 40), 'повторное значение не меняет настройки');
assert(!applyBodycamValue(s, 'unknown', 1), 'неизвестный ключ игнорируется');

const soft = bodycamShake(0);
const strong = bodycamShake(100);
assert(soft.pos === 0 && soft.rot === 0, 'выключенная тряска не сдвигает камеру');
assert(strong.pos > 0 && strong.pos < 0.02, 'амплитуда позиции остаётся небольшой');
assert(strong.rot < 0.005, 'амплитуда поворота остаётся небольшой');
assert(strong.breath < 0.005, 'дыхание незаметно');
