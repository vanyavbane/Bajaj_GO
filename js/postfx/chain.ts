/* =========================================================================
 * ПОСТ-ЭФФЕКТЫ: ЦЕПОЧКА ПРОХОДОВ
 * -------------------------------------------------------------------------
 * Каждый проход перерисовывает весь экран, и для видеочипа телефона это самая
 * дорогая часть кадра. Поэтому лишних проходов здесь нет: первый эффект читает
 * кадр сцены напрямую, а последний сам пишет на экран. Перевод цвета для экрана
 * дописан в шейдер каждого прохода (`withOutput` в screenPass.ts).
 *
 * Кадр сцены цепочка не меняет: на паузе он показывается повторно.
 * ========================================================================= */
import * as THREE from 'three';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ScreenPass } from './screenPass.js';

const COPY_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(tDiffuse, vUv);
  }
`;

function makeBuffer(name: string): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  target.texture.name = name;
  return target;
}

/** Проход рисует поверх своего входа (свечение): на экран сам не выводит. */
const drawsOverInput = (pass: Pass): boolean => !pass.needsSwap;

export class PassChain {
  readonly passes: readonly Pass[];
  private readonly source: THREE.WebGLRenderTarget;
  private readonly buffers = [makeBuffer('BajajPostA'), makeBuffer('BajajPostB')] as const;
  private readonly copy = new ScreenPass(COPY_FRAGMENT, { tDiffuse: { value: null } }, true);

  constructor(source: THREE.WebGLRenderTarget, passes: readonly Pass[]) {
    this.source = source;
    this.passes = passes;
  }

  setSize(width: number, height: number): void {
    for (const buffer of this.buffers) buffer.setSize(width, height);
    for (const pass of this.passes) pass.setSize(width, height);
  }

  /** Кадр сцены через включённые проходы на экран. */
  render(renderer: THREE.WebGLRenderer): void {
    const active = this.passes.filter((pass) => pass.enabled);
    const last = active.at(-1);
    // Выводит последний эффект, а если он не может или эффектов нет — копия.
    if (!last || drawsOverInput(last)) active.push(this.copy);
    let read = this.source;
    for (const [i, pass] of active.entries()) {
      if (drawsOverInput(pass) && read === this.source) read = this.run(renderer, this.copy, read);
      if (i === active.length - 1) this.run(renderer, pass, read, true);
      else read = this.run(renderer, pass, read);
    }
    renderer.setRenderTarget(null);
  }

  /** Один проход. Возвращает буфер с его результатом. */
  private run(
    renderer: THREE.WebGLRenderer,
    pass: Pass,
    read: THREE.WebGLRenderTarget,
    toScreen = false
  ): THREE.WebGLRenderTarget {
    const [a, b] = this.buffers;
    const write = read === a ? b : a;
    pass.renderToScreen = toScreen;
    pass.render(renderer, write, read, 0, false);
    return drawsOverInput(pass) ? read : write;
  }

  /**
   * Все шейдеры до заезда. У прохода их два: в буфер и на экран, а последним
   * в цепочке может оказаться любой — размытие включается от скорости, лучи от солнца.
   */
  warmUp(renderer: THREE.WebGLRenderer): void {
    for (const pass of [...this.passes, this.copy]) {
      const read = this.run(renderer, this.copy, this.source);
      this.run(renderer, pass, read);
      if (!drawsOverInput(pass)) this.run(renderer, pass, read, true);
    }
    renderer.setRenderTarget(null);
  }
}
