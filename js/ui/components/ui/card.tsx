import type * as React from 'react';
import { cn } from '@/ui/lib/cn.js';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <article
      data-slot="card"
      className={cn('rounded-xl border border-border bg-card/90 text-card-foreground shadow-sm', className)}
      {...props}
    />
  );
}
