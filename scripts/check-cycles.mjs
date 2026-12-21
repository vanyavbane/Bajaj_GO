// Циклы импортов в js/. Сам цикл не ошибка: экраны меню зовут друг друга по
// клику, когда все модули уже загружены. Ошибка — читать импорт из своего же
// цикла прямо при загрузке модуля (`const A = IMPORTED;`, вызов на верхнем
// уровне, extends): значение ещё не готово, dev-сервер падает с «Cannot access
// before initialization», а сборка может молча подставить undefined.
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'vite';

const root = path.join(import.meta.dirname, '..');
const files = fs
  .readdirSync(path.join(root, 'js'), { recursive: true })
  .map((name) => path.join('js', String(name)))
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts') && !name.endsWith('.check.ts'));
const known = new Set(files);

function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null;
  const file = path.join(path.dirname(from), spec).replace(/\.js$/, '.ts');
  return known.has(file) ? file : null;
}

const isFunction = (node) => /Function/.test(node.type);

/** Имена, которые код читает сразу, а не внутри функции. Вызванные тут же функции модуля раскрываем. */
function eagerReads(program, functions) {
  const reads = new Map();
  const entered = new Set();
  function visit(node, parent, key) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, parent, key);
      return;
    }
    if (typeof node.type !== 'string') return;
    if (/^TS(Type|Interface)/.test(node.type) || node.type === 'ImportDeclaration') return;
    if (isFunction(node) && !(key === 'callee')) return;
    if (node.type === 'PropertyDefinition' && !node.static) {
      if (node.computed) visit(node.key, node, 'key');
      return;
    }
    if (node.type === 'Identifier') {
      if (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
      if (parent?.type === 'Property' && key === 'key' && !parent.computed) return;
      if (parent?.type === 'ExportSpecifier') return;
      if (!reads.has(node.name)) reads.set(node.name, node.start);
      return;
    }
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
      const name = node.callee.name;
      if (functions.has(name) && !entered.has(name)) {
        entered.add(name);
        visit(functions.get(name).body, node, 'body');
      }
    }
    for (const [childKey, child] of Object.entries(node)) {
      if (childKey !== 'type' && childKey !== 'typeAnnotation') visit(child, node, childKey);
    }
  }
  visit(program.body, null, '');
  return reads;
}

const modules = new Map();
for (const file of files) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const { program, errors } = parseSync(file, source);
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const imports = new Map();
  const edges = new Set();
  const functions = new Map();
  for (const node of program.body) {
    const decl = node.type === 'ExportNamedDeclaration' && node.declaration ? node.declaration : node;
    if (decl.type === 'FunctionDeclaration') functions.set(decl.id.name, decl);
    if (decl.type === 'VariableDeclaration') {
      for (const d of decl.declarations) if (d.init && isFunction(d.init)) functions.set(d.id.name, d.init);
    }
    if (!node.source || node.importKind === 'type' || node.exportKind === 'type') continue;
    const target = resolveImport(file, node.source.value);
    const specs = (node.specifiers || []).filter((s) => s.importKind !== 'type' && s.exportKind !== 'type');
    if (!target || (node.specifiers?.length && !specs.length)) continue;
    edges.add(target);
    if (node.type === 'ImportDeclaration') for (const s of specs) imports.set(s.local.name, target);
  }
  modules.set(file, { source, edges, imports, reads: eagerReads(program, functions) });
}

/** Группы модулей, которые достижимы друг из друга (алгоритм Тарьяна). */
function cycleGroups() {
  const index = new Map();
  const low = new Map();
  const stack = [];
  const group = new Map();
  let groups = 0;
  function walk(file) {
    index.set(file, index.size);
    low.set(file, index.get(file));
    stack.push(file);
    for (const next of modules.get(file).edges) {
      if (!index.has(next)) {
        walk(next);
        low.set(file, Math.min(low.get(file), low.get(next)));
      } else if (!group.has(next)) {
        low.set(file, Math.min(low.get(file), index.get(next)));
      }
    }
    if (low.get(file) !== index.get(file)) return;
    groups += 1;
    let member;
    do {
      member = stack.pop();
      group.set(member, groups);
    } while (member !== file);
  }
  for (const file of files) if (!index.has(file)) walk(file);
  return group;
}

const group = cycleGroups();
const sizes = new Map();
for (const id of group.values()) sizes.set(id, (sizes.get(id) || 0) + 1);

const issues = [];
for (const [file, mod] of modules) {
  for (const [name, at] of mod.reads) {
    const from = mod.imports.get(name);
    if (!from || group.get(from) !== group.get(file)) continue;
    const line = mod.source.slice(0, at).split('\n').length;
    issues.push(`${file}:${line}: ${name} из ${from} читается при загрузке, а модули в одном цикле`);
  }
}
if (issues.length) {
  console.error(
    `циклы: ${issues.length} опасных чтений. Вынесите значение в модуль без импортов или читайте внутри функции\n  ` +
      issues.join('\n  ')
  );
  process.exit(1);
}
const inCycle = [...sizes.values()].filter((n) => n > 1).reduce((a, b) => a + b, 0);
console.log(`cycles ok: ${files.length} модулей, в циклах ${inCycle}, опасных чтений нет`);
