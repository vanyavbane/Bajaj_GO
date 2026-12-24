const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const c = await connect();
  const { send, evaluate, ws } = c;
  const events = [];
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      events.push('EXC ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      events.push('ERR ' + msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Log.entryAdded') {
      events.push('LOG[' + msg.params.entry.level + '] ' + msg.params.entry.text);
    }
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.reload');
  await wait(6000);
  const state = await evaluate(`(() => ({
    readyState: document.readyState,
    hasBajaj: !!window.__bajaj,
    hasStart: !!document.getElementById('mm-start'),
    text: (document.body.innerText || '').slice(0, 300),
    scripts: Array.from(document.scripts).map(s => s.src || 'inline').slice(0, 6),
    href: location.href
  }))()`, true);
  console.log(JSON.stringify(state, null, 2));
  console.log('events:\n' + events.slice(0, 30).join('\n'));
  ws.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
