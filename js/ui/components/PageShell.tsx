import { ArrowLeft, ChevronRight } from 'lucide-react';
import type * as React from 'react';
import { Button } from '@/ui/components/ui/button.js';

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

/** Полноэкранный каркас React + shadcn/ui (Zinc Dark). */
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
  return (
    <div className="box-border flex h-full w-full flex-col overflow-hidden bg-background/90 text-foreground backdrop-blur-xl">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border bg-background/70 px-5 py-3.5 sm:px-7">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack} aria-label={backLabel}>
            <ArrowLeft />
            <span>{backLabel}</span>
          </Button>
          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{crumb}</span>
            <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground/70 sm:inline" aria-hidden="true" />
            <h1 className="m-0 truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">{title}</h1>
          </div>
        </div>
        {aside ? <div className="flex shrink-0 items-center gap-2">{aside}</div> : null}
      </header>

      <main
        className={
          pad
            ? 'mx-auto box-border flex w-full max-w-5xl flex-1 flex-col overflow-y-auto px-5 py-6 sm:px-7'
            : 'box-border flex min-h-0 w-full flex-1 flex-col overflow-hidden'
        }
      >
        {children}
      </main>

      {note || actions ? (
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-background/80 px-5 py-3 sm:px-7">
          {note ? <p className="m-0 text-xs text-muted-foreground">{note}</p> : <span />}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </footer>
      ) : null}
    </div>
  );
}
