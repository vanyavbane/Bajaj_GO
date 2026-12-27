// Модульный визуальный инспектор дорог и развязок.
// Сохраняет все скриншоты + HTML-отчёт (contact sheet) с автоматическими проверками.
//
// Примеры запуска:
//   npm run inspect:ix
//   npm run inspect:ix -- --shots=gore-closeup,gore-overhead --wireframe
//   npm run inspect:ix -- --tod=night --wet=1 --open
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openGame, root } from './headless.mjs';
import { renderHtmlReport, runChecks } from './inspect/report.mjs';
import { DEFAULT_SHOTS, SHOT_PRESETS, TOD_PRESETS } from './inspect/shots.mjs';

function parseArgs(argv) {
  const opts = {
    shots: DEFAULT_SHOTS,
    tod: 'day',
    wet: 0,
    wireframe: false,
    built: process.env.BAJAJ_BUILT === '1',
    open: false,
    zone: 0,
    outDir: join(root, '.tmp-inspect', 'latest'),
  };
  for (const arg of argv) {
    if (arg === '--wireframe') opts.wireframe = true;
    else if (arg === '--built') opts.built = true;
    else if (arg === '--dev') opts.built = false;
    else if (arg === '--open') opts.open = true;
    else if (arg.startsWith('--zone=')) opts.zone = Math.max(0, Math.floor(Number(arg.slice('--zone='.length)) || 0));
    else if (arg.startsWith('--shots=')) {
      const list = arg
        .slice('--shots='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      opts.shots = list.includes('all') ? DEFAULT_SHOTS : list.filter((s) => s in SHOT_PRESETS);
    } else if (arg.startsWith('--tod=')) {
      opts.tod = arg.slice('--tod='.length);
    } else if (arg.startsWith('--wet=')) {
      opts.wet = Math.max(0, Math.min(1, Number(arg.slice('--wet='.length)) || 0));
    } else if (arg.startsWith('--out=')) {
      opts.outDir = resolve(root, arg.slice('--out='.length));
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.built) process.env.BAJAJ_BUILT = '1';
const todValue = opts.tod in TOD_PRESETS ? TOD_PRESETS[opts.tod] : Number(opts.tod) || TOD_PRESETS.day;

const activePresets = opts.shots.map((name) => [name, SHOT_PRESETS[name]]);
const shotSpecExpr = `{${activePresets.map(([k, v]) => `${JSON.stringify(k)}: ${v.camera}`).join(',')}}`;

const { cdp, stop } = await openGame();

try {
  const raw = await cdp.evaluate(
    `(async () => {
    const B = window.__bajaj, G = B.G;
    B.startGame();

    // Проматываем до нужной зоны (--zone=0|1|2|3), чтобы инспектировать любой тип развилки.
    for (let hop = 0; hop < ${opts.zone}; hop++) {
      const cur = G.roads.interchange();
      if (!cur) break;
      B.teleport(G.playerS + (cur.zone.endS - G.roads.ride.s) + 120, 2);
      for (let i = 0; i < 6; i++) B.fastForward(1 / 60);
    }

    // Подъезжаем к целевой развязке, чтобы сеть её положила.
    const ix0 = G.roads.interchange();
    if (!ix0) return JSON.stringify({ error: 'развязка не найдена' });
    B.teleport(G.playerS + ix0.divergeIn - 40, 2);
    for (let i = 0; i < 6; i++) B.fastForward(1 / 60);

    const ix = G.roads.interchange();
    const host = ix.host;
    const ramp = ix.ramp;
    const goreS = ix.zone.goreS;
    const rampGoreS = ix.rampGoreS;
    const nose = ix.zone.nose();

    // Встаём прямо перед клином, чтобы все ближние куски построились.
    B.teleport(G.playerS + ix.goreIn - 18, host.section(goreS - 18).right - 2.3);
    for (let i = 0; i < 10; i++) B.fastForward(1 / 60);

    // Освещение, погода и опциональный wireframe-режим.
    B.holdTimeOfDay(${todValue});
    if (${opts.wet} > 0 && B.forceWeather) {
      B.forceWeather(true);
      B.weather.wet = ${opts.wet};
    }
    // Небо и свет берут время суток в кадре симуляции.
    const settle = () => { for (let i = 0; i < 40; i++) { G.speed = 0; B.fastForward(1 / 60); } };
    settle();
    const wired = [];
    if (${opts.wireframe}) {
      const roadsGroup = G.scene.getObjectByName('roads');
      roadsGroup?.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if ('wireframe' in m && !m.wireframe) {
            m.wireframe = true;
            wired.push(m);
          }
        }
      });
    }

    // Замер draw calls с основной камеры.
    const R = G.renderer;
    const prevAuto = R.info.autoReset;
    R.info.autoReset = false;
    R.info.reset();
    R.render(G.scene, G.camera);
    const drawCalls = R.info.render.calls;
    R.info.autoReset = prevAuto;

    // Свободная мировая камера для всех ракурсов.
    const dbgCam = G.camera.clone();
    dbgCam.parent = null;
    dbgCam.layers.enableAll();
    const snap = (spec) => {
      dbgCam.fov = spec.fov ?? 54;
      dbgCam.aspect = G.camera.aspect;
      dbgCam.near = 0.2;
      dbgCam.far = 2000;
      const up = spec.up ?? [0, 1, 0];
      dbgCam.up.set(up[0], up[1], up[2]);
      dbgCam.position.set(spec.pos.x, spec.pos.y, spec.pos.z);
      dbgCam.lookAt(spec.look.x, spec.look.y, spec.look.z);
      dbgCam.updateProjectionMatrix();
      dbgCam.updateMatrixWorld(true);
      G.renderer.render(G.scene, dbgCam);
      return G.renderer.domElement.toDataURL('image/jpeg', 0.9);
    };

    const pGore = host.embed(goreS, nose.lat);
    const pPose = host.pose(goreS);
    const ctx = {
      ix, host, ramp, goreS, rampGoreS, nose, pGore, pPose,
      rel(origin, pose, forward, up, right) {
        return {
          x: origin.x + pose.fx * forward + pose.rx * right,
          y: origin.y + up,
          z: origin.z + pose.fz * forward + pose.rz * right,
        };
      },
    };

    const builders = ${shotSpecExpr};
    const shots = {};
    const farShots = ${JSON.stringify(activePresets.filter(([, v]) => v.atMerge).map(([k]) => k))};
    // Слияние далеко от клина: туда надо доехать, иначе полотно там ещё не построено.
    const toMerge = () => {
      for (let i = 0; i < 300 && G.roads.ride.roadId !== ramp.id; i++) { G.speed = 60; B.fastForward(1 / 60); }
      B.teleport(G.playerS + (ix.zone.laid.merge.rampEnd - G.roads.ride.s) - 10, 0);
      settle();
    };
    const order = Object.entries(builders).sort(([a], [b]) => farShots.includes(a) - farShots.includes(b));
    let moved = false;
    for (const [name, fn] of order) {
      if (farShots.includes(name) && !moved) { toMerge(); moved = true; }
      const spec = fn(ctx);
      if (spec) shots[name] = snap(spec);
    }
    for (const m of wired) m.wireframe = false;

    const crossing = ix.zone.laid?.crossing;
    const drawn = G.roadChunks.drawn().filter((d) => d.roadId === host.id || (ramp && d.roadId === ramp.id));
    return JSON.stringify({
      hostId: host.id,
      rampId: ramp?.id ?? null,
      goreS,
      rampGoreS,
      drawCalls,
      bridgeClearance: crossing ? crossing.clearance() : null,
      drawn,
      errors: B.errors || [],
      shots,
    });
  })()`,
    30000
  );

  const report = JSON.parse(raw);
  if (report.error) throw new Error(report.error);

  await mkdir(opts.outDir, { recursive: true });
  const cards = {};
  for (const [name, dataUrl] of Object.entries(report.shots || {})) {
    const fileName = `${name}.jpg`;
    await writeFile(join(opts.outDir, fileName), Buffer.from(dataUrl.split(',')[1], 'base64'));
    cards[name] = { fileName, title: SHOT_PRESETS[name].title, desc: SHOT_PRESETS[name].desc };
  }

  const { shots: _s, ...meta } = report;
  meta.errors = [...(meta.errors || []), ...cdp.errors];
  meta.opts = { tod: opts.tod, wet: opts.wet, wireframe: opts.wireframe, built: opts.built };
  meta.timestamp = new Date().toISOString();

  const checks = runChecks(meta);
  const htmlPath = join(opts.outDir, 'index.html');
  await writeFile(htmlPath, renderHtmlReport(meta, cards, checks));
  await writeFile(join(opts.outDir, 'report.json'), JSON.stringify({ meta, checks }, null, 2));

  console.log(`\nИнспектор развязки → ${htmlPath}`);
  for (const c of checks) {
    console.log(`  ${c.ok ? 'OK  ' : 'FAIL'}  ${c.label}: ${c.detail}`);
  }
  console.log(`  Кадров: ${Object.keys(cards).length} (${Object.keys(cards).join(', ')})`);

  if (opts.open && process.platform === 'darwin') {
    spawn('open', [htmlPath], { stdio: 'ignore', detached: true }).unref();
  }
  if (checks.some((c) => !c.ok)) process.exitCode = 1;
} finally {
  cdp.ws.close();
  await stop();
}
