const runId = 48947105209;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`https://api.github.com/repos/vanyavbane/Bajaj_GO/actions/runs/${runId}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'bajaj-ci-check' }
    });
    const run = await res.json();
    console.log(new Date().toISOString(), run.status, run.conclusion || '', run.html_url);
    if (run.status === 'completed') {
      const jobsRes = await fetch(`https://api.github.com/repos/vanyavbane/Bajaj_GO/actions/runs/${runId}/jobs`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'bajaj-ci-check' }
      });
      const jobs = await jobsRes.json();
      for (const job of jobs.jobs || []) {
        console.log('job', job.name, job.status, job.conclusion);
        for (const step of job.steps || []) console.log('  step', step.number, step.name, step.status, step.conclusion || '');
      }
      process.exit(run.conclusion === 'success' ? 0 : 1);
    }
    await wait(10000);
  }
  console.error('timeout waiting for CI');
  process.exit(2);
})().catch((e) => { console.error(e); process.exit(3); });
