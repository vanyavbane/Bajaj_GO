import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/ui/lib/cn.js';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider leading-none whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-border bg-secondary text-muted-foreground',
        warm: 'border-primary/50 bg-accent text-accent-foreground',
        warn: 'border-signal-line bg-signal-dim text-signal',
        good: 'border-ok/50 bg-ok/15 text-ok',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
