// Словари и экраны не расходятся: каждый ключ кем-то используется, разметка не ссылается
// на несуществующие ключи, а параметры {name} одинаковы во всех языках.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const i18n = join(root, 'js', 'i18n');
const load = async (file) => Object.values(await import(pathToFileURL(file).href))[0];

const ru = await load(join(i18n, 'ru.ts'));
const html = readFileSync(join(root, 'index.html'), 'utf8');
const sources = ['js', 'packages'].flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true })
    .map((name) => join(root, dir, String(name)))
    .filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.includes('node_modules'))
    .filter((f) => !f.startsWith(join(i18n, 'locales')) && f !== join(i18n, 'ru.ts'))
);
const code = sources.map((f) => readFileSync(f, 'utf8')).join('\n');
const inCode = new Set([...code.matchAll(/['"](\w+)['"]/g)].map((m) => m[1]));
const inHtml = new Set([...html.matchAll(/data-i18n(?:-title|-aria)?="(\w+)"/g)].map((m) => m[1]));

const errors = [];
for (const key of Object.keys(ru))
  if (!inCode.has(key) && !inHtml.has(key)) errors.push(`${key}: ключ никто не использует`);
for (const key of inHtml) if (!(key in ru)) errors.push(`index.html: нет ключа ${key}`);

const params = (text) => [...new Set(text.match(/\{\w+\}/g))].sort().join(' ');
for (const file of readdirSync(join(i18n, 'locales'))) {
  const dict = await load(join(i18n, 'locales', file));
  for (const key of Object.keys(ru)) {
    if (params(dict[key]) !== params(ru[key]))
      errors.push(`${file} ${key}: параметры ${params(dict[key]) || '—'}, нужно ${params(ru[key]) || '—'}`);
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`словари: ${Object.keys(ru).length} ключей, все в деле`);
