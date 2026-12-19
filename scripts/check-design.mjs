// Проверка дисциплины дизайн-системы в css/*.css:
// единый источник токенов — packages/design/design.css.
// В игровых стилях не должно быть сырых #hex, магических border-radius и dev-стилей (.le-*).
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const cssDir = path.join(root, 'css');
const files = fs.readdirSync(cssDir).filter((f) => f.endsWith('.css')).sort();

const issues = [];

for (const file of files) {
  const rel = path.join('css', file);
  const raw = fs.readFileSync(path.join(cssDir, file), 'utf8');
  // Убираем блочные комментарии, сохраняя номера строк.
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const lines = stripped.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const ln = idx + 1;

    // 1. Сырые hex-цвета вне селекторов ID (ищем после двоеточия или внутри функций)
    const decls = line.split(';');
    for (const part of decls) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      const val = part.slice(colon + 1);
      const hex = val.match(/#[0-9a-fA-F]{3,8}\b/);
      if (hex) {
        issues.push(`${rel}:${ln}: сырой цвет ${hex[0]} — используйте токен из packages/design/design.css`);
      }
    }

    // 2. Магические border-radius (разрешены только 0 и var(--ds-radius*))
    for (const m of line.matchAll(/border-radius\s*:\s*([^;{}]+)/g)) {
      const val = m[1].trim();
      if (val !== '0' && !/^var\(--ds-radius(?:-[a-z]+)?\)$/.test(val)) {
        issues.push(`${rel}:${ln}: нестандартный border-radius (${val}) — используйте var(--ds-radius*)`);
      }
    }

    // 3. Dev-стили редактора локаций не должны попадать в прод-CSS
    if (/\.le-[a-z]/i.test(line)) {
      issues.push(`${rel}:${ln}: стили .le-* должны жить в js/locationEditor/editor.css`);
    }
  });
}

if (issues.length) {
  console.error('Нарушения дизайн-системы:');
  for (const msg of issues) console.error('  ' + msg);
  process.exit(1);
}

// 4. Проверка паттерна хранилища: прод-код в js/ ходит в localStorage только через js/storage.ts
const storageIssues = [];
const STORAGE_ALLOWED = new Set(['js/storage.ts']);
// 5. Случайность: Math.random только в js/engine/random.ts — иначе заезд не повторить по seed.
const randomIssues = [];
const RANDOM_ALLOWED = new Set(['js/engine/random.ts']);
function walkJs(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'locationEditor') continue;
      walkJs(full);
    } else if (/\.(?:js|ts)$/.test(ent.name) && !ent.name.endsWith('.d.ts') && !ent.name.endsWith('.check.ts')) {
      const rel = path.relative(root, full).replace(/\\/g, '/');
      const src = fs.readFileSync(full, 'utf8');
      src.split(/\r?\n/).forEach((line, i) => {
        if (!STORAGE_ALLOWED.has(rel) && /\blocalStorage\./.test(line)) {
          storageIssues.push(`${rel}:${i + 1}: прямой вызов localStorage — используйте js/storage.ts`);
        }
        if (!RANDOM_ALLOWED.has(rel) && /\bMath\.random\b/.test(line)) {
          randomIssues.push(`${rel}:${i + 1}: Math.random — runRandom() для игры, fxRandom() для эффектов (js/engine/random.ts)`);
        }
      });
    }
  }
}
walkJs(path.join(root, 'js'));

if (storageIssues.length) {
  console.error('Нарушения паттерна хранилища:');
  for (const msg of storageIssues) console.error('  ' + msg);
  process.exit(1);
}

if (randomIssues.length) {
  console.error('Нарушения правила случайности:');
  for (const msg of randomIssues) console.error('  ' + msg);
  process.exit(1);
}

// 6. Перевод на TypeScript: число JS-файлов в js/ только уменьшается. Новый код —
// сразу .ts; перевели папку — опустите порог до нового значения.
const MAX_JS_FILES = 104;
let jsFiles = 0;
(function countJs(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) countJs(full);
    else if (ent.name.endsWith('.js')) jsFiles += 1;
  }
})(path.join(root, 'js'));
if (jsFiles > MAX_JS_FILES) {
  console.error(`JS-файлов в js/: ${jsFiles}, допускается не больше ${MAX_JS_FILES}. Новый код пишите на TypeScript.`);
  process.exit(1);
}

console.log(`design ok (${files.length} css, storage guard ok, random guard ok, js ${jsFiles}/${MAX_JS_FILES})`);
