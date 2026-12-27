/** Вкладка «Управление» экрана настроек: выбор способа, автогаз, нелинейность, наклон и калибровка. */
import { button, callout, choiceGrid, type Html, html, icon, note, slider } from '@bajajgo/design';
import {
  setAutoGas,
  setControlMode,
  setSteerNonlinear,
  setTiltInvert,
  setTiltSensitivity,
} from '../../controls/mode.js';
import { assist, controlNotice, setControlNotice, tilt } from '../../controls/state.js';
import { calibrateTilt, probeTiltSensors, stopTilt } from '../../controls/tilt.js';
import { STEER_NONLINEAR_DEFAULT, STEER_NONLINEAR_MAX, STEER_NONLINEAR_MIN } from '../../engine/ride/steer.js';
import { getLocale, localeInfo, t } from '../../i18n/index.js';
import { G } from '../../state.js';
import { onOff, type TabActions } from './shared.js';

/** Ход калибровки: виден, пока не сменили способ управления. */
let calibrationInfo = '';

async function chooseControlMode(mode: 'stick' | 'buttons' | 'tilt', redraw: () => void): Promise<void> {
  if (mode === G.controlMode) return;
  calibrationInfo = '';
  const result = await setControlMode(mode);
  if (!result.ok) setControlNotice(result.message || t('ctrlTiltFail'));
  redraw();
  if (mode !== 'tilt' || !result.ok) return;
  if (!(await probeTiltSensors(2200))) {
    await setControlMode('buttons');
    setControlNotice(t('ctrlNoSensors'));
  } else if (!(G.started && !G.ended)) stopTilt();
  redraw();
}

function startCalibration(redraw: () => void): void {
  const calibration = calibrateTilt();
  if (!calibration) return;
  calibrationInfo = t('ctrlCalibrating');
  redraw();
  void calibration.then((ok) => {
    calibrationInfo = ok ? t('ctrlCalibrated') : t('ctrlNoReadings');
    redraw();
  });
}

function calibrationText(): string {
  const cal = tilt.calibration;
  if (!cal) return t('ctrlAutoCal');
  const angle = cal.axis === 'beta' ? `β=${cal.beta.toFixed(1)}` : `γ=${cal.gamma.toFixed(1)}`;
  const date = new Date(cal.calibratedAt).toLocaleDateString(localeInfo(getLocale()).intl);
  return t('ctrlCalibration', { angle, date });
}

export function controlsTab({ redraw }: TabActions): Html {
  const mode = G.controlMode;
  const available = !!tilt.available;
  const card = (id: 'stick' | 'buttons' | 'tilt', label: string, detail: string, preview: Html, disabled = false) => ({
    on: mode === id,
    disabled,
    label,
    detail,
    preview,
    onClick: () => void chooseControlMode(id, redraw),
  });
  return [
    choiceGrid(t('ctrlMethod'), [
      card(
        'stick',
        t('ctrlStick'),
        t('ctrlStickDetail'),
        html`<span class="ds-choice-hero">${icon('joystick')}</span>`
      ),
      card(
        'buttons',
        t('ctrlButtons'),
        t('ctrlButtonsDetail'),
        html`<div class="ds-choice-keys" dir="ltr">
          ${['left', 'down', 'up', 'right'].map((side) => html`<span>${icon(`arrow-${side}`)}</span>`)}
        </div>`
      ),
      card(
        'tilt',
        t('ctrlTilt'),
        available ? t('ctrlTiltDetail') : t('ctrlNoSensor'),
        html`<div class="ds-choice-phone" dir="ltr">
          <span class="ds-choice-signal">${icon('lightbulb')}</span>
          <span class="ds-choice-steer">${icon('arrow-left')}${icon('arrow-right')}</span>
          <span class="ds-choice-pedals">${icon('arrow-up')}<br />${icon('arrow-down')}</span>
          <span class="ds-choice-mark"></span>
        </div>`,
        !available
      ),
    ]),
    onOff(t('autoGas'), assist.autoGas, () => {
      setAutoGas(!assist.autoGas);
      redraw();
    }),
    note(t('autoGasNote')),
    slider({
      label: t('ctrlNonlinear'),
      min: STEER_NONLINEAR_MIN,
      max: STEER_NONLINEAR_MAX,
      step: 0.05,
      reset: STEER_NONLINEAR_DEFAULT,
      value: assist.steerNonlinear,
      format: (v) => v.toFixed(2),
      hint: t('ctrlNonlinearHint'),
      onInput: (value) => setSteerNonlinear(value),
    }),
    note(t('ctrlTricksNote')),
    controlNotice ? callout(controlNotice, 'err') : '',
    calibrationInfo ? note(calibrationInfo) : '',
    mode === 'tilt' && available
      ? [
          slider({
            label: t('ctrlSensitivity'),
            min: 50,
            max: 200,
            step: 5,
            reset: 100,
            value: tilt.sensitivity * 100,
            suffix: '%',
            hint: t('ctrlSensitivityHint'),
            onInput: (value) => setTiltSensitivity(value / 100),
          }),
          onOff(t('ctrlInvert'), tilt.invert, () => {
            setTiltInvert(!tilt.invert);
            redraw();
          }),
          button({
            variant: 'primary',
            icon: 'bullseye',
            label: t('ctrlCalibrate'),
            onClick: () => startCalibration(redraw),
          }),
          note(calibrationText()),
          note(t('ctrlHoldPhone')),
        ]
      : '',
  ];
}
