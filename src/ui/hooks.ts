import { useMemo } from 'react';
import { computeAnalytics, type AnalyticsBundle } from '../analytics';
import { groupAchievements, profileFilters, type Achievement } from '../analytics/playerProfile';
import { prepare, type Prepared } from '../analytics/prepare';
import { withDistinctInitials } from '../domain/initials';
import type { Player } from '../domain/types';
import { useStore } from '../store/store';

/** Bildschirmübergreifender Cache: prepare() nur einmal je Datenstand (nicht je Screen-Mount). */
let prepCache: { key: unknown[]; prep: Prepared } | null = null;

/** Memoisierte Analytics-Aufbereitung (neu nur bei Datenänderung). */
export function usePrepared(): Prepared {
  const players = useStore((s) => s.players);
  const sessions = useStore((s) => s.sessions);
  const games = useStore((s) => s.games);
  const settings = useStore((s) => s.settings);
  const { eloK, eloStart, eloBoost } = settings;
  return useMemo(() => {
    const key = [players, sessions, games, eloK, eloStart, eloBoost];
    if (prepCache && prepCache.key.length === key.length && prepCache.key.every((k, i) => k === key[i])) return prepCache.prep;
    const prep = prepare({ players, sessions, games, settings });
    prepCache = { key, prep };
    return prep;
  }, [players, sessions, games, eloK, eloStart, eloBoost]); // eslint-disable-line react-hooks/exhaustive-deps
}

const crossCache = new WeakMap<Prepared, Map<number, { bundle: AnalyticsBundle; ach: Map<string, Achievement[]> }>>();

/** All-Time-Cross-Bundle (Wizard + Canasta, ohne Filter) inkl. Erfolge – geteilt von Home & Spielerprofil. */
export function useCrossBundle(): { prep: Prepared; bundle: AnalyticsBundle; ach: Map<string, Achievement[]> } {
  const prep = usePrepared();
  const bayesM = useStore((s) => s.settings.bayesM);
  return useMemo(() => {
    let byM = crossCache.get(prep);
    if (!byM) {
      byM = new Map();
      crossCache.set(prep, byM);
    }
    let hit = byM.get(bayesM);
    if (!hit) {
      const bundle = computeAnalytics(prep, profileFilters(), bayesM);
      hit = { bundle, ach: groupAchievements(prep, bundle, bundle.extras) };
      byM.set(bayesM, hit);
    }
    return { prep, ...hit };
  }, [prep, bayesM]);
}

let viewCache: { raw: Player[]; list: Player[]; map: Map<string, Player> } | null = null;

/** Spieler für die Anzeige: Bei doppelten Initialen steht je Person ein eigenes Kürzel. Zum Bearbeiten die Originale aus dem Store nehmen. */
function playersView(raw: Player[]) {
  if (viewCache?.raw === raw) return viewCache;
  const list = withDistinctInitials(raw);
  viewCache = { raw, list, map: new Map(list.map((p) => [p.id, p])) };
  return viewCache;
}

export const usePlayerList = (): Player[] => playersView(useStore((s) => s.players)).list;
export const usePlayerMap = (): Map<string, Player> => playersView(useStore((s) => s.players)).map;

/** Ab so vielen ungesicherten Partien erinnert die App ans Backup. Im Claude-Konto sind die Daten sicherer als im Browser. */
export const useBackupThreshold = (): number => (useStore((s) => s.persistence) === 'cloud' ? 20 : 5);

/** Beendete echte Partien, die seit dem letzten Export dazukamen oder geändert wurden (auch nachgetragene mit altem Datum). */
export function useUnexportedCount(): number {
  const games = useStore((s) => s.games);
  const last = useStore((s) => s.settings.lastExportAt);
  return useMemo(() => games.filter((g) => g.status === 'finished' && !g.isDemo && Math.max(g.finishedAt ?? 0, g.updatedAt) > (last ?? 0)).length, [games, last]);
}

export function useBackupDue(): boolean {
  const n = useUnexportedCount();
  const threshold = useBackupThreshold();
  const snooze = useStore((s) => s.settings.backupSnooze) ?? 0;
  return n >= threshold && n > snooze;
}
