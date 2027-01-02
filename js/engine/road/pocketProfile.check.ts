import assert from 'node:assert/strict';
import { pocketWidthAtS } from './pocketProfile.ts';

const pocket = { start: 100, end: 130, width: 3.5, entry: 5, exit: 6 };
assert.equal(pocketWidthAtS(99, pocket), 0);
assert.equal(pocketWidthAtS(100, pocket), 0);
assert.equal(pocketWidthAtS(130, pocket), 0);
assert.equal(pocketWidthAtS(102.5, pocket), 1.75);
assert.equal(pocketWidthAtS(105, pocket), 3.5);
assert.equal(pocketWidthAtS(120, pocket), 3.5);
assert.equal(pocketWidthAtS(124, pocket), 3.5);
assert.equal(pocketWidthAtS(127, pocket), 1.75);
assert.ok(pocketWidthAtS(101, pocket) < pocketWidthAtS(102, pocket));
assert.ok(pocketWidthAtS(125, pocket) < pocketWidthAtS(124, pocket));
console.log('профиль кармана: вход, площадка и выход плавные');
