/* =========================================================================
 * ОТЛАДОЧНЫЙ СТЕНД ФИЗИКИ НА ЖИВОМ ДВИЖКЕ ИГРЫ (?lab=1 или Shift+P в dev)
 * -------------------------------------------------------------------------
 * Работает прямо поверх настоящей 3D-игры: тот же мотоцикл, трасса, развилки,
 * погода и движок (bike.ts, suspension.ts, surface.ts). В прод-сборку не
 * попадает (динамический импорт под import.meta.env.DEV в js/main.ts).
 * ========================================================================= */
import { DEFAULT_STEER_TUNING, STEER_TUNING } from '../engine/ride/bike.js';
import type { SteerTuning } from '../engine/ride/bike.js';
import { G } from '../state.js';
import { weather } from '../weather.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { startGame } from '../ui/run.js';
import { motion } from '../loop/ride.js';
import { within } from '../el.js';

interface SliderDef {
  key: keyof SteerTuning;
  label: string;
  min: number;
  max: number;
  step: number;
  fmt?: (v: number) => string;
}

const SLIDERS: readonly SliderDef[] = [
  { key: 'respSlow', label: 'Отклик (город)', min: 2.0, max: 12.0, step: 0.2 },
  { key: 'respFast', label: 'Отклик (трасса)', min: 1.5, max: 10.0, step: 0.2 },
  { key: 'latSpeedSlow', label: 'Бок. скор. (город)', min: 2.0, max: 10.0, step: 0.2 },
  { key: 'latSpeedFast', label: 'Бок. скор. (трасса)', min: 3.5, max: 14.0, step: 0.2 },
  { key: 'latInertiaSlow', label: 'Плавность (город)', min: 2.5, max: 14.0, step: 0.2 },
  { key: 'latInertiaFast', label: 'Плавность (трасса)', min: 2.0, max: 12.0, step: 0.2 },
  { key: 'nonlinearExp', label: 'Прогрессия руля', min: 1.0, max: 2.2, step: 0.04, fmt: (v) => v.toFixed(2) },
  { key: 'gripScale', label: 'Сцепление шин', min: 0.45, max: 1.6, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: 'slideThreshold', label: 'Порог срыва', min: 0.65, max: 1.35, step: 0.02, fmt: (v) => v.toFixed(2) },
];

const PANEL_CSS = `
#plab-panel {
  position: fixed; top: 12px; right: 12px; z-index: 9999; width: 292px;
  max-height: calc(100vh - 24px); overflow-y: auto;
  background: rgba(11, 15, 24, 0.90); color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, 0.28); border-radius: 6px;
  font: 12px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
  padding: 10px 12px; box-shadow: 0 12px 32px rgba(0,0,0,0.45);
  user-select: none;
}
#plab-panel[hidden] { display: none; }
#plab-panel .plab-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid rgba(148,163,184,0.2);
}
#plab-panel .plab-title { font-weight: 700; color: #38bdf8; letter-spacing: 0.05em; }
#plab-panel .plab-close {
  background: none; border: 1px solid rgba(148,163,184,0.3); color: #cbd5e1;
  border-radius: 3px; padding: 1px 6px; cursor: pointer; font: inherit;
}
#plab-panel .plab-tel {
  background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(51,65,85,0.7);
  border-radius: 4px; padding: 6px 8px; margin-bottom: 8px; white-space: pre;
  font-size: 11px; line-height: 1.45;
}
#plab-panel .plab-bar-wrap {
  height: 7px; background: #1e293b; border-radius: 3px; overflow: hidden; margin: 4px 0 8px;
}
#plab-panel .plab-bar { height: 100%; width: 0%; background: #22c55e; transition: width 40ms linear; }
#plab-panel .plab-row { margin: 5px 0; }
#plab-panel .plab-lbl { display: flex; justify-content: space-between; font-size: 11px; color: #cbd5e1; }
#plab-panel input[type=range] { width: 100%; margin: 2px 0 0; accent-color: #38bdf8; }
#plab-panel .plab-btns {
  display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin-top: 8px;
}
#plab-panel button.plab-btn {
  background: #1e293b; color: #e2e8f0; border: 1px solid #334155;
  border-radius: 4px; padding: 5px 6px; cursor: pointer; font: inherit; font-size: 11px;
}
#plab-panel button.plab-btn:hover { background: #334155; }
#plab-panel button.plab-btn.active { border-color: #38bdf8; color: #38bdf8; }
`;

