/* =========================================================================
 * UI: ВИРТУАЛЬНЫЕ СТИКИ FPV-ДРОНА В РЕПЛЕЕ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Левый стик — горизонтальный полёт, правый — обзор, центральные кнопки —
 * подъём и снижение. Состояние передаётся в replay/cameras.ts.
 * ========================================================================= */
import { ChevronDown, ChevronUp } from 'lucide-react';
import type * as React from 'react';
import { setFpvStickInputs } from '../replay/cameras.js';

const fpvState = { moveX: 0, moveZ: 0, lift: 0, turnX: 0, lookY: 0 };

/** Обнуляет ввод FPV-стика и уведомляет камеру. */
export function resetFpvPad(): void {
  Object.assign(fpvState, { moveX: 0, moveZ: 0, lift: 0, turnX: 0, lookY: 0 });
  setFpvStickInputs({ ...fpvState });
}

function captureSafe(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* указатель мог исчезнуть до захвата */
  }
}

function setLift(v: number): void {
  fpvState.lift = v;
  setFpvStickInputs({ ...fpvState });
}

function StickPad({ kind }: { kind: 'move' | 'turn' }) {
  const update = (pad: HTMLElement, e: React.PointerEvent<HTMLDivElement>) => {
    const rect = pad.getBoundingClientRect();
    const maxR = Math.max(rect.width / 2 - 10, 1);
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    if (kind === 'move') {
      fpvState.moveX = dx / maxR;
      fpvState.moveZ = -dy / maxR;
    } else {
      fpvState.turnX = dx / maxR;
      fpvState.lookY = -dy / maxR;
    }
    const knob = pad.querySelector<HTMLElement>('[data-knob]');
    if (knob) knob.style.transform = `translate(${dx}px, ${dy}px)`;
    setFpvStickInputs({ ...fpvState });
  };

  const reset = (pad: HTMLElement, pointerId: number) => {
    if (pad.hasPointerCapture(pointerId)) pad.releasePointerCapture(pointerId);
    if (kind === 'move') {
      fpvState.moveX = 0;
      fpvState.moveZ = 0;
    } else {
      fpvState.turnX = 0;
      fpvState.lookY = 0;
    }
    const knob = pad.querySelector<HTMLElement>('[data-knob]');
    if (knob) knob.style.transform = '';
    setFpvStickInputs({ ...fpvState });
  };

  return (
    <div
      data-stick={kind}
      onPointerDown={(e) => {
        captureSafe(e.currentTarget, e.pointerId);
        update(e.currentTarget, e);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        update(e.currentTarget, e);
      }}
      onPointerUp={(e) => reset(e.currentTarget, e.pointerId)}
      onPointerCancel={(e) => reset(e.currentTarget, e.pointerId)}
      className="relative grid size-24 touch-none select-none place-items-center rounded-full border border-border bg-secondary/70"
    >
      <div data-knob className="pointer-events-none size-8 rounded-full bg-primary shadow-md" />
    </div>
  );
}

/** Управление FPV-дроном: левый стик (полёт), правый (обзор) и пружинящие кнопки высоты. */
export function FpvControls() {
  return (
    <div className="flex items-center justify-center gap-4 rounded-xl border border-border bg-card/85 p-3">
      <StickPad kind="move" />
      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-label="↑"
          onPointerDown={(e) => {
            captureSafe(e.currentTarget, e.pointerId);
            setLift(1);
          }}
          onPointerUp={() => setLift(0)}
          onPointerCancel={() => setLift(0)}
          className="grid size-10 cursor-pointer touch-none place-items-center rounded-lg border border-border bg-secondary text-foreground transition-colors hover:bg-accent"
        >
          <ChevronUp className="size-4" />
        </button>
        <button
          type="button"
          aria-label="↓"
          onPointerDown={(e) => {
            captureSafe(e.currentTarget, e.pointerId);
            setLift(-1);
          }}
          onPointerUp={() => setLift(0)}
          onPointerCancel={() => setLift(0)}
          className="grid size-10 cursor-pointer touch-none place-items-center rounded-lg border border-border bg-secondary text-foreground transition-colors hover:bg-accent"
        >
          <ChevronDown className="size-4" />
        </button>
      </div>
      <StickPad kind="turn" />
    </div>
  );
}
