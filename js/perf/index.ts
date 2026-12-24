/* =========================================================================
 * ЗАМЕР: ЭКРАН С ЦИФРАМИ (`?perf`)
 * -------------------------------------------------------------------------
 * Работает и на сайте: к адресу игры добавляют `?perf`. В углу висит значок с
 * кадрами в секунду, по нажатию — страница: замер, журнал последнего заезда,
 * сведения об устройстве и отчёт одним текстом. Наружу ничего не уходит:
 * отчёт отправляет сам игрок.
 *
 *   meter.ts   — крючок кадра в js/loop/index.ts
 *   bench.ts   — шаги замера
 *   rideLog.ts — кадры обычного заезда
 *   engine/graphics/perfReport.ts — сводка и вывод
 * ========================================================================= */
import { button, html, note, page, render, stats } from '@bajajgo/design';
import { togglePause } from '../economy/pause.js';
import { average, type BenchResult, diagnose, summarize } from '../engine/graphics/perfReport.js';
import { graphicsLabel } from '../render/graphicsLabel.js';
import { loadLevel } from '../render/graphicsState.js';
import { G } from '../state.js';
import { BENCH_SECONDS, type FrameSample, feedBench, PARTS, runBench } from './bench.js';
import { listenFrames } from './meter.js';
import { logRide, rideReport } from './rideLog.js';

const BADGE_EVERY_MS = 500;

let root: HTMLElement;
let badge: HTMLButtonElement;
let result: BenchResult | null = null;
let message = '';
let previous = 0;
let recent: FrameSample[] = [];
let badgeAt = 0;

const ms = (value: number) => value.toFixed(1);

function onFrame(now: number, started: number): void {
  const { info } = G.renderer;
  const sample = { interval: now - previous, cpu: performance.now() - started, calls: info.render.calls };
  info.reset();
  const first = previous === 0;
  previous = now;
  if (first) return;
  logRide(sample);
  feedBench(sample, started);
  recent.push(sample);
  if (now - badgeAt < BADGE_EVERY_MS) return;
  badgeAt = now;
  const fps = Math.round(summarize(recent.map((s) => s.interval)).fps);
  badge.textContent = `${fps} к/с · ${ms(average(recent.map((s) => s.cpu)))} мс · ${recent[recent.length - 1].calls}`;
  recent = [];
}

