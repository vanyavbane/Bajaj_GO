// Все проверки движка: каждый js/engine/**/*.check.ts — отдельный процесс Node.
// Новую проверку не нужно никуда вписывать: достаточно положить файл рядом.
// Аргумент — часть имени: `npm test -- route` гоняет только route.check.ts.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'js', 'engine');
const only = process.argv[2];
const files = readdirSync(dir, { recursive: true })
  .map(String)
  .filter((name) => name.endsWith('.check.ts') && (!only || name.includes(only)))
  .sort();

if (files.length === 0) {
  console.error(`нет проверок${only ? ` с «${only}»` : ''}`);
  process.exit(1);
}

let failed = 0;
for (const name of files) {
  const t0 = performance.now();
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(dir, name)], { encoding: 'utf8' });
  const ms = Math.round(performance.now() - t0);
  const label = name.replace('.check.ts', '').padEnd(20);
  if (run.status === 0) {
    console.log(`ok    ${label} ${String(ms).padStart(5)} мс`);
    continue;
  }
  failed += 1;
  const reason = (run.stderr || run.stdout).split('\n').find((line) => /Error/.test(line)) || `код ${run.status}`;
  console.log(`FAIL  ${label} ${String(ms).padStart(5)} мс  ${reason.trim()}`);
}

console.log(failed ? `\n${failed} из ${files.length} проверок не прошли` : `\nвсе ${files.length} проверок прошли`);
process.exit(failed ? 1 : 0);
