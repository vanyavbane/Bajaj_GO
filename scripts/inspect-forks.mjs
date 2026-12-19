/**
 * Визуальный инспектор Road & Fork Lab (/fork-lab.html).
 * Запускает Vite + headless Chrome, прогоняет все 4 пресета ветвления
 * (rightExit90, rightExit45, leftExit45, yFork) в ракурсах overhead, closeup
 * и wireframe, проверяет отсутствие ошибок и сварку вершин, и сохраняет кадры
 * в .tmp-inspect/forks/.
 */

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromeBin, connect, freePort, root, waitFor } from './headless.mjs';

const OUT_DIR = join(root, '.tmp-inspect', 'forks');
const PRESETS = ['rightExit90', 'rightExit45', 'leftExit45', 'yFork'];

const SHOTS = [
  { preset: 'rightExit90', cam: 'overhead', wire: false, file: '01-right90-overhead.jpg' },
  { preset: 'rightExit90', cam: 'closeup', wire: false, file: '02-right90-closeup.jpg' },
  { preset: 'rightExit90', cam: 'closeup', wire: true, file: '03-right90-wireframe.jpg' },
  { preset: 'rightExit45', cam: 'overhead', wire: false, file: '04-right45-overhead.jpg' },
  { preset: 'leftExit45', cam: 'overhead', wire: false, file: '05-left45-overhead.jpg' },
  { preset: 'yFork', cam: 'overhead', wire: false, file: '06-yfork-overhead.jpg' },
  { preset: 'yFork', cam: 'closeup', wire: false, file: '07-yfork-closeup.jpg' },
];

await mkdir(OUT_DIR, { recursive: true });
const port = await freePort(5240);
const debugPort = await freePort(9350);
const profile = await mkdtemp(join(tmpdir(), 'bajaj-forks-'));

const vite = spawn('npx', ['vite', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const ciFlags = (process.platform === 'linux' || process.env.CI)
  ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : [];
const chrome = spawn(chromeBin, [
  '--headless=new',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  '--window-size=1280,800',
  '--no-first-run',
  '--disable-sync',
  ...ciFlags,
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });

async function stop() {
  vite.kill('SIGTERM');
  chrome.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 350));
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

try {
  await Promise.all([
    waitFor(vite.stdout, 'Local:', 20000),
    waitFor(chrome.stderr, 'DevTools listening', 20000),
  ]);
  const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('Chrome не открыл вкладку');
  const cdp = connect(page.webSocketDebuggerUrl);
  await cdp.opened;
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/fork-lab.html` });

  const started = Date.now();
  let ready = false;
  while (Date.now() - started < 12000) {
    ready = await cdp.evaluate(`Boolean(document.querySelector('#viewport canvas') && document.querySelector('#stats')?.textContent?.includes('weld'))`);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!ready) throw new Error('fork-lab.html не инициализировался за 12 с');

  for (const shot of SHOTS) {
    const stats = await cdp.evaluate(`(() => {
      const sel = document.getElementById('preset');
      if (sel.value !== ${JSON.stringify(shot.preset)}) {
        sel.value = ${JSON.stringify(shot.preset)};
        sel.dispatchEvent(new Event('change'));
      }
      const wire = document.getElementById('chk-wire');
      if (wire.checked !== ${JSON.stringify(shot.wire)}) {
        wire.checked = ${JSON.stringify(shot.wire)};
        wire.dispatchEvent(new Event('change'));
      }
      const btn = document.querySelector('#cams button[data-cam=${JSON.stringify(shot.cam)}]');
      if (btn) btn.click();
      return document.getElementById('stats').textContent;
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    const outPath = join(OUT_DIR, shot.file);
    await writeFile(outPath, Buffer.from(data, 'base64'));
    console.log(`saved ${shot.file} (${shot.preset} / ${shot.cam}${shot.wire ? ' / wire' : ''})`);
    if (!stats.includes('0.0000 / 0.0000')) {
      throw new Error(`Ожидалась нулевая ошибка сварки для ${shot.preset}, получено:\n${stats}`);
    }
  }

  if (cdp.errors.length > 0) {
    throw new Error(`Ошибки JS в fork-lab.html:\n${cdp.errors.join('\n')}`);
  }
  console.log(`OK: все ${SHOTS.length} кадров (${PRESETS.length} пресета) сняты в ${OUT_DIR}`);
} finally {
  await stop();
}
