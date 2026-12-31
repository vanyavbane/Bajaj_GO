/* =========================================================================
 * ОТЛАДОЧНЫЙ СТЕНД ФИЗИКИ НА ЖИВОМ ДВИЖКЕ ИГРЫ (?lab=1 или Shift+P в dev)
 * -------------------------------------------------------------------------
 * Работает прямо поверх настоящей 3D-игры: тот же мотоцикл, трасса, развилки,
 * погода и движок (bike.ts, suspension.ts, surface.ts). В прод-сборку не
 * попадает (динамический импорт под import.meta.env.DEV в js/main.ts).
 * ========================================================================= */

import type { SteerTuning } from '../engine/ride/steer.js';
import { DEFAULT_STEER_TUNING, STEER_TUNING } from '../engine/ride/steer.js';
import { motion } from '../loop/state.js';
import { G } from '../state.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { startGame } from '../ui/run.js';
import { weather } from '../environment/weather.js';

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

function telemetry(): string {
  const leanDeg = (motion.leanAngle * 180) / Math.PI;
  const slipDeg = (motion.rearSlipAngle * 180) / Math.PI;
  const slipPct = Math.round(motion.tireSlip * 100);
  const latG = motion.latAccel / 9.81;
  const susp = G.suspension;
  const wc = motion.worldContact;
  const ix = G.roads?.interchange();
  return (
    `скорость: ${G.speed.toFixed(0).padStart(3)} км/ч   лат. G: ${latG.toFixed(2)}\n` +
    `заклад:   ${leanDeg >= 0 ? '+' : ''}${leanDeg.toFixed(1)}°     срыв:  ${slipDeg >= 0 ? '+' : ''}${slipDeg.toFixed(1)}°\n` +
    `букс шин: ${String(slipPct).padStart(3)}%     вилка/зад: ${susp ? Math.round(susp.frontComp * 100) : 0}%/${susp ? Math.round(susp.rearComp * 100) : 0}%\n` +
    `покрытие: ${wc ? wc.surfaceKind : '—'} (μ×${wc ? wc.gripMul.toFixed(2) : '1.00'}, wet ${wc ? wc.wet.toFixed(1) : '0.0'})\n` +
    `ветер:    вбок ${wc ? wc.crosswindMs.toFixed(1) : '0.0'}, в лицо ${wc ? wc.headwindMs.toFixed(1) : '0.0'} м/с  развилка: ${ix ? ix.zone.ix.spec.kind : '—'}`
  );
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function initPhysicsLab(): void {
  if (document.getElementById('plab-panel')) return;

  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  document.head.appendChild(style);

  const panel = document.createElement('aside');
  panel.id = 'plab-panel';
  panel.hidden = true;
  document.body.appendChild(panel);

  let noTraffic = false;
  let copied = false;
  const setWet = (w: number) => {
    weather.wet = w;
    weather.rain = w;
    weather.cloud = w;
    weather.raining = w > 0.1;
  };
  const toFork = () => {
    if (!G.started) startGame();
    const ix = G.roads?.interchange();
    if (!ix) return;
    G.playerS += Math.max(0, ix.divergeIn - 120);
    G.roads.step(0);
    G.speed = Math.max(G.speed, 110);
  };
  const copy = () => {
    void navigator.clipboard?.writeText(JSON.stringify(STEER_TUNING, null, 2));
    copied = true;
    setTimeout(() => {
      copied = false;
    }, 1000);
  };

  // Заголовок.
  const head = el('div', 'plab-head');
  head.append(el('span', 'plab-title', 'PHYSICS LAB (Shift+P)'));
  const closeBtn = el('button', 'plab-close', '×');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => {
    panel.hidden = true;
  });
  head.append(closeBtn);
  panel.append(head);

  // Телеметрия и шкала Kamm.
  const telEl = el('div', 'plab-tel');
  const kammRow = el('div', 'plab-lbl');
  const kammPct = el('span', undefined, '0%');
  kammRow.append(el('span', undefined, 'Загрузка сцепления (Kamm)'), kammPct);
  const barWrap = el('div', 'plab-bar-wrap');
  const barEl = el('div', 'plab-bar');
  barWrap.append(barEl);
  panel.append(telEl, kammRow, barWrap);

  // Ползунки тюнинга.
  const sliderRefs = SLIDERS.map((def) => {
    const fmt = def.fmt ?? ((v: number) => v.toFixed(1));
    const row = el('div', 'plab-row');
    const lbl = el('div', 'plab-lbl');
    const valEl = el('span', undefined, fmt(STEER_TUNING[def.key]));
    lbl.append(el('span', undefined, def.label), valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(def.min);
    input.max = String(def.max);
    input.step = String(def.step);
    input.value = String(STEER_TUNING[def.key]);
    input.addEventListener('input', () => {
      STEER_TUNING[def.key] = input.valueAsNumber;
    });
    // Стрелки на ползунке не должны рулить байком.
    input.addEventListener('keydown', (event) => event.stopPropagation());

    row.append(lbl, input);
    panel.append(row);
    return { def, fmt, valEl, input };
  });

  // Кнопки быстрых действий.
  const btnsWrap = el('div', 'plab-btns');
  const makeBtn = (label: string, onClick: () => void): HTMLButtonElement => {
    const btn = el('button', 'plab-btn', label);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    btnsWrap.append(btn);
    return btn;
  };
  const dryBtn = makeBtn('Сухо', () => setWet(0));
  const wetBtn = makeBtn('Дождь (wet=1)', () => setWet(1));
  const noTrafficBtn = makeBtn('Без трафика', () => {
    noTraffic = !noTraffic;
  });
  makeBtn('К развилке', toFork);
  makeBtn('Сброс', () => Object.assign(STEER_TUNING, DEFAULT_STEER_TUNING));
  const copyBtn = makeBtn('Copy JSON', copy);
  panel.append(btnsWrap);

  const draw = () => {
    const tr = motion.tractionRatio || 0;
    const color = tr > STEER_TUNING.slideThreshold ? '#ef4444' : tr > 0.72 ? '#f59e0b' : '#22c55e';
    const percent = Math.round(tr * 100);
    telEl.textContent = telemetry();
    kammPct.textContent = `${percent}%`;
    barEl.style.width = `${Math.min(100, percent)}%`;
    barEl.style.background = color;
    for (const s of sliderRefs) {
      const val = STEER_TUNING[s.def.key];
      s.valEl.textContent = s.fmt(val);
      if (document.activeElement !== s.input) s.input.value = String(val);
    }
    dryBtn.classList.toggle('active', weather.wet < 0.5);
    wetBtn.classList.toggle('active', weather.wet >= 0.5);
    noTrafficBtn.classList.toggle('active', noTraffic);
    copyBtn.textContent = copied ? 'Скопировано!' : 'Copy JSON';
  };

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
    draw();
  }
  requestAnimationFrame(tick);
}
