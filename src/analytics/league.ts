/**
 * Elo-Ligen: feste Stufen um den Startwert. Alle starten in Gold; wer klettert, erreicht Platin, Diamant und Legende.
 * Die Liga ist nur ein Name für den Elo-Bereich, gerechnet wird überall mit der Elo selbst.
 */
export interface League {
  id: 'bronze' | 'silber' | 'gold' | 'platin' | 'diamant' | 'legende';
  name: string;
  /** untere Grenze als Abstand zum Startwert */
  from: number;
}

export const LEAGUES: readonly League[] = [
  { id: 'bronze', name: 'Bronze', from: -Infinity },
  { id: 'silber', name: 'Silber', from: -200 },
  { id: 'gold', name: 'Gold', from: -50 },
  { id: 'platin', name: 'Platin', from: 100 },
  { id: 'diamant', name: 'Diamant', from: 250 },
  { id: 'legende', name: 'Legende', from: 400 },
];
/** Breite einer Liga */
const STEP = 150;

export const leagueTier = (elo: number, start = 1500): number => {
  // Gerundet wie angezeigt: Wer „1600“ liest, ist auch in Platin
  const d = Math.round(elo) - start;
  let t = 0;
  LEAGUES.forEach((l, i) => {
    if (d >= l.from) t = i;
  });
  return t;
};
export const leagueOf = (elo: number, start = 1500): League => LEAGUES[leagueTier(elo, start)]!;

/** Fortschritt in der Liga und Elo bis zur nächsten (null = höchste Liga). Bronze zählt ab 150 unter Silber. */
export function leagueProgress(elo: number, start = 1500): { league: League; next: League | null; missing: number; share: number } {
  const t = leagueTier(elo, start);
  const league = LEAGUES[t]!;
  const next = LEAGUES[t + 1] ?? null;
  const d = Math.round(elo) - start;
  const lo = Number.isFinite(league.from) ? league.from : LEAGUES[1]!.from - STEP;
  const hi = next ? next.from : league.from + STEP;
  return { league, next, missing: next ? next.from - d : 0, share: Math.max(0, Math.min(1, (d - lo) / (hi - lo))) };
}
