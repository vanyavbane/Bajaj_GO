export interface StatChipProps {
  label: string;
  value: string;
}

export function StatChip({ label, value }: StatChipProps) {
  return (
    <div className="inline-flex items-baseline gap-2 rounded-lg border border-border bg-card/90 px-3 py-1.5 shadow-xs">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <strong className="font-mono text-sm font-semibold tabular-nums text-foreground">{value}</strong>
    </div>
  );
}
