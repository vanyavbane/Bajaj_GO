import type * as React from 'react';
import { cn } from '@/ui/lib/cn.js';

export interface SheetShellProps {
  title: string;
  kicker?: string;
  icon?: React.ReactNode;
  aside?: React.ReactNode;
  tone?: 'default' | 'danger';
  children: React.ReactNode;
  actions?: React.ReactNode;
}

/** Боковая/нижняя шторка shadcn/ui поверх заезда (пауза, авария, остановки, реплей). */
export function SheetShell({ title, kicker, icon, aside, tone = 'default', children, actions }: SheetShellProps) {
  return (
    <div className="box-border flex h-full w-full items-end justify-end p-3 sm:items-center sm:p-6">
      <section
        className={cn(
          'box-border flex max-h-full w-full max-w-md flex-col gap-5 overflow-y-auto rounded-2xl border bg-background/92 p-5 text-foreground shadow-2xl backdrop-blur-xl sm:p-6',
          tone === 'danger' ? 'border-destructive/50' : 'border-border'
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {icon ? (
              <div
                className={cn(
                  'grid size-10 shrink-0 place-items-center rounded-xl border',
                  tone === 'danger'
                    ? 'border-destructive/40 bg-destructive/15 text-destructive'
                    : 'border-border bg-secondary text-foreground'
                )}
                aria-hidden="true"
              >
                {icon}
              </div>
            ) : null}
            <div className="flex min-w-0 flex-col gap-0.5">
              {kicker ? <p className="m-0 text-xs font-medium text-muted-foreground">{kicker}</p> : null}
              <h1 className="m-0 truncate text-xl font-semibold tracking-tight text-foreground">{title}</h1>
            </div>
          </div>
          {aside ? <div className="shrink-0">{aside}</div> : null}
        </header>

        <div className="flex flex-col gap-4">{children}</div>

        {actions ? <footer className="flex flex-col gap-2 pt-1">{actions}</footer> : null}
      </section>
    </div>
  );
}
