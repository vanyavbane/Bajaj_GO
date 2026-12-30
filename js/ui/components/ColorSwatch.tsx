import { Lock } from 'lucide-react';
import { cn } from '@/ui/lib/cn.js';

export interface ColorSwatchProps {
  color: string;
  title: string;
  active?: boolean;
  locked?: boolean;
  onClick: () => void;
}

export function ColorSwatch({ color, title, active = false, locked = false, onClick }: ColorSwatchProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={locked}
      onClick={onClick}
      style={{ background: color }}
      className={cn(
        'relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border border-white/20 shadow-xs transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100',
        active && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
      )}
    >
      {locked ? <Lock className="size-3.5 text-white drop-shadow" aria-hidden="true" /> : null}
    </button>
  );
}
