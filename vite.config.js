import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const soundsDir = fileURLToPath(new URL('./sounds', import.meta.url));
const repoDir = fileURLToPath(new URL('.', import.meta.url));

/** Извлекает соавторов и пункты описания из тела коммита. */
function parseCommitBody(body, coAuthors, bullets, maxBullets = 5) {
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const co = line.match(/^Co-Authored-By:\s*(.+?)(?:\s*<[^>]*>)?$/i);
    if (co) {
      const name = co[1].trim();
      if (name && !coAuthors.includes(name)) coAuthors.push(name);
      continue;
    }
    if (bullets.length < maxBullets) {
      const cleaned = line.replace(/^[-•*]\s+/, '');
      if (cleaned && !bullets.includes(cleaned)) bullets.push(cleaned);
    }
  }
}

/** Собирает детали и соавторов из коммитов, влитых в Pull Request (`hash^1..hash^2`). */
function readMergedPrDetails(hash, prTitle, coAuthors, bullets) {
  try {
    const raw = execFileSync('git', ['log', '--no-merges', '--format=%s%x1f%b%x1e', `${hash}^1..${hash}^2`], {
      cwd: repoDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const inner = [];
    for (const chunk of raw.split('\x1e')) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      const [sub = '', body = ''] = trimmed.split('\x1f');
      inner.push({ sub: sub.trim(), body });
    }
    for (const item of inner) {
      // Если в PR несколько коммитов — показываем их заголовки; если один — его пункты описания.
      if (inner.length > 1 && item.sub && item.sub !== prTitle && bullets.length < 5 && !bullets.includes(item.sub)) {
        bullets.push(item.sub);
      }
      parseCommitBody(item.body, coAuthors, inner.length === 1 ? bullets : [], 5);
    }
  } catch {
    // В неглубоком клоне второй родитель может отсутствовать — остаётся заголовок PR.
  }
}

/**
 * Последние изменения на основной ветке (`--first-parent`):
 * - Pull Request (`Merge pull request #N`) показывается одной карточкой с номером PR,
 *   человекочитаемым заголовком из body и пунктами из влитой ветки;
 * - прямые/fast-forward коммиты в main показываются как есть;
 * - служебные синхронизационные мержи без PR отфильтровываются.
 */
function readGitChangelog(limit = 50) {
  try {
    const raw = execFileSync(
      'git',
      ['log', '--first-parent', '-n', String(limit + 15), '--format=%h%x1f%P%x1f%cs%x1f%an%x1f%s%x1f%b%x1e'],
      { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const out = [];
    for (const chunk of raw.split('\x1e')) {
      if (out.length >= limit) break;
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      const [hash = '', parents = '', date = '', author = '', rawSubject = '', body = ''] = trimmed.split('\x1f');
      if (!hash || !rawSubject) continue;

      const isMerge = parents.trim().includes(' ');
      const prMatch = rawSubject.match(/^Merge pull request #(\d+)\b/i);
      if (isMerge && !prMatch) continue;

      const coAuthors = [];
      const bullets = [];
      let subject = rawSubject.trim();
      let pr;

      if (prMatch) {
        pr = Number(prMatch[1]);
        const bodyLines = [];
        parseCommitBody(body, coAuthors, bodyLines, 5);
        subject =
          bodyLines[0] || rawSubject.replace(/^Merge pull request #\d+\s+from\s+\S+\/?/i, '').trim() || rawSubject;
        for (let i = 1; i < bodyLines.length && bullets.length < 5; i++) bullets.push(bodyLines[i]);
        readMergedPrDetails(hash, subject, coAuthors, bullets);
      } else {
        parseCommitBody(body, coAuthors, bullets, 5);
      }

      out.push(
        pr !== undefined
          ? { hash, pr, date, author, coAuthors, subject, bullets }
          : { hash, date, author, coAuthors, subject, bullets }
      );
    }
    return out;
  } catch {
    return [];
  }
}

/** Какие MP3 есть на самом деле: игра не запрашивает отсутствующие (404 в консоли). */
function soundFiles() {
  if (!existsSync(soundsDir)) return [];
  return readdirSync(soundsDir, { recursive: true })
    .map((name) => 'sounds/' + String(name).replaceAll('\\', '/'))
    .filter((name) => name.endsWith('.mp3'))
    .sort();
}

// sounds/ лежит рядом со собранной игрой: владелец заменяет MP3, не трогая HTML.
function copySounds() {
  /** @type {import('vite').ResolvedConfig | null} */
  let config = null;
  return {
    name: 'bajaj-go-copy-sounds',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    closeBundle() {
      if (!config || !existsSync(soundsDir)) return;
      const outDir = resolve(config.root, config.build.outDir);
      cpSync(soundsDir, join(outDir, 'sounds'), { recursive: true });
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const isWeb = mode === 'web';
  return {
    base: isWeb ? './' : undefined,
    define: {
      __BUILD_TIME__: JSON.stringify(command === 'build' ? new Date().toISOString() : ''),
      __CHANGELOG__: JSON.stringify(readGitChangelog()),
      // bajaj-go.html живёт рядом с папкой sounds/, куда MP3 добавляют без сборки: там список неизвестен.
      __SOUND_FILES__: JSON.stringify(command === 'build' && !isWeb ? null : soundFiles()),
    },
    plugins: [
      !isWeb && viteSingleFile({ useRecommendedBuildConfig: true, outputFileName: 'bajaj-go.html' }),
      copySounds(),
    ].filter(Boolean),
    server: {
      port: 5173,
      strictPort: false,
      // В каталоге проекта работают инструменты с собственным профилем браузера
      // (.tmp-build/bajaj-probe-*): Windows держит его файлы залоченными,
      // и вотчер падает с EBUSY, убивая dev-сервер.
      watch: {
        ignored: ['**/.tmp-build/**', '**/dist/**'],
      },
    },
    build: isWeb
      ? {
          outDir: 'dist',
          emptyOutDir: true,
          chunkSizeWarningLimit: 700,
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.includes('node_modules/three/')) return 'three';
                if (id.includes('node_modules/@awesome.me/')) return 'webawesome';
              },
            },
          },
        }
      : {
          outDir: 'dist',
          emptyOutDir: true,
          cssCodeSplit: false,
          assetsInlineLimit: 100000000,
        },
  };
});
