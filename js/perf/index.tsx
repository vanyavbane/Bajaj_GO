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
import { Copy, Play, Share2 } from 'lucide-react';
import { createRoot, type Root } from 'react-dom/client';
import { PageShell } from '@/ui/components/PageShell.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { SettingNote } from '@/ui/settings/shared.js';
import { togglePause } from '../economy/pause.js';
import { average, type BenchResult, diagnose, summarize } from '../engine/graphics/perfReport.js';
import { graphicsLabel } from '../render/graphicsLabel.js';
import { loadLevel } from '../render/graphicsState.js';
import { G } from '../state.js';
import { BENCH_SECONDS, type FrameSample, feedBench, PARTS, runBench } from './bench.js';
import { listenFrames } from './meter.js';
import { logRide, rideReport } from './rideLog.js';

const BADGE_EVERY_MS = 500;

let rootEl: HTMLElement;
let reactRoot: Root;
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
  rootEl.hidden = true;
  badge.hidden = false;
}

function open(): void {
  if (G.started && !G.ended && !G.paused) togglePause();
  message = '';
  show();
}

async function bench(): Promise<void> {
  rootEl.classList.add('running');
  document.body.classList.add('perf-running');
  badge.hidden = false;
  message = '';
  // Телефон никто не трогает: без этого экран погаснет раньше конца замера.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    result = await runBench((label) => {
      reactRoot.render(<p className="perf-step">Замер: {label}. Не трогай телефон</p>);
    });
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  void awake?.release();
  rootEl.classList.remove('running');
  document.body.classList.remove('perf-running');
  show();
}

function PerfStatsTable({ rows }: { rows: Array<[string, string]> }) {
  return (
    <Card className="divide-y divide-border/70 bg-card/85">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">{label}</span>
          <strong className="text-right font-mono font-semibold tabular-nums text-foreground">{value}</strong>
        </div>
      ))}
    </Card>
  );
}

function PerfBenchSection() {
  if (!result) return <SettingNote>Замера ещё не было.</SettingNote>;
  const verdict = diagnose(result);
  return (
    <div className="flex flex-col gap-3">
      <h3 className="m-0 text-base font-semibold text-foreground">{verdict.title}</h3>
      {verdict.lines.map((line) => (
        <SettingNote key={line}>{line}</SettingNote>
      ))}
      <PerfStatsTable rows={baseRows(result)} />
      <h3 className="m-0 pt-2 text-base font-semibold text-foreground">Если отключить</h3>
      <PerfStatsTable rows={gainRows(result)} />
    </div>
  );
}

function show(): void {
  const riding = G.started && !G.ended;
  const ride = rideRows();
  rootEl.hidden = false;
  badge.hidden = true;
  reactRoot.render(
    <PageShell
      title="Замер скорости"
      crumb="Меню"
      backLabel="Назад"
      onBack={close}
      note={riding ? 'Замер запускается из главного меню, вне заезда.' : `Игра поедет сама, ${BENCH_SECONDS} с.`}
      actions={
        <>
          <Button variant="default" disabled={riding} onClick={bench}>
            <Play />
            <span>{result ? 'Ещё раз' : 'Замерить'}</span>
          </Button>
          <Button variant="outline" onClick={copyReport}>
            <Copy />
            <span>Скопировать</span>
          </Button>
          {'share' in navigator ? (
            <Button variant="outline" onClick={shareReport}>
              <Share2 />
              <span>Отправить</span>
            </Button>
          ) : null}
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        {message ? <SettingNote>{message}</SettingNote> : null}
        <PerfBenchSection />
        <h3 className="m-0 pt-2 text-base font-semibold text-foreground">Последний заезд</h3>
        {ride.length ? (
          <PerfStatsTable rows={ride} />
        ) : (
          <SettingNote>Прокатись минуту-другую и вернись сюда: появятся рывки и худшие кадры.</SettingNote>
        )}
        <h3 className="m-0 pt-2 text-base font-semibold text-foreground">Отчёт</h3>
        <Card className="bg-card/85 p-4">
          <pre className="perf-report m-0">{reportText()}</pre>
        </Card>
      </div>
    </PageShell>
  );
}

/** Включается адресом `?perf`. В обычной игре не делает ничего. */
export function initPerf(): void {
  if (!new URLSearchParams(location.search).has('perf')) return;
  rootEl = document.createElement('div');
  rootEl.id = 'perf';
  reactRoot = createRoot(rootEl);
  badge = document.createElement('button');
  badge.type = 'button';
  badge.id = 'perf-badge';
  badge.title = 'Замер скорости';
  badge.addEventListener('click', open);
  document.body.append(rootEl, badge);
  // Кадр — это десяток проходов: счётчик вызовов обнуляет сам замер, а не каждый проход.
  G.renderer.info.autoReset = false;
  listenFrames(onFrame);
  show();
}
