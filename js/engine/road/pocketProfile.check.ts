import { pocketWidthAtS } from './pocketProfile.ts';

function equal(actual: number, expected: number, label: string): void {
  if (actual !== expected) throw new Error(`${label}: ожидалось ${expected}, получено ${actual}`);
}

function truthy(value: boolean, label: string): void {
  if (!value) throw new Error(label);
}

const pocket = { start: 100, end: 130, width: 3.5, entry: 5, exit: 6 };
equal(pocketWidthAtS(99, pocket), 0, 'до кармана');
equal(pocketWidthAtS(100, pocket), 0, 'начало кармана');
equal(pocketWidthAtS(130, pocket), 0, 'конец кармана');
equal(pocketWidthAtS(102.5, pocket), 1.75, 'середина входа');
equal(pocketWidthAtS(105, pocket), 3.5, 'конец входа');
equal(pocketWidthAtS(120, pocket), 3.5, 'площадка');
equal(pocketWidthAtS(124, pocket), 3.5, 'начало выхода');
equal(pocketWidthAtS(127, pocket), 1.75, 'середина выхода');
truthy(pocketWidthAtS(101, pocket) < pocketWidthAtS(102, pocket), 'вход должен расширяться');
truthy(pocketWidthAtS(125, pocket) < pocketWidthAtS(124, pocket), 'выход должен сужаться');
