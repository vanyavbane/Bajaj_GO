/** Вкладка «Управление» экрана настроек на React + shadcn/ui. */
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  Gamepad2,
  Hand,
  Lightbulb,
  Smartphone,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/ui/components/ui/button.js';
import { SettingSlider } from '@/ui/components/ui/slider.js';
import { cn } from '@/ui/lib/cn.js';
import { getHandedness, setHandedness } from '../../controls/handedness.js';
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
import { SettingCallout, SettingNote, SettingToggle, type TabActions } from './shared.js';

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

function ModeCard({
  active,
  disabled,
  label,
  detail,
  preview,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  label: string;
  detail: string;
  preview: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex cursor-pointer flex-col items-center gap-2.5 rounded-md border p-3.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45',
        active
          ? 'border-primary bg-accent text-foreground'
          : 'border-border bg-secondary/70 text-foreground hover:border-border-strong hover:bg-card'
      )}
    >
      <div className="flex h-12 items-center justify-center text-primary">{preview}</div>
      <div className="flex flex-col gap-0.5">
        <b className="text-sm font-bold uppercase tracking-wide text-foreground">{label}</b>
        <span className="text-xs leading-snug text-muted-foreground">{detail}</span>
      </div>
    </button>
  );
}

export function ControlsTabView({ actions }: { actions: TabActions }) {
  const mode = G.controlMode;
  const available = !!tilt.available;
  const hand = getHandedness();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{t('ctrlMethod')}</span>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <ModeCard
            active={mode === 'stick'}
            label={t('ctrlStick')}
            detail={t('ctrlStickDetail')}
            preview={<Gamepad2 className="size-8" />}
            onClick={() => void chooseControlMode('stick', actions.redraw)}
          />
          <ModeCard
            active={mode === 'buttons'}
            label={t('ctrlButtons')}
            detail={t('ctrlButtonsDetail')}
            preview={
              <div className="flex items-center gap-1" dir="ltr">
                {(
                  [
                    ['left', ArrowLeft],
                    ['down', ArrowDown],
                    ['up', ArrowUp],
                    ['right', ArrowRight],
                  ] as const
                ).map(([side, Icon]) => (
                  <span key={side} className="grid size-7 place-items-center rounded-sm border border-border bg-card">
                    <Icon className="size-3.5" />
                  </span>
                ))}
              </div>
            }
            onClick={() => void chooseControlMode('buttons', actions.redraw)}
          />
          <ModeCard
            active={mode === 'tilt'}
            disabled={!available}
            label={t('ctrlTilt')}
            detail={available ? t('ctrlTiltDetail') : t('ctrlNoSensor')}
            preview={
              <div className="flex items-center gap-1.5">
                <Lightbulb className="size-4 text-signal" />
                <Smartphone className="size-7" />
              </div>
            }
            onClick={() => void chooseControlMode('tilt', actions.redraw)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{t('handedness')}</span>
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              ['left', t('handLeft')],
              ['right', t('handRight')],
            ] as const
          ).map(([value, label]) => {
            const active = hand === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setHandedness(value);
                  actions.redraw();
                }}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-accent text-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:border-border-strong hover:bg-card'
                )}
              >
                <Hand className={cn('size-4', value === 'left' && '-scale-x-100')} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <SettingNote>{t('handHint')}</SettingNote>
      </div>

      <SettingToggle
        label={t('autoGas')}
        on={assist.autoGas}
        onToggle={() => {
          setAutoGas(!assist.autoGas);
          actions.redraw();
        }}
      />
      <SettingNote>{t('autoGasNote')}</SettingNote>

      <SettingSlider
        label={t('ctrlNonlinear')}
        min={STEER_NONLINEAR_MIN}
        max={STEER_NONLINEAR_MAX}
        step={0.05}
        reset={STEER_NONLINEAR_DEFAULT}
        value={assist.steerNonlinear}
        format={(v) => v.toFixed(2)}
        hint={t('ctrlNonlinearHint')}
        onInput={(value) => setSteerNonlinear(value)}
      />

      <SettingNote>{t('ctrlTricksNote')}</SettingNote>
      {controlNotice ? <SettingCallout message={controlNotice} tone="err" /> : null}
      {calibrationInfo ? <SettingNote>{calibrationInfo}</SettingNote> : null}

      {mode === 'tilt' && available ? (
        <div className="flex flex-col gap-3">
          <SettingSlider
            label={t('ctrlSensitivity')}
            min={50}
            max={200}
            step={5}
            reset={100}
            value={tilt.sensitivity * 100}
            suffix="%"
            hint={t('ctrlSensitivityHint')}
            onInput={(value) => setTiltSensitivity(value / 100)}
          />
          <div className="flex flex-col gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
              {t('handedness')}
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ['left', t('handLeft')],
                  ['right', t('handRight')],
                ] as const
              ).map(([value, label]) => {
                const active = hand === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setHandedness(value);
                      actions.redraw();
                    }}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-accent text-foreground'
                        : 'border-border bg-secondary/70 text-foreground hover:border-border-strong hover:bg-card'
                    )}
                  >
                    <Hand className={cn('size-4', value === 'left' && '-scale-x-100')} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <SettingNote>{t('handHint')}</SettingNote>
          </div>

          <SettingToggle
            label={t('ctrlInvert')}
            on={tilt.invert}
            onToggle={() => {
              setTiltInvert(!tilt.invert);
              actions.redraw();
            }}
          />
          <div>
            <Button variant="default" onClick={() => startCalibration(actions.redraw)}>
              <Crosshair />
              <span>{t('ctrlCalibrate')}</span>
            </Button>
          </div>
          <SettingNote>{calibrationText()}</SettingNote>
          <SettingNote>{t('ctrlHoldPhone')}</SettingNote>
        </div>
      ) : null}
    </div>
  );
}
