const url = 'https://vanyavbane.github.io/Bajaj_GO/';
(async () => {
  const html = await (await fetch(url, { cache: 'no-store' })).text();
  const times = [...html.matchAll(/2026-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g)].map((m) => m[0]);
  const markers = ['splitCommitWeightAtS', 'roadShellKeyAt', 'forkView', 'onExitLane']
    .filter((s) => html.includes(s));
  const deployment = await (await fetch('https://api.github.com/repos/vanyavbane/Bajaj_GO/deployments?per_page=1')).json();
  console.log(JSON.stringify({
    bytes: Buffer.byteLength(html),
    buildTimes: [...new Set(times)].slice(0, 5),
    markers,
    deployment: deployment.map((d) => ({ sha: d.sha, ref: d.ref, environment: d.environment, created_at: d.created_at }))
  }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
