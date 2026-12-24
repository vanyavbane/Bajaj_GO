const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const c = await connect();
  const { evaluate, ws } = c;
  await evaluate(`(() => { window.__bajaj.G.renderSettings('debug'); return true; })()`);
  await wait(300);
  const found = await evaluate(`(() => {
    const b = document.getElementById('debug-open-fork-lab');
    return { exists: !!b, label: b?.textContent?.trim() };
  })()`, true);
  console.log('button:', JSON.stringify(found));
  await evaluate(`(() => { document.getElementById('debug-open-fork-lab')?.click(); return true; })()`);
  await wait(800);
  const state = await evaluate(`(() => ({
    url: location.href, forkLab: !!document.querySelector('#fork-lab'),
    errors: window.__bajaj.errors.slice(-3)
  }))()`, true);
  console.log('after click:', JSON.stringify(state));
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
