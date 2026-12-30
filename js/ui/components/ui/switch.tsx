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
        'flex items-center justify-between gap-3 rounded-md border border-border bg-secondary/70 px-3.5 py-2.5',
        disabled && 'opacity-50',
        className
      )}
    >
      <span className="text-sm font-semibold text-foreground">{label}</span>
      <div className="flex items-center gap-2.5">
        {statusText ? (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{statusText}</span>
        ) : null}
        <SwitchPrimitive.Root
          aria-label={label}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
          className={cn(
            'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-sm border border-border bg-muted p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed data-[state=checked]:border-primary data-[state=checked]:bg-primary'
          )}
        >
          <SwitchPrimitive.Thumb className="pointer-events-none block size-4.5 rounded-xs bg-foreground shadow transition-transform data-[state=checked]:translate-x-5 data-[state=checked]:bg-primary-foreground data-[state=unchecked]:translate-x-0" />
        </SwitchPrimitive.Root>
      </div>
    </div>
  );
}
