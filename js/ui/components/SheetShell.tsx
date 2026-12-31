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

/**
 * Нативная нижняя шторка на мобильных (bottom sheet с липкими кнопками под
 * большой палец правши) и боковая карточка на десктопе.
 */
export function SheetShell({ title, kicker, icon, aside, tone = 'default', children, actions }: SheetShellProps) {
  return (
    <div className="box-border flex h-full w-full items-end justify-end p-0 sm:items-center sm:p-6">
      <section
        className={cn(
          'ds-sheet box-border flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-b-0 bg-background/94 text-foreground shadow-2xl backdrop-blur-xl sm:max-h-full sm:rounded-2xl sm:border-b',
          tone === 'danger' ? 'border-destructive/50' : 'border-border'
        )}
      >
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>

        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pt-2 pb-3 sm:px-6 sm:pt-6 sm:pb-4">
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
              <h1 className="m-0 truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">{title}</h1>
            </div>
          </div>
          {aside ? <div className="shrink-0">{aside}</div> : null}
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-4 sm:px-6 sm:pb-5">{children}</div>

        {actions ? (
          <footer className="flex shrink-0 flex-col gap-2 border-t border-border/60 bg-background/90 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:border-t-0 sm:bg-transparent sm:px-6 sm:pt-1 sm:pb-6 [&_button]:min-h-11 sm:[&_button]:min-h-0">
            {actions}
          </footer>
        ) : null}
      </section>
    </div>
  );
}
