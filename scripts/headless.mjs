import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const candidates =
    process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : process.platform === 'win32'
        ? [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const bin of candidates) {
    if (bin && existsSync(bin)) return bin;
  }
  return candidates[0];
}

export const chromeBin = findChrome();
export const root = fileURLToPath(new URL('..', import.meta.url));

export function freePort(start) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(freePort(start + 1)));
    server.listen(start, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : start;
      server.close(() => resolve(port));
    });
  });
}

/**
 * Браузеры и серверы, которые ещё работают. Проверка может упасть или быть прервана в любом месте:
 * без этого Chrome с игрой оставался жить и тормозил все следующие запуски.
 */
const children = new Set();

function launch(command, args) {
  const child = spawn(command, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

process.on('exit', () => {
  for (const child of children) child.kill('SIGKILL');
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM']) process.on(signal, () => process.exit(1));

/** Ждёт строку в выводе процесса; если процесс умер раньше, сразу показывает, что он написал. */
export function waitFor(child, pattern, timeoutMs) {
  return new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(
      () => reject(new Error(`нет строки «${pattern}», вывод: ${text.trim().slice(-600) || 'пусто'}`)),
      timeoutMs
    );
    const onData = (chunk) => {
      // На CI вывод Vite цветной: «Local» и двоеточие разделены кодом цвета.
      text += stripVTControlCharacters(chunk.toString());
      if (text.includes(pattern)) {
        clearTimeout(timer);
        child.stdout.off('data', onData);
        child.stderr.off('data', onData);
        resolve(text);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`процесс вышел с кодом ${code} до «${pattern}»: ${text.trim().slice(-600)}`));
    });
  });
}

export function connect(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      const detail = msg.params.exceptionDetails;
      errors.push(detail.exception?.description || detail.text);
    }
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  function send(method, params = {}, timeout = 8000) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`timeout ${method}`));
      }, timeout);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression, timeout = 8000) {
    const result = await send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
      },
      timeout
    );
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails;
      throw new Error(detail.text + ' ' + (detail.exception?.description || ''));
    }
    return result.result.value;
  }
  return { ws, opened, send, evaluate, errors };
}

/**
 * Собирает dist/ один раз, если BAJAJ_BUILT не выставлен, и ставит BAJAJ_BUILT=1.
 * Вызывается в начале браузерных проверок (smoke, frames, calls, shots).
 */
export function ensureBuilt() {
  if (process.env.BAJAJ_BUILT === '1') return;
  const build = spawnSync('npm', ['run', '-s', 'build'], { cwd: root, encoding: 'utf8' });
  if (build.status !== 0) {
    console.error(build.stderr || build.stdout || 'сборка упала');
    process.exit(1);
  }
  process.env.BAJAJ_BUILT = '1';
}

/**
 * Поднимает Vite и безголовый Chrome, открывает игру с ?debug=1 и ждёт window.__bajaj.
 * Возвращает канал CDP и stop(). Кадры в безголовом Chrome идут в реальном времени.
 *
 * На dev-сервере правка любого файла игры перезагружает страницу посреди прогона.
 * С BAJAJ_BUILT=1 открывается dist/bajaj-go.html (npm run build заранее): правки
 * исходников прогону не мешают, и проверяется ровно то, что уедет на сайт.
 *
 * opts.cores — подменить navigator.hardwareConcurrency: 2 ядра — слабое устройство.
 * opts.still — не рисовать кадры: игра только перематывается, шейдеры не собираются.
 * opts.dev — исходники через dev-сервер, даже если BAJAJ_BUILT=1.
 * opts.portShift — сдвиг портов, чтобы несколько игр поднимались одновременно.
 */
export async function openGame(opts = {}) {
  const built = process.env.BAJAJ_BUILT === '1' && !opts.dev;
  const shift = opts.portShift || 0;
  const port = await freePort(5221 + shift);
  const debugPort = await freePort(9335 + shift);
  const profile = await mkdtemp(join(tmpdir(), 'bajaj-scene-'));
  // --bypass-lock: Vite пускает один процесс на проект, а здесь их несколько сразу
  // (и npm run dev может быть открыт). Порт у каждого свой.
  // Vite запускается напрямую, а не через npx: так его видно и можно закрыть.
  const viteArgs = [join(root, 'node_modules/vite/bin/vite.js'), ...(built ? ['preview'] : []), '--port', String(port)];
  viteArgs.push('--host', '127.0.0.1', '--strictPort', '--bypass-lock');
  const vite = launch(process.execPath, viteArgs);
  const ciFlags =
    process.platform === 'linux' || process.env.CI
      ? [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--use-gl=angle',
          '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader',
          // Без видеокарты кадр стоит столько, сколько в нём пикселей: 1280×800 — больше секунды.
          '--window-size=640,400',
        ]
      : [];
  const chrome = launch(chromeBin, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--window-size=1280,800',
    '--no-first-run',
    '--disable-sync',
    ...ciFlags,
    'about:blank',
  ]);

  /** Сразу SIGKILL: по SIGTERM Vite ждёт закрытия соединений, и проверка висит уже после ответа. */
  async function stop() {
    const closed = [vite, chrome].map((child) => child.exitCode === null && once(child, 'exit'));
    vite.kill('SIGKILL');
    chrome.kill('SIGKILL');
    await Promise.all(closed);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {});
  }

  try {
    await Promise.all([waitFor(vite, 'Local:', 20000), waitFor(chrome, 'DevTools listening', 20000)]);
    const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
    const page = targets.find((item) => item.type === 'page');
    if (!page) throw new Error('Chrome не открыл вкладку');
    const cdp = connect(page.webSocketDebuggerUrl);
    await cdp.opened;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    if (opts.cores) await cdp.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: opts.cores });
    // Для сайта (npm run build:web) в dist/ лежит index.html, для одного файла — bajaj-go.html.
    const single = existsSync(join(root, 'dist/bajaj-go.html'));
    if (opts.still)
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
    const page0 = built ? (single ? 'bajaj-go.html' : 'index.html') : '';
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/${page0}?debug=1` });

    const started = Date.now();
    let ready = false;
    while (Date.now() - started < 12000) {
      ready = await cdp.evaluate(`!!window.__bajaj && !!document.querySelector('#mm-start')`, 30000);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw new Error('окно __bajaj не появилось');
    return { cdp, port, stop };
  } catch (err) {
    await stop();
    throw err;
  }
}

/** Открывает игру, отдаёт её `run` и закрывает, чем бы он ни кончился. */
export async function withGame(run, opts) {
  const { cdp, stop } = await openGame(opts);
  try {
    return await run(cdp);
  } finally {
    cdp.ws.close();
    await stop();
  }
}

/** Итог проверки: список провалов и код 1 или «<имя> ok». */
export function report(name, failures) {
  if (failures.length) {
    console.error('ПРОВАЛ:\n' + failures.join('\n'));
    process.exit(1);
  }
  console.log(name + ' ok');
}

/** Пресет графики из командной строки: `npm run calls -- low`. */
export function presetArg() {
  return ['low', 'medium', 'high', 'ultra'].includes(process.argv[2]) ? process.argv[2] : 'high';
}
