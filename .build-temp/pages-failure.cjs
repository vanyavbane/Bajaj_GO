(async () => {
  const r = await fetch('https://api.github.com/repos/vanyavbane/Bajaj_GO/actions/runs/46129749629/jobs');
  const j = await r.json();
  console.log(JSON.stringify((j.jobs || []).map((job) => ({
    name: job.name,
    conclusion: job.conclusion,
    steps: (job.steps || []).filter((s) => s.conclusion !== 'success').map((s) => ({ name: s.name, conclusion: s.conclusion }))
  })), null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
