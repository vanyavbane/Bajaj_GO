// Скрипты проверок (scripts/**/*.mjs) зовут игру строками, которые выполняются в
// странице: TypeScript их не видит. Здесь каждое `G.x` сверяется с полями
// GameState (js/game-state.d.ts), а каждое `B.x` — с полями window.__bajaj
// (debugApi в js/debug.ts). Переименовали функцию или убрали поле — проверка покажет,
// какой скрипт сломался, до того как его запустят.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** Имена полей верхнего уровня: `  name: …`, `  name?: …`, а в объекте ещё и `  name,`. */
function fieldsOf(source, header, indent) {
  const start = source.indexOf(header);
  if (start < 0) throw new Error(`нет «${header}»`);
  const end = source.indexOf(`\n${indent.slice(2)}}`, start);
  const body = source.slice(start, end);
  return new Set([...body.matchAll(new RegExp(`\\n${indent}(\\w+)(?:,|\\??:) ?`, 'g'))].map((m) => m[1]));
}

const gameState = fieldsOf(read('js/game-state.d.ts'), 'export interface GameState {', '  ');
gameState.add('$');
const bajaj = fieldsOf(read('js/debug.ts'), '\n  return {\n    /** Перемотка', '    ');

function scripts(dir) {
  return fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .map(String)
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => path.join(dir, name));
}

const issues = [];
for (const rel of scripts('scripts')) {
  if (rel.endsWith('check-api.mjs')) continue;
  const lines = read(rel).split('\n');
  lines.forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    for (const [, name] of line.matchAll(/(?<![\w.$])G\.(\w+)/g)) {
      if (!gameState.has(name)) issues.push(`${rel}:${i + 1}: G.${name} — нет в GameState`);
    }
    for (const [, name] of line.matchAll(/(?<![\w.$])B\.(\w+)/g)) {
      if (!bajaj.has(name)) issues.push(`${rel}:${i + 1}: B.${name} — нет в window.__bajaj`);
    }
    for (const [, name] of line.matchAll(/window\.__bajaj\.(\w+)/g)) {
      if (!bajaj.has(name)) issues.push(`${rel}:${i + 1}: __bajaj.${name} — нет в window.__bajaj`);
    }
  });
}

if (issues.length) {
  console.error(`api: ${issues.length} ссылок мимо типов\n  ` + issues.join('\n  '));
  process.exit(1);
}
console.log(`api ok: ${gameState.size} полей G, ${bajaj.size} полей __bajaj`);
