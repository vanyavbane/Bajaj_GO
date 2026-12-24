const runs = [46129749910, 46129749629];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = Date.now() + 180000;

(async () => {
  let done = [];
  while (Date.now() < until) {
    const statuses = await Promise.all(runs.map(async (id) => {
      const r = await fetch(`https://api.github.com/repos/vanyavbane/Bajaj_GO/actions/runs/${id}`);
      const j = await r.json();
      return { id, name: j.name, status: j.status, conclusion: j.conclusion, html_url: j.html_url };
    }));
    done = statuses;
    if (statuses.every((s) => s.status === 'completed')) break;
    await sleep(5000);
  }
  console.log(JSON.stringify(done, null, 2));
  process.exit(done.every((s) => s.conclusion === 'success') ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
