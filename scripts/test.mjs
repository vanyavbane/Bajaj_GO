// Все проверки движка: каждый js/engine/**/*.check.ts — отдельный процесс Node (параллельно).
// Новую проверку не нужно никуда вписывать: достаточно положить файл рядом.
// Аргументы: часть имени (`npm test -- route`), `--watch` / `-w` для режима наблюдения.
import { spawn } from 'node:child_process';
import { readdirSync, watch } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'js', 'engine');
const args = process.argv.slice(2);
const watchMode = args.includes('--watch') || args.includes('-w');
const only = args.find((a) => !a.startsWith('-'));

function listChecks() {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((name) => name.endsWith('.check.ts') && (!only || name.includes(only)))
    .sort();
}

function runOne(name) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', join(dir, name)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
    });
    child.stderr.on('data', (chunk) => {
      err += chunk;
    });
    child.on('close', (status) => {
      resolve({ name, status: status ?? 1, ms: Math.round(performance.now() - t0), out, err });
    });
  });
}

async function runAll() {
  const files = listChecks();
  if (files.length === 0) {
    console.error(`нет проверок${only ? ` с «${only}»` : ''}`);
    return 1;
  }
  const tAll = performance.now();
  const results = await Promise.all(files.map(runOne));
  let failed = 0;
  let lastGroup = '';
  for (const r of results) {
    const clean = r.name.replace('.check.ts', '');
    const slash = clean.indexOf('/');
    const group = slash === -1 ? 'core' : clean.slice(0, slash);
    const short = slash === -1 ? clean : clean.slice(slash + 1);
    if (group !== lastGroup) {
      if (lastGroup) console.log('');
      console.log(`[${group}]`);
      lastGroup = group;
    }
    const label = short.padEnd(18);
    if (r.status === 0) {
      console.log(`  ok    ${label} ${String(r.ms).padStart(4)} мс`);
    } else {
      failed += 1;
      // Node печатает строку исходника, каретку и только потом «Error: сообщение» — берём сообщение.
      const lines = (r.err || r.out).split('\n');
      const reason =
        lines.find((line) => /^\w*Error\b/.test(line)) || lines.find((line) => line.trim()) || `код ${r.status}`;
      console.log(`  FAIL  ${label} ${String(r.ms).padStart(4)} мс  ${reason.trim()}`);
    }
  }
  const totalMs = Math.round(performance.now() - tAll);
  console.log(
    failed
      ? `\n${failed} из ${files.length} проверок не прошли (${totalMs} мс)`
      : `\nвсе ${files.length} проверок прошли (${totalMs} мс)`
  );
  return failed ? 1 : 0;
}

if (!watchMode) {
  process.exit(await runAll());
}

let timer = null;
let running = false;
let rerun = false;

async function trigger() {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  console.clear();
  console.log('режим наблюдения js/engine/ (Ctrl+C — выход)\n');
  await runAll();
  running = false;
  if (rerun) {
    rerun = false;
    trigger();
  }
}

await trigger();
watch(dir, { recursive: true }, (_ev, filename) => {
  if (!filename || !filename.endsWith('.ts')) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(trigger, 100);
});
