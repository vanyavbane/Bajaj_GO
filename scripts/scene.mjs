import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openGame } from './headless.mjs';

const { cdp, stop } = await openGame();
try {
  const menu = await cdp.evaluate(`window.__bajaj.snapshot()`);
  const ride = await cdp.evaluate(`window.__bajaj.ride(1000)`, 15000);
  const frame = await cdp.evaluate(`window.__bajaj.frame()`, 15000);
  const file = join(tmpdir(), 'bajaj-scene.jpg');
  const bytes = Buffer.from(frame.slice(frame.indexOf(',') + 1), 'base64');
  await writeFile(file, bytes);
  await cdp.evaluate(`window.__bajaj.setKeys({ gas: true, right: true, left: false, brake: false })`);
  await new Promise((r) => setTimeout(r, 700));
  const wall = await cdp.evaluate(`window.__bajaj.snapshot()`);
  await cdp.evaluate(`window.__bajaj.setKeys({ gas: false, right: false })`);
  const moved = ride.trace[ride.trace.length - 1].s - ride.trace[0].s;
  console.log(JSON.stringify({
    menu: { fps: menu.fps, calls: menu.render.calls, triangles: menu.render.triangles, scene: menu.scene, errors: menu.errors },
    ride: { speed: ride.snapshot.speed, playerS: ride.snapshot.playerS, lane: ride.snapshot.lane, camera: ride.snapshot.camera, trace: ride.trace, errors: ride.snapshot.errors },
    wall: { speed: wall.speed, lane: wall.lane, playerS: wall.playerS },
    moved,
    frame: file,
    pageErrors: cdp.errors
  }, null, 2));
  const replay = await cdp.evaluate(`window.__bajaj.replayAfterMenu()`);
  await new Promise((r) => setTimeout(r, 400));
  const afterReplay = await cdp.evaluate(`window.__bajaj.exitHint()`);
  const feed = await cdp.evaluate(`window.__bajaj.feed('КОМБО ×2 · +50 ₽', 'combo', 2)`);
  const fastInside = await cdp.evaluate(`window.__bajaj.placeAtExit('before', 80)`);
  await new Promise((r) => setTimeout(r, 80));
  const fast = await cdp.evaluate(`window.__bajaj.exitHint()`);
  const slowBefore = await cdp.evaluate(`window.__bajaj.placeAtExit('before', 40)`);
  await new Promise((r) => setTimeout(r, 80));
  const paced = await cdp.evaluate(`window.__bajaj.exitHint()`);
  const slowInside = await cdp.evaluate(`window.__bajaj.placeAtExit(true, 40)`);
  await new Promise((r) => setTimeout(r, 300));
  const hit = await cdp.evaluate(`window.__bajaj.exitHint()`);
  if (fast.modal || !fast.fast || paced.modal || !paced.slow || !hit.modal) {
    throw new Error(`съезд по скорости: быстро ${fast.modal}/${fast.fast} ${fast.how}, до коробки ${paced.modal}/${paced.slow} ${paced.how}, медленно ${hit.modal}`);
  }
  const exitFrame = await cdp.evaluate(`window.__bajaj.frame()`, 15000);
  const exitFile = join(tmpdir(), 'bajaj-exit.jpg');
  await writeFile(exitFile, Buffer.from(exitFrame.slice(exitFrame.indexOf(',') + 1), 'base64'));
  const pageShot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
  const pageFile = join(tmpdir(), 'bajaj-exit-page.jpg');
  await writeFile(pageFile, Buffer.from(pageShot.data, 'base64'));
  console.log(JSON.stringify({
    replay, afterReplay, feed, fastInside, fast, slowBefore, paced, slowInside, hit, exitFile, pageFile
  }, null, 2));
  cdp.ws.close();
} finally {
  await stop();
}
