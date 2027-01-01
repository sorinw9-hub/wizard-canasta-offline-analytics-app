/**
 * Sichten auf die Elo-Wertungen: Rangliste mit Unsicherheit, Matchup-Matrix, Siegchancen vor der Partie.
 * Pure functions auf `Prepared` – unabhängig von Filtern (Elo läuft immer über alle Partien).
 */
import { CI95, pAhead, pStronger, sideState, standing, winChances, type EloResult } from '../engine/elo';
import type { Prepared } from './prepare';

export type EloTrack = 'combo' | 'wizard' | 'canasta';

export const ELO_TRACKS: { key: EloTrack; label: string; short: string; info: 'comboElo' | 'elo' | 'canastaElo' }[] = [
  { key: 'combo', label: 'Combo', short: 'Combo', info: 'comboElo' },
  { key: 'wizard', label: 'Wizard', short: 'W', info: 'elo' },
  { key: 'canasta', label: 'Canasta', short: 'C', info: 'canastaElo' },
];

export const trackResult = (prep: Prepared, track: EloTrack): EloResult => (track === 'combo' ? prep.eloCombo : track === 'wizard' ? prep.eloWizard : prep.eloCanasta);

/** Verlauf einer Person: Index 0 = Start, Index i = Stand nach der i-ten Partie der Wertung */
export interface EloPath {
  playerId: string;
  /** Rating; null, solange die Person noch nicht dabei war. Der erste Wert ist immer der Startwert, direkt vor der ersten eigenen Partie. */
  r: (number | null)[];
  /** σ zum selben Zeitpunkt */
  rd: (number | null)[];
  /** hat die Person diese Partie mitgespielt? */
  played: boolean[];
}

export interface EloTimeline {
  start: number;
  /** gewertete Partien in Elo-Reihenfolge; `paths[…].r[i + 1]` ist der Stand nach `games[i]` */
  games: { gameId: string; t: number }[];
  paths: EloPath[];
}

/** Elo-Verläufe mit echtem Startpunkt: Jede Linie beginnt beim Startwert, nicht erst nach der ersten Partie. */
export function eloTimeline(prep: Prepared, track: EloTrack, ids?: readonly string[]): EloTimeline {
  const res = trackResult(prep, track);
  const games = [...res.perGame].map(([gameId, m]) => ({ gameId, t: [...m.values()][0]?.t ?? 0 }));
  const paths = (ids ?? [...res.history.keys()])
    .filter((id) => res.history.has(id))
    .map<EloPath>((playerId) => {
      const r: (number | null)[] = [null];
      const rd: (number | null)[] = [null];
      const played = [false];
      let cur: number | null = null;
      let sd: number | null = null;
      games.forEach((g, i) => {
        const e = res.perGame.get(g.gameId)?.get(playerId);
        if (e) {
          if (cur === null) [r[i], rd[i]] = [prep.eloStart, res.params.rd0];
          [cur, sd] = [e.after, e.rdAfter];
        }
        r.push(cur);
        rd.push(sd);
        played.push(!!e);
      });
      return { playerId, r, rd, played };
    });
  return { start: prep.eloStart, games, paths };
}

export interface LadderEntry {
  playerId: string;
  r: number;
  /** σ inkl. Pause bis heute */
  rd: number;
  games: number;
  provisional: boolean;
  lo95: number;
  hi95: number;
  /** Rang (1 = bestes Rating) */
  rank: number;
  /** nächstschwächere Person in der Liste und P(wirklich stärker als sie) */
  nextId: string | null;
  pNext: number | null;
}

/** Rangliste einer Wertung (nur Spieler mit mindestens einer Partie, optional gefiltert). */
export function eloLadder(prep: Prepared, track: EloTrack, now: number, eligible: (pid: string) => boolean = () => true): LadderEntry[] {
  const res = trackResult(prep, track);
  const rows = [...res.history.keys()]
    .filter((pid) => eligible(pid))
    .map((pid) => {
      const st = standing(res, pid, now);
      return { playerId: pid, r: st.r, rd: st.rd, games: st.games, provisional: st.provisional, lo95: st.r - CI95 * st.rd, hi95: st.r + CI95 * st.rd, rank: 0, nextId: null as string | null, pNext: null as number | null };
    })
    .sort((a, b) => b.r - a.r || a.playerId.localeCompare(b.playerId));
  rows.forEach((row, i) => {
    row.rank = i + 1;
    const next = rows[i + 1];
    if (next) {
      row.nextId = next.playerId;
      row.pNext = pStronger(row.r, row.rd, next.r, next.rd);
    }
  });
  return rows;
}

export interface Matchup {
  /** P(Zeile landet vor Spalte) in einer Partie */
  ahead: number;
  /** P(Zeile ist wirklich stärker) */
  stronger: number;
}

/** Matchup-Matrix aus einer Rangliste: Schlüssel `${a}|${b}` */
export function eloMatchups(rows: readonly LadderEntry[]): Map<string, Matchup> {
  const out = new Map<string, Matchup>();
  for (const a of rows)
    for (const b of rows) {
      if (a.playerId === b.playerId) continue;
      out.set(`${a.playerId}|${b.playerId}`, { ahead: pAhead(a.r, a.rd, b.r, b.rd), stronger: pStronger(a.r, a.rd, b.r, b.rd) });
    }
  return out;
}

export interface SideForecast {
  /** Siegchance (0…1) */
  p: number;
  /** Partei-Rating (Ø) und Partei-σ */
  r: number;
  rd: number;
  /** mindestens ein Mitglied mit vorläufigem Rating */
  provisional: boolean;
}

/**
 * Siegchancen vor einer Partie (Luce-Modell auf der Elo-Skala). Für Canasta-Teams: Partei-Rating = Ø, σ = √(Ø σ²).
 * Unbekannte Spieler starten mit Startwert und σ₀.
 */
export function preGameForecast(prep: Prepared, track: 'wizard' | 'canasta', sides: readonly (readonly string[])[], now: number): SideForecast[] {
  const res = trackResult(prep, track);
  const states = sides.map((side) => {
    const members = side.map((pid) => standing(res, pid, now));
    const st = sideState(members, res.params);
    return { ...st, provisional: members.some((m) => m.provisional) };
  });
  const p = winChances(states);
  return states.map((s, i) => ({ p: p[i] ?? 0, r: s.r, rd: s.rd, provisional: s.provisional }));
}
