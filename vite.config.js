import { cpSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const soundsDir = fileURLToPath(new URL('./sounds', import.meta.url));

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
