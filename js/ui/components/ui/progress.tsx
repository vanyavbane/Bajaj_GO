import { cn } from '@/ui/lib/cn.js';

export interface ProgressProps {
  value: number;
  tone?: 'accent' | 'signal';
  ariaLabel?: string;
  className?: string;
}

export function Progress({ value, tone = 'accent', ariaLabel, className }: ProgressProps) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-secondary', className)}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-200',
          tone === 'signal' ? 'bg-signal' : 'bg-primary'
        )}
        style={{ width: `${pct.toFixed(1)}%` }}
      />
    </div>
  );
}
