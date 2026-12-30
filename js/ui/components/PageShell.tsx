import { ArrowLeft } from 'lucide-react';
import type * as React from 'react';
import { Button } from '@/ui/components/ui/button.js';

export interface PageShellProps {
  title: string;
  crumb: string;
  backLabel: string;
  onBack: () => void;
  aside?: React.ReactNode;
  note?: string;
  actions?: React.ReactNode;
  pad?: boolean;
  children: React.ReactNode;
}

/** Базовый полноэкранный каркас React + shadcn/ui в стиле BF3 (аналог ds-page). */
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
    <div className="box-border flex h-full w-full flex-col overflow-hidden bg-background/90 text-foreground backdrop-blur-md">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-3.5 sm:px-7">
        <div className="flex min-w-0 items-center gap-3.5">
          <Button variant="secondary" size="sm" onClick={onBack} aria-label={backLabel}>
            <ArrowLeft />
            <span>{backLabel}</span>
          </Button>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{crumb}</div>
            <h1 className="m-0 truncate text-xl font-bold uppercase tracking-[0.06em] text-foreground sm:text-2xl">
              {title}
            </h1>
          </div>
        </div>
        {aside ? <div className="shrink-0">{aside}</div> : null}
      </header>

      <main
        className={
          pad
            ? 'mx-auto box-border flex w-full max-w-5xl flex-1 flex-col overflow-y-auto px-5 py-5 sm:px-7 sm:py-6'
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
