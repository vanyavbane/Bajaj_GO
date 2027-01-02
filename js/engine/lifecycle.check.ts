import { assert } from './check.ts';
import { createLifecycle } from './lifecycle.ts';

const lc = createLifecycle<'enterMenu' | 'beforeRunStart'>();
const log: string[] = [];

const offA = lc.on('enterMenu', () => log.push('a'));
lc.on('enterMenu', () => log.push('b'), 'shared');
lc.on('enterMenu', () => log.push('b2'), 'shared'); // замена по ключу
lc.on('beforeRunStart', () => log.push('start'));

assert(lc.count('enterMenu') === 2 && lc.count('beforeRunStart') === 1, 'повторная регистрация по ключу не дублирует');

lc.emit('enterMenu');
assert(log.join(',') === 'a,b2', 'вызовы идут в порядке регистрации с актуальным обработчиком');

offA();
offA(); // повторная отписка безопасна
lc.emit('enterMenu');
assert(log.join(',') === 'a,b2,b2', 'отписанный обработчик больше не вызывается');

lc.emit('beforeRunStart');
assert(log.join(',') === 'a,b2,b2,start', 'фазы изолированы друг от друга');
