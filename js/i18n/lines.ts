/** Реплики: варианты одной темы лежат в словаре строкой через «|». */
import { fxRandom } from '../engine/random.js';
import { type Key, t } from './core.js';

export function oneOf(key: Key): string {
  const lines = t(key).split('|');
  return lines[Math.floor(fxRandom() * lines.length)]!;
}
