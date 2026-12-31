import { ArrowLeft, ChevronRight } from 'lucide-react';
import type * as React from 'react';
import { Button } from '@/ui/components/ui/button.js';
import { cn } from '@/ui/lib/cn.js';
import { getHandedness } from '../../controls/handedness.js';

export interface PageShellProps {
  title: string;
  crumb: string;
  backLabel: string;
  onBack: () => void;
  aside?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  pad?: boolean;
  children: React.ReactNode;
}

/**
 * Полноэкранный каркас React + shadcn/ui (Zinc Dark).
 * На мобильных (лопаты < sm) кнопка «Назад» дублируется в нижней панели под
 * большой палец правой руки, с учётом safe-area-inset-top/bottom.
 */
export function PageShell({
  title,
  crumb,
  backLabel,
  onBack,
  aside,
  note,
  actions,
  pad = true,
  children,
}: PageShellProps) {
  const hasDesktopFooter = Boolean(note || actions);
  const isLeft = getHandedness() === 'left';

  return (
    <div className="box-border flex h-full w-full flex-col overflow-hidden bg-background/90 text-foreground backdrop-blur-xl">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-background/75 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:gap-4 sm:px-7 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Button variant="outline" size="sm" onClick={onBack} aria-label={backLabel} className="hidden sm:inline-flex">
            <ArrowLeft />
            <span>{backLabel}</span>
          </Button>
          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            <span data-morph="page-crumb" className="hidden text-muted-foreground sm:inline">
              {crumb}
            </span>
            <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground/70 sm:inline" aria-hidden="true" />
            <h1
              data-morph="page-title"
              className="m-0 truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl"
            >
              {title}
            </h1>
          </div>
        </div>
        {aside ? (
          <div data-morph="page-aside" className="flex shrink-0 items-center gap-2">
            {aside}
          </div>
        ) : null}
      </header>

      <main
        data-morph="page-body"
        className={
          pad
            ? 'mx-auto box-border flex w-full max-w-5xl flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-7 sm:py-6'
            : 'box-border flex min-h-0 w-full flex-1 flex-col overflow-hidden'
        }
      >
        {children}
      </main>

      <footer
        className={
          hasDesktopFooter
            ? 'flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-border bg-background/88 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:gap-3 sm:px-7 sm:py-3'
            : 'flex shrink-0 items-center justify-end gap-2.5 border-t border-border bg-background/88 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:hidden'
        }
      >
        {note ? (
          <p className="m-0 hidden text-xs text-muted-foreground sm:block">{note}</p>
        ) : (
          <span className="hidden sm:block" />
        )}
        <div
          className={cn(
            'flex w-full items-center gap-2 sm:w-auto sm:flex-row sm:justify-end',
            isLeft ? 'flex-row-reverse justify-end' : 'justify-end'
          )}
        >
          {actions ? (
            <div
              className={cn(
                'flex flex-1 flex-wrap items-center gap-2 sm:flex-none sm:justify-end',
                isLeft ? 'justify-start' : 'justify-end'
              )}
            >
              {actions}
            </div>
          ) : null}
          <Button
            variant="secondary"
            size="default"
            onClick={onBack}
            aria-label={backLabel}
            className="h-11 shrink-0 gap-2 rounded-xl px-4 sm:hidden"
          >
            <ArrowLeft className="size-4" />
            <span>{backLabel}</span>
          </Button>
        </div>
      </footer>
    </div>
  );
}
