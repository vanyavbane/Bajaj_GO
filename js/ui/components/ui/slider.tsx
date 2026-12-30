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
    <div className={cn('flex flex-col gap-2 rounded-md border border-border bg-secondary/70 px-3.5 py-3', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-foreground">{label}</span>
        {reset !== undefined ? (
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 font-mono text-sm font-bold text-primary select-none hover:underline"
            title={String(reset)}
            onDoubleClick={() => commit(reset)}
          >
            {text}
            {suffix}
          </button>
        ) : (
          <b className="font-mono text-sm font-bold text-primary select-none">
            {text}
            {suffix}
          </b>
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
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-sm bg-muted">
          <SliderPrimitive.Range className="absolute h-full bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block size-4 cursor-pointer rounded-sm border border-primary bg-background shadow transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </SliderPrimitive.Root>

      {hint ? <p className="m-0 text-xs leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
