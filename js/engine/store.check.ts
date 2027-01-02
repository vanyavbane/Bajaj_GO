import { assert } from './check.ts';
import { createStoreSignal } from './store.ts';

const signal = createStoreSignal();
assert(signal.getVersion() === 0, 'начальная версия равна 0');

let calls = 0;
const off = signal.subscribe(() => {
  calls += 1;
});

signal.notify();
signal.notify();
assert(signal.getVersion() === 2 && calls === 2, 'notify увеличивает версию и вызывает подписчиков');

off();
off();
signal.notify();
assert(signal.getVersion() === 3 && calls === 2, 'после отписки уведомления не приходят');
