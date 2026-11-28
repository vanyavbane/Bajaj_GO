/** Подэкраны Motion Blur и лучей от солнца. */
import { button, callout, check, heading, inline, note, panel, slider } from '@bajajgo/design';
import { G } from '../../state.js';
import {
  continueFromSettings,
  fxState,
  openSettingsScreen,
  saveVisual,
  setSettingsReturn
} from './chrome.js';

const $ = G.$;

export function renderMotionBlurSettings(backFn, fromPause) {
  G.currentScreen = 'settings';
  setSettingsReturn(backFn || (() => openSettingsScreen('lighting', 'menu')));
  const v = G.visual;

  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-shop';
  overlay.innerHTML = panel(`
      ${heading('MOTION BLUR', 'КИНЕМАТОГРАФИЧНОЕ РАЗМЫТИЕ НА СКОРОСТИ', 'wind')}
      ${inline('Включить эффект', button({ id: 'mb-toggle', variant: 'compact', label: fxState(v.motionBlur), pressed: v.motionBlur }))}
      ${slider({
        id: 'mb-range',
        valueId: 'mb-val',
        label: 'Интенсивность',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(v.motionBlurIntensity),
        suffix: '%',
        hint: 'Проявляется от ~35% максимальной скорости (≈80 км/ч) и плавно усиливается.'
      })}
      ${check({ id: 'mb-comfort', label: 'Уменьшить укачивание', checked: v.motionBlurComfort })}
      ${note('Размытие сильнее по краям, центр и полосы сверху/снизу остаются чёткими. HUD и мотоцикл игрока не размываются.')}
      ${callout('Авто-режим: на слабых устройствах эффект снижается или отключается автоматически.', '')}
      ${button({ id: 'mb-reset', icon: 'arrow-counterclockwise', label: 'СБРОСИТЬ' })}
      ${button({ id: 'mb-back', icon: 'arrow-left', label: 'НАЗАД' })}
      ${fromPause ? button({ id: 'mb-continue', variant: 'primary', icon: 'play-fill', label: 'ПРОДОЛЖИТЬ' }) : ''}
  `, { size: 'narrow' });

  const range = /** @type {HTMLInputElement} */ ($('mb-range'));
  const valueEl = $('mb-val');
  range.addEventListener('sl-input', () => {
    v.motionBlurIntensity = G.clamp(Number(range.value), 0, 100);
    valueEl.textContent = String(Math.round(v.motionBlurIntensity));
    saveVisual();
  });

  $('mb-toggle').addEventListener('click', () => {
    v.motionBlur = !v.motionBlur;
    saveVisual();
    renderMotionBlurSettings(backFn, fromPause);
  });

  const comfort = /** @type {HTMLInputElement} */ ($('mb-comfort'));
  comfort.addEventListener('sl-change', () => {
    v.motionBlurComfort = !!comfort.checked;
    saveVisual();
  });

  $('mb-reset').addEventListener('click', () => {
    v.motionBlur = true;
    v.motionBlurIntensity = v.weakDevice ? 36 : 60;
    v.motionBlurComfort = false;
    saveVisual();
    renderMotionBlurSettings(backFn, fromPause);
  });
  $('mb-back').addEventListener('click', () => G.leaveSettings());
  const cont = document.getElementById('mb-continue');
  if (cont) cont.addEventListener('click', continueFromSettings);
}

export function renderGodRaysSettings(backFn, fromPause) {
  G.currentScreen = 'settings';
  setSettingsReturn(backFn || (() => openSettingsScreen('lighting', 'menu')));
  const v = G.visual;

  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-shop';
  overlay.innerHTML = panel(`
      ${heading('ЛУЧИ ОТ СОЛНЦА', 'GOD RAYS · СВЕТОВЫЕ ЛУЧИ СКВОЗЬ ОБЛАКА', 'sun')}
      ${inline('Включить эффект', button({ id: 'gr-toggle', variant: 'compact', label: fxState(v.godRays), pressed: v.godRays }))}
      ${slider({
        id: 'gr-range',
        valueId: 'gr-val',
        label: 'Интенсивность',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(v.godRaysIntensity),
        suffix: '%'
      })}
      ${slider({
        id: 'gr-len',
        valueId: 'gr-len-val',
        label: 'Длина лучей',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(v.godRaysLength),
        suffix: '%'
      })}
      ${note('Лучи видны только днём и на закате, когда солнце не закрыто тучами. Во время дождя, ночью и в тоннеле лучи автоматически скрываются.')}
      ${callout('Авто-режим: на слабых устройствах эффект снижается или отключается автоматически.', '')}
      ${button({ id: 'gr-reset', icon: 'arrow-counterclockwise', label: 'СБРОСИТЬ' })}
      ${button({ id: 'gr-back', icon: 'arrow-left', label: 'НАЗАД' })}
      ${fromPause ? button({ id: 'gr-continue', variant: 'primary', icon: 'play-fill', label: 'ПРОДОЛЖИТЬ' }) : ''}
  `, { size: 'narrow' });

  const range = /** @type {HTMLInputElement} */ ($('gr-range'));
  const valueEl = $('gr-val');
  range.addEventListener('sl-input', () => {
    v.godRaysIntensity = G.clamp(Number(range.value), 0, 100);
    valueEl.textContent = String(Math.round(v.godRaysIntensity));
    saveVisual();
  });

  const lenRange = /** @type {HTMLInputElement} */ ($('gr-len'));
  const lenValueEl = $('gr-len-val');
  lenRange.addEventListener('sl-input', () => {
    v.godRaysLength = G.clamp(Number(lenRange.value), 0, 100);
    lenValueEl.textContent = String(Math.round(v.godRaysLength));
    saveVisual();
  });

  $('gr-toggle').addEventListener('click', () => {
    v.godRays = !v.godRays;
    saveVisual();
    renderGodRaysSettings(backFn, fromPause);
  });

  $('gr-reset').addEventListener('click', () => {
    v.godRays = true;
    v.godRaysIntensity = 55;
    v.godRaysLength = 50;
    saveVisual();
    renderGodRaysSettings(backFn, fromPause);
  });
  $('gr-back').addEventListener('click', () => G.leaveSettings());
  const cont = document.getElementById('gr-continue');
  if (cont) cont.addEventListener('click', continueFromSettings);
}

