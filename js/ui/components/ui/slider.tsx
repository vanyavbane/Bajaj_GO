import * as SliderPrimitive from '@radix-ui/react-slider';
import { useEffect, useState } from 'react';
import { cn } from '@/ui/lib/cn.js';

export interface SettingSliderProps {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  suffix?: string;
  hint?: string;
  /** Двойное нажатие на число возвращает это значение. */
  reset?: number;
  format?: (value: number) => string;
  onInput: (value: number) => void;
  className?: string;
}

export function SettingSlider({
  label,
  min,
  max,
  step = 1,
  value,
  suffix = '',
  hint,
  reset,
  format,
  onInput,
  className,
}: SettingSliderProps) {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    setCurrent(value);
  }, [value]);

  const text = format ? format(current) : String(Math.round(current));

  const commit = (next: number) => {
    setCurrent(next);
    onInput(next);
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 rounded-xl border border-border bg-card/85 px-4 py-3.5 shadow-xs',
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {reset !== undefined ? (
          <button
            type="button"
            className="cursor-pointer rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground select-none transition-colors hover:bg-accent"
            title={String(reset)}
            onDoubleClick={() => commit(reset)}
          >
            {text}
            {suffix}
          </button>
        ) : (
          <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground select-none">
            {text}
            {suffix}
          </span>
        )}
      </div>

      <SliderPrimitive.Root
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[current]}
        onValueChange={([v]) => {
          if (v !== undefined) commit(v);
        }}
        className="relative flex h-5 w-full touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-secondary">
          <SliderPrimitive.Range className="absolute h-full bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block size-4 cursor-pointer rounded-full border border-primary/50 bg-primary shadow-sm transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </SliderPrimitive.Root>

      {hint ? <p className="m-0 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
