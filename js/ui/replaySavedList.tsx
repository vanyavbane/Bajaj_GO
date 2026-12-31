/* =========================================================================
 * UI: СПИСОК СОХРАНЁННЫХ РЕПЛЕЕВ И ФОРМАТИРОВАНИЕ ВРЕМЕНИ
 * -------------------------------------------------------------------------
 * Вынесено из js/ui/replayScreen.tsx.
 * ========================================================================= */
import { Trash2 } from 'lucide-react';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { cn } from '@/ui/lib/cn.js';
import { ExpandableSection } from '@/ui/settings/shared.js';
import { bikeCatalog } from '../catalogData.js';
import { getLocale, localeInfo, t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import type { SavedReplayMeta } from '../replay/store.js';

export function formatReplayTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatSavedAt(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString(localeInfo(getLocale()).intl, { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function savedBikeLabel(bikeId: string): string {
  const found = bikeCatalog.find((b) => b.id === bikeId);
  return found ? bikeName(found) : bikeId || '—';
}

interface ReplaySavedListProps {
  saved: readonly SavedReplayMeta[];
  activeSavedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function ReplaySavedList({ saved, activeSavedId, onSelect, onDelete }: ReplaySavedListProps) {
  if (saved.length === 0) return null;
  return (
    <ExpandableSection label={t('replaySavedList', { count: saved.length })}>
      <div className="flex flex-col gap-1.5">
        {saved.map((item) => (
          <div
            key={item.id}
            className={cn(
              'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2',
              activeSavedId === item.id ? 'border-primary bg-accent' : 'border-border bg-card/70'
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(item.id)}
              className="flex min-w-0 flex-1 cursor-pointer flex-col border-0 bg-transparent p-0 text-left"
            >
              <span className="truncate text-xs font-semibold text-foreground">{savedBikeLabel(item.bikeId)}</span>
              <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                <span>
                  {formatReplayTime(item.durationS)} · {formatSavedAt(item.savedAt)}
                </span>
                {item.endedInCrash ? <Badge variant="warn">{t('replayCrashTag')}</Badge> : null}
              </span>
            </button>
            <Button
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground hover:text-destructive"
              title={t('replayDelete')}
              aria-label={t('replayDelete')}
              onClick={() => onDelete(item.id)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </ExpandableSection>
  );
}
