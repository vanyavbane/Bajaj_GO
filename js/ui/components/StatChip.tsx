export interface StatChipProps {
  label: string;
  value: string;
}

export function StatChip({ label, value }: StatChipProps) {
  return (
    <div className="flex items-baseline gap-2 rounded-md border border-border bg-secondary px-3 py-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <strong className="font-mono text-base font-bold text-primary">{value}</strong>
    </div>
  );
}