export function initPhysicsLab(): void {
  if (document.getElementById('plab-panel')) return;

  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  document.head.appendChild(style);

  const panel = document.createElement('aside');
  panel.id = 'plab-panel';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="plab-head">
      <span class="plab-title">PHYSICS LAB (Shift+P)</span>
      <button type="button" class="plab-close" id="plab-close">×</button>
    </div>
    <div class="plab-tel" id="plab-tel">Загрузка телеметрии…</div>
    <div class="plab-lbl"><span>Загрузка сцепления (Kamm)</span><span id="plab-tr-val">0%</span></div>
    <div class="plab-bar-wrap"><div class="plab-bar" id="plab-tr-bar"></div></div>
    <div id="plab-sliders"></div>
    <div class="plab-btns">
      <button type="button" class="plab-btn" id="plab-dry">Сухо</button>
      <button type="button" class="plab-btn" id="plab-wet">Дождь (wet=1)</button>
      <button type="button" class="plab-btn" id="plab-clear">Без трафика</button>
      <button type="button" class="plab-btn" id="plab-fork">К развилке</button>
      <button type="button" class="plab-btn" id="plab-reset">Сброс</button>
      <button type="button" class="plab-btn" id="plab-copy">Copy JSON</button>
    </div>
  `;
  document.body.appendChild(panel);

  const slidersRoot = within(panel, '#plab-sliders', HTMLElement);
  const inputs = new Map<
    keyof SteerTuning,
    { input: HTMLInputElement; out: HTMLElement; fmt: (v: number) => string }
  >();

  for (const def of SLIDERS) {
    const fmt = def.fmt ?? ((v: number) => v.toFixed(1));
    const row = document.createElement('div');
    row.className = 'plab-row';
    const val = STEER_TUNING[def.key];
    row.innerHTML = `
      <div class="plab-lbl"><span>${def.label}</span><span class="plab-v">${fmt(val)}</span></div>
      <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${val}">
    `;
    const input = within(row, 'input', HTMLInputElement);
    const out = within(row, '.plab-v', HTMLElement);
    input.addEventListener('input', () => {
      const next = Number(input.value);
      STEER_TUNING[def.key] = next;
      out.textContent = fmt(next);
    });
    // Чтобы стрелки на ползунке не перехватывали руль или наоборот.
    input.addEventListener('keydown', (e) => e.stopPropagation());
    slidersRoot.appendChild(row);
    inputs.set(def.key, { input, out, fmt });
  }

  let noTraffic = false;
  const btnDry = within(panel, '#plab-dry', HTMLButtonElement);
  const btnWet = within(panel, '#plab-wet', HTMLButtonElement);
  const btnClear = within(panel, '#plab-clear', HTMLButtonElement);
  const btnFork = within(panel, '#plab-fork', HTMLButtonElement);
  const btnReset = within(panel, '#plab-reset', HTMLButtonElement);
  const btnCopy = within(panel, '#plab-copy', HTMLButtonElement);
  const btnClose = within(panel, '#plab-close', HTMLButtonElement);
  const telEl = within(panel, '#plab-tel', HTMLElement);
  const trValEl = within(panel, '#plab-tr-val', HTMLElement);
  const trBarEl = within(panel, '#plab-tr-bar', HTMLElement);

  const setWet = (w: number) => {
    weather.wet = w;
    weather.rain = w;
    weather.cloud = w;
    weather.raining = w > 0.1;
    btnDry.classList.toggle('active', w < 0.5);
    btnWet.classList.toggle('active', w >= 0.5);
  };
  btnDry.addEventListener('click', () => setWet(0));
  btnWet.addEventListener('click', () => setWet(1));
  btnClear.addEventListener('click', () => {
    noTraffic = !noTraffic;
    btnClear.classList.toggle('active', noTraffic);
  });
  btnFork.addEventListener('click', () => {
    if (!G.started) startGame();
    const ix = G.roads?.interchange();
    if (!ix) return;
    const targetS = G.playerS + Math.max(0, ix.divergeIn - 120);
    G.playerS = targetS;
    if (G.roads) G.roads.step(0);
    G.speed = Math.max(G.speed, 110);
  });
  btnReset.addEventListener('click', () => {
    Object.assign(STEER_TUNING, DEFAULT_STEER_TUNING);
    for (const [key, item] of inputs) {
      const v = STEER_TUNING[key];
      item.input.value = String(v);
      item.out.textContent = item.fmt(v);
    }
  });
  btnCopy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(JSON.stringify(STEER_TUNING, null, 2));
    btnCopy.textContent = 'Скопировано!';
    setTimeout(() => {
      btnCopy.textContent = 'Copy JSON';
    }, 1000);
  });
  btnClose.addEventListener('click', () => {
    panel.hidden = true;
  });

  window.addEventListener('keydown', (e) => {
    if (e.shiftKey && e.code === 'KeyP') {
      e.preventDefault();
      panel.hidden = !panel.hidden;
    }
  });

  // Автооткрытие при запуске через `npm run lab` (/?lab=1).
  const params = new URLSearchParams(window.location.search);
  if (params.get('lab') === '1') {
    panel.hidden = false;
    setTimeout(() => {
      if (!G.started) {
        G.cameraMode = 'third';
        startGame();
      }
    }, 250);
  }

  function tick(): void {
    requestAnimationFrame(tick);
    if (panel.hidden) return;
    if (noTraffic && G.trafficPool) {
      for (const car of G.trafficPool) {
        if (car.active && car.s != null && Math.abs(car.s - G.playerS) < 260) {
          resetTrafficVehicle(car, G.playerS + 550);
        }
      }
    }
    const leanDeg = (motion.leanAngle * 180) / Math.PI;
    const slipDeg = (motion.rearSlipAngle * 180) / Math.PI;
    const tr = motion.tractionRatio || 0;
    const slipPct = Math.round(motion.tireSlip * 100);
    const latG = motion.latAccel / 9.81;
    const susp = G.suspension;
    const wc = motion.worldContact;
    const ix = G.roads?.interchange();
    telEl.textContent =
      `скорость: ${G.speed.toFixed(0).padStart(3)} км/ч   лат. G: ${latG.toFixed(2)}\n` +
      `заклад:   ${leanDeg >= 0 ? '+' : ''}${leanDeg.toFixed(1)}°     срыв:  ${slipDeg >= 0 ? '+' : ''}${slipDeg.toFixed(1)}°\n` +
      `букс шин: ${String(slipPct).padStart(3)}%     вилка/зад: ${susp ? Math.round(susp.frontComp * 100) : 0}%/${susp ? Math.round(susp.rearComp * 100) : 0}%\n` +
      `покрытие: ${wc ? wc.surfaceKind : '—'} (μ×${wc ? wc.gripMul.toFixed(2) : '1.00'}, wet ${wc ? wc.wet.toFixed(1) : '0.0'})\n` +
      `ветер:    ${wc ? wc.crosswindMs.toFixed(1) : '0.0'} м/с  развилка: ${ix ? ix.zone.branch.kind : '—'}`;

    const pct = Math.min(100, Math.round(tr * 100));
    trValEl.textContent = `${Math.round(tr * 100)}%`;
    trBarEl.style.width = `${pct}%`;
    trBarEl.style.background = tr > STEER_TUNING.slideThreshold ? '#ef4444' : tr > 0.72 ? '#f59e0b' : '#22c55e';
  }
  requestAnimationFrame(tick);
}
