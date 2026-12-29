import type { CanEntry, Prepared, WizEntry } from './prepare';

export type TypeFilter = 'wizard' | 'canasta' | 'cross';
export type TimeRange = 'all' | '30d' | '90d' | '365d';

export interface Filters {
  type: TypeFilter;
  time: TimeRange;
  season: string | null;
  sessionId: string | null;
  /** Spielerzahl am Tisch (null = alle) */
  players: number | null;
  mode: 'all' | 'single' | 'teams';
  /** Wizard-Regelvariante "Stiche dürfen nicht aufgehen" */
  rule: 'all' | 'noEven' | 'free';
  minN: number;
  bayes: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  type: 'wizard',
  time: 'all',
  season: null,
  sessionId: null,
  players: null,
  mode: 'all',
  rule: 'all',
  minN: 1,
  bayes: false,
};

const DAY = 86_400_000;
const RANGE_DAYS: Record<TimeRange, number> = { all: Infinity, '30d': 30, '90d': 90, '365d': 365 };

export interface FilteredSet {
  wizard: WizEntry[];
  canasta: CanEntry[];
}

export function applyFilters(prep: Prepared, f: Filters, now = Date.now()): FilteredSet {
  const days = RANGE_DAYS[f.time];
  const minT = Number.isFinite(days) ? now - days * DAY : -Infinity;
  const common = (e: WizEntry | CanEntry): boolean => {
    if (e.t < minT) return false;
    if (f.sessionId && e.g.sessionId !== f.sessionId) return false;
    if (f.season) {
      const s = e.g.sessionId ? prep.sessions.get(e.g.sessionId) : undefined;
      if (!s || s.season !== f.season) return false;
    }
    if (f.players !== null && e.g.seats.length !== f.players) return false;
    return true;
  };
  const wizard =
    f.type === 'canasta' || f.mode === 'teams'
      ? []
      : prep.wizard.filter(
          (e) => common(e) && (f.rule === 'all' || (f.rule === 'noEven' ? e.g.config.noEvenBids : !e.g.config.noEvenBids)),
        );
  const canasta =
    f.type === 'wizard' || f.rule !== 'all'
      ? []
      : prep.canasta.filter((e) => common(e) && (f.mode === 'all' || e.g.config.mode === f.mode));
  return { wizard, canasta };
}

export function availableSeasons(prep: Prepared): string[] {
  const s = new Set<string>();
  for (const x of prep.sessions.values()) if (x.season) s.add(x.season);
  return [...s].sort();
}