function gpuName(): string {
  const gl = G.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

function deviceRows(): Array<[string, string]> {
  const { domElement } = G.renderer;
  return [
    ['Графика', graphicsLabel()],
    ['Автокачество', `${loadLevel} из 1`],
    ['Картинка', `${domElement.width}×${domElement.height}`],
    ['Экран', `${innerWidth}×${innerHeight}, плотность ${devicePixelRatio}`],
    ['Видеочип', gpuName()],
    ['Ядер', String(navigator.hardwareConcurrency || '?')],
    ['Браузер', navigator.userAgent],
  ];
}

function rideRows(): Array<[string, string]> {
  const ride = rideReport();
  if (!ride) return [];
  const { summary: s, spikes, lowest } = ride;
  return [
    ['Кадров в секунду', s.fps.toFixed(0)],
    ['Кадр: обычный / плохой / худший', `${ms(s.p50)} / ${ms(s.p95)} / ${ms(s.worst)} мс`],
    ['Рывков дольше 34 / 50 мс', `${s.over34} / ${s.over50} из ${s.frames}`],
    ['Автокачество', `не ниже ${lowest} из 1`],
    ...spikes.map((x, i): [string, string] => [
      `Рывок ${i + 1}`,
      `${x.ms.toFixed(0)} мс, из них процессор ${x.cpu.toFixed(0)}, на ${x.km.toFixed(2)} км`,
    ]),
  ];
}

function baseRows({ base }: BenchResult): Array<[string, string]> {
  return [
    ['Кадров в секунду', base.fps.toFixed(0)],
    ['Кадр целиком', `${ms(base.full)} мс`],
    ['Из них процессор', `${ms(base.cpu)} мс`],
    ['Интервал: обычный / плохой / худший', `${ms(base.p50)} / ${ms(base.p95)} / ${ms(base.worst)} мс`],
    ['Вызовов отрисовки', String(base.calls)],
  ];
}

/** Что даст отключение каждой части. Чего нет в кадре, то и не мерили. */
function gainRows({ gains }: BenchResult): Array<[string, string]> {
  return PARTS.map(({ id, label }) => {
    const gain = gains.find((g) => g.id === id);
    if (!gain) return [label, 'в кадре и так нет'];
    return [label, gain.sure ? `−${ms(gain.ms)} мс (${Math.round(gain.part * 100)}%)` : 'разницы нет'];
  });
}

function reportText(): string {
  const lines = ['bajaj GO, замер', ...deviceRows().map(([k, v]) => `${k}: ${v}`)];
  if (result) {
    const verdict = diagnose(result);
    const rows = [...baseRows(result), ...gainRows(result)];
    lines.push('', verdict.title, ...verdict.lines, ...rows.map(([k, v]) => `${k}: ${v}`));
  }
  const ride = rideRows();
  if (ride.length) lines.push('', 'Последний заезд', ...ride.map(([k, v]) => `${k}: ${v}`));
  return lines.join('\n');
}

async function copyReport(): Promise<void> {
  try {
    await navigator.clipboard.writeText(reportText());
    message = 'Отчёт скопирован.';
  } catch {
    message = 'Браузер не дал скопировать. Выдели текст отчёта внизу.';
  }
  show();
}

function shareReport(): void {
  // Отмену окна «Поделиться» браузер тоже отдаёт ошибкой: делать с ней нечего.
  navigator.share({ text: reportText() }).catch(() => {});
}

function close(): void {
  root.hidden = true;
  badge.hidden = false;
}

function open(): void {
  if (G.started && !G.ended && !G.paused) togglePause();
  message = '';
  show();
}

async function bench(): Promise<void> {
  root.classList.add('running');
  document.body.classList.add('perf-running');
  badge.hidden = false;
  message = '';
  // Телефон никто не трогает: без этого экран погаснет раньше конца замера.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    result = await runBench((label) => render(html`<p class="perf-step">Замер: ${label}. Не трогай телефон</p>`, root));
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  void awake?.release();
  root.classList.remove('running');
  document.body.classList.remove('perf-running');
  show();
}

const table = (rows: Array<[string, string]>) => stats(rows.map(([label, value]) => ({ label, value })));

function benchView() {
  if (!result) return note('Замера ещё не было.');
  const verdict = diagnose(result);
  return html`
    <h3>${verdict.title}</h3>
    ${verdict.lines.map((line) => note(line))}
    ${table(baseRows(result))}
    <h3>Если отключить</h3>
    ${table(gainRows(result))}`;
}

function show(): void {
  const riding = G.started && !G.ended;
  const ride = rideRows();
  root.hidden = false;
  badge.hidden = true;
  render(
    page({
      title: 'Замер скорости',
      crumb: 'Меню',
      back: 'Назад',
      onBack: close,
      body: html`<div class="perf-body">
        ${message ? note(message) : ''}
        ${benchView()}
        <h3>Последний заезд</h3>
        ${ride.length ? table(ride) : note('Прокатись минуту-другую и вернись сюда: появятся рывки и худшие кадры.')}
        <h3>Отчёт</h3>
        <pre class="perf-report">${reportText()}</pre>
      </div>`,
      note: riding ? 'Замер запускается из главного меню, вне заезда.' : `Игра поедет сама, ${BENCH_SECONDS} с.`,
      actions: html`
        ${button({ variant: 'primary', label: result ? 'Ещё раз' : 'Замерить', disabled: riding, onClick: bench })}
        ${button({ label: 'Скопировать', onClick: copyReport })}
        ${'share' in navigator ? button({ label: 'Отправить', onClick: shareReport }) : ''}`,
    }),
    root
  );
}

/** Включается адресом `?perf`. В обычной игре не делает ничего. */
export function initPerf(): void {
  if (!new URLSearchParams(location.search).has('perf')) return;
  root = document.createElement('div');
  root.id = 'perf';
  badge = document.createElement('button');
  badge.type = 'button';
  badge.id = 'perf-badge';
  badge.title = 'Замер скорости';
  badge.addEventListener('click', open);
  document.body.append(root, badge);
  // Кадр — это десяток проходов: счётчик вызовов обнуляет сам замер, а не каждый проход.
  G.renderer.info.autoReset = false;
  listenFrames(onFrame);
  show();
}
