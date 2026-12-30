/** Общие типы и React + shadcn/ui строительные блоки для вкладок настроек. */
import { ChevronDown } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '@/ui/components/ui/button.js';
import { SettingSwitch } from '@/ui/components/ui/switch.js';
import { cn } from '@/ui/lib/cn.js';
import { t } from '../../i18n/index.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound' | 'language';

/** Что нужно вкладке от экрана: перерисовать его или вернуться на неё с подэкрана. */
export interface TabActions {
  redraw: () => void;
  reopen: () => void;
  /** Сразу в заезд — есть, если настройки открыты из паузы. */
  resume?: () => void;
}

export function SettingNote({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 rounded-xl border border-border bg-muted/70 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
      {children}
    </p>
  );
}

export function SettingCallout({ message, tone }: { message: string; tone: 'ok' | 'err' }) {
  return (
    <p
      className={cn(
        'm-0 rounded-xl border px-4 py-3 text-xs font-medium leading-relaxed',
        tone === 'err'
          ? 'border-destructive/50 bg-destructive/15 text-foreground'
          : 'border-ok/40 bg-ok/15 text-foreground'
      )}
    >
      {message}
    </p>
  );
}

export function SettingRow({ label, control }: { label: string; control: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/85 px-4 py-3 shadow-xs">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-2">{control}</div>
    </div>
  );
}

export function SettingToggle({
  label,
  on,
  onToggle,
  disabled = false,
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <SettingSwitch
      label={label}
      checked={on}
      disabled={disabled}
      statusText={on ? t('on') : t('gReflectionsOff')}
      onCheckedChange={() => onToggle()}
    />
  );
}

export function SettingChoiceField({
  label,
  options,
}: {
  label: string;
  options: { key: string; label: string; active: boolean; onClick: () => void }[];
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/85 px-4 py-3.5 shadow-xs">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <Button
            key={opt.key}
            size="sm"
            variant={opt.active ? 'default' : 'outline'}
            aria-pressed={opt.active}
            onClick={opt.onClick}
          >
            {opt.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ExpandableSection({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card/50 p-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 border-0 bg-transparent p-0 text-left text-sm font-semibold text-foreground transition-colors hover:text-foreground/80"
      >
        <span>{label}</span>
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open ? <div className="flex flex-col gap-3 pt-1">{children}</div> : null}
    </div>
  );
}
