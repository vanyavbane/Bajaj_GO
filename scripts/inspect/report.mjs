/**
 * Генератор HTML-отчёта (contact sheet) для визуального инспектора:
 * собирает все скриншоты в удобную сетку с кликом-увеличением,
 * автоматическими проверками инвариантов и таблицей кусков дороги.
 */

function esc(str) {
  return String(str).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/**
 * Автоматические проверки инвариантов развязки по собранному снимку.
 * @param {any} meta
 * @returns {{ ok: boolean, label: string, detail: string }[]}
 */
export function runChecks(meta) {
  const checks = [];
  const errors = meta.errors || [];
  checks.push({
    ok: errors.length === 0,
    label: 'Ошибки консоли',
    detail: errors.length ? errors.join('; ') : '0 ошибок',
  });

  if (meta.rampId && meta.drawn) {
    const rampChunks = meta.drawn.filter((d) => d.roadId === meta.rampId).sort((a, b) => a.from - b.from);
    const first = rampChunks[0];
    const overlapsGore = !!first && first.from <= meta.rampGoreS;
    checks.push({
      ok: overlapsGore,
      label: 'Стык H1 → R2 без дыры',
      detail: first
        ? `R2 от ${first.from.toFixed(1)} м (gore=${meta.rampGoreS.toFixed(1)} м)`
        : 'куски R2 не построены',
    });
  }

  if (typeof meta.drawCalls === 'number') {
    checks.push({
      ok: meta.drawCalls <= 750,
      label: 'Бюджет draw calls',
      detail: `${meta.drawCalls} вызовов (бюджет 750)`,
    });
  }

  if (typeof meta.bridgeClearance === 'number') {
    checks.push({
      ok: meta.bridgeClearance >= 5.5,
      label: 'Просвет под мостом',
      detail: `${meta.bridgeClearance.toFixed(2)} м (мин. 5.5 м)`,
    });
  }

  return checks;
}

/**
 * Собирает автономный HTML-файл с сеткой скриншотов и диагностикой.
 * @param {any} meta
 * @param {Record<string, { fileName: string, title: string, desc: string }>} cards
 * @param {{ ok: boolean, label: string, detail: string }[]} checks
 */
export function renderHtmlReport(meta, cards, checks) {
  const badges = checks
    .map(
      (c) => `
    <div class="badge ${c.ok ? 'ok' : 'fail'}">
      <b>${c.ok ? 'OK' : 'FAIL'}</b> · ${esc(c.label)}: <span>${esc(c.detail)}</span>
    </div>`
    )
    .join('');

  const grid = Object.entries(cards)
    .map(
      ([key, c]) => `
    <figure class="card">
      <a href="./${esc(c.fileName)}" target="_blank">
        <img src="./${esc(c.fileName)}" alt="${esc(c.title)}" loading="lazy">
      </a>
      <figcaption>
        <strong>${esc(c.title)}</strong> <code>${esc(key)}</code>
        <p>${esc(c.desc)}</p>
      </figcaption>
    </figure>`
    )
    .join('');

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>bajaj GO — Interchange Inspector</title>
<style>
  :root { --bg: #0b0e14; --card: #131924; --border: #263145; --text: #e2e8f0; --muted: #94a3b8; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; background: var(--bg); color: var(--text); font: 13px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 14px; }
  h1 { margin: 0; font-size: 16px; color: #38bdf8; }
  .meta { color: var(--muted); }
  .checks { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
  .badge { padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border); background: var(--card); }
  .badge.ok b { color: #22c55e; }
  .badge.fail { border-color: #ef4444; }
  .badge.fail b { color: #ef4444; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 14px; }
  .card { margin: 0; background: var(--card); border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
  .card img { width: 100%; display: block; background: #000; }
  .card figcaption { padding: 10px 12px; }
  .card p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
  code { color: #7dd3fc; }
  details { margin-top: 18px; background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; }
  pre { margin: 8px 0 0; overflow-x: auto; color: #cbd5e1; font-size: 11px; }
</style>
</head>
<body>
<header>
  <h1>bajaj GO · Инспектор развязки (${esc(meta.hostId)} → ${esc(meta.rampId || '—')})</h1>
  <div class="meta">tod=${esc(meta.opts.tod)} · wet=${esc(meta.opts.wet)} · wireframe=${esc(meta.opts.wireframe)} · ${esc(meta.timestamp)}</div>
</header>
<section class="checks">${badges}</section>
<main class="grid">${grid}</main>
<details>
  <summary>Сырая телеметрия и список кусков (${(meta.drawn || []).length})</summary>
  <pre>${esc(JSON.stringify(meta, null, 2))}</pre>
</details>
</body>
</html>
`;
}
