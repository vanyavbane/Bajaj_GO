import type * as React from 'react';
import { cn } from '@/ui/lib/cn.js';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <article
      data-slot="card"
      className={cn('rounded-md border border-border bg-secondary text-card-foreground', className)}
      {...props}
    />
  );
}
