import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/ui/lib/cn.js';

export interface SettingSwitchProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  statusText?: string;
  className?: string;
}

export function SettingSwitch({
  label,
  checked,
  onCheckedChange,
  disabled = false,
  statusText,
  className,
}: SettingSwitchProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border border-border bg-card/85 px-4 py-3 shadow-xs',
        disabled && 'opacity-50',
        className
      )}
    >
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-3">
        {statusText ? <span className="text-xs text-muted-foreground">{statusText}</span> : null}
        <SwitchPrimitive.Root
          aria-label={label}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
          className={cn(
            'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input p-0 shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed data-[state=checked]:bg-primary'
          )}
        >
          <SwitchPrimitive.Thumb className="pointer-events-none block size-4 rounded-full bg-background shadow-sm transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
        </SwitchPrimitive.Root>
      </div>
    </div>
  );
}
