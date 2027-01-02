/**
 * Record: die Bilanz einer Person auf einen Blick.
 * Canasta: Siege–Niederlagen der eigenen Partei. Wizard: jede Partie ist ein Duell gegen jeden Mitspieler, dazu die Plätze
 * je Spielerzahl. So zählt Platz 2 von 5 (3–1) mehr als Platz 2 von 3 (1–1), und 50 % sind an jedem Tisch genau die Mitte.
 */
import { competitionPlaces, pct } from '../engine/stats';
import type { FilteredSet } from './filters';

/** Siege, Niederlagen, Remis. Im Wizard: Mitspieler mit weniger, mit mehr und mit gleich vielen Punkten. */
export interface Tally {
  w: number;
  l: number;
  t: number;
}
export interface CanastaRecord extends Tally {
  games: number;
  single: Tally;
  team: Tally;
  /** in zeitlicher Reihenfolge */
  results: { gameId: string; t: number; res: keyof Tally }[];
}
export interface WizardRecord extends Tally {
  games: number;
  /** je Spielerzahl n, kleine Tische zuerst; places[i] = wie oft Platz i + 1 */
  tables: (Tally & { n: number; games: number; places: number[] })[];
  results: { gameId: string; t: number; place: number; n: number }[];
}
export interface PlayerRecord {
  canasta: CanastaRecord | null;
  wizard: WizardRecord | null;
}

const AT_TABLE = ['', '', 'zu zweit', 'zu dritt', 'zu viert', 'zu fünft', 'zu sechst'];
export const tableName = (n: number): string => AT_TABLE[n] ?? `zu ${n}`;

/** „4–2“, mit Remis „4–2–1“ */
export const recordText = ({ w, l, t }: Tally): string => (t ? `${w}–${l}–${t}` : `${w}–${l}`);
/** Siegquote in %, ein Remis zählt halb */
export const recordRate = ({ w, l, t }: Tally): number => pct(w + t / 2, w + l + t);
/** Zum Sortieren: Siege minus Niederlagen, bei gleicher Differenz die Quote */
export const recordSort = (r: Tally | null | undefined): number => (r ? r.w - r.l + recordRate(r) / 1000 : -Infinity);

const zero = (): Tally => ({ w: 0, l: 0, t: 0 });
const add = (to: Tally, x: Tally) => {
  to.w += x.w;
  to.l += x.l;
  to.t += x.t;
};
/** Ein Ergebnis gegen alle anderen: wie viele darunter, darüber, gleichauf */
const against = (scores: readonly number[], i: number): Tally => {
  const out = zero();
  scores.forEach((s, j) => {
    if (j !== i) out[s < scores[i]! ? 'w' : s > scores[i]! ? 'l' : 't']++;
  });
  return out;
};
/** Ausgang für eine Partei: allein vorn = Sieg, geteilter erster Platz = Remis, sonst Niederlage */
const outcome = (scores: readonly number[], i: number): keyof Tally => {
  const { l, t } = against(scores, i);
  return l ? 'l' : t ? 't' : 'w';
};

/** Records aller Personen mit mindestens einer abgeschlossenen Partie */
export function playerRecords(set: FilteredSet): Map<string, PlayerRecord> {
  const out = new Map<string, PlayerRecord>();
  const of = (id: string) => {
    let r = out.get(id);
    if (!r) out.set(id, (r = { canasta: null, wizard: null }));
    return r;
  };
  for (const { g, d, t } of set.wizard) {
    const n = g.seats.length;
    const places = competitionPlaces(d.totals);
    g.seats.forEach((id, i) => {
      const r = (of(id).wizard ??= { ...zero(), games: 0, tables: [], results: [] });
      let table = r.tables.find((x) => x.n === n);
      if (!table) {
        r.tables.push((table = { ...zero(), n, games: 0, places: Array<number>(n).fill(0) }));
        r.tables.sort((a, b) => a.n - b.n);
      }
      const duels = against(d.totals, i);
      add(r, duels);
      add(table, duels);
      r.games++;
      table.games++;
      table.places[places[i]! - 1]!++;
      r.results.push({ gameId: g.id, t, place: places[i]!, n });
    });
  }
  for (const { g, d, t } of set.canasta)
    g.config.sides.forEach((side, i) => {
      const res = outcome(d.totals, i);
      for (const id of side) {
        const r = (of(id).canasta ??= { ...zero(), games: 0, single: zero(), team: zero(), results: [] });
        r[res]++;
        r[g.config.mode === 'teams' ? 'team' : 'single'][res]++;
        r.games++;
        r.results.push({ gameId: g.id, t, res });
      }
    });
  return out;
}

/** Record eines Canasta-Teams in genau dieser Besetzung; null, wenn es noch nie zusammen gespielt hat */
export function teamRecord(canasta: FilteredSet['canasta'], ids: readonly string[]): Tally | null {
  const key = [...ids].sort().join();
  const r = zero();
  for (const { g, d } of canasta) {
    const i = g.config.sides.findIndex((s) => [...s].sort().join() === key);
    if (i >= 0) r[outcome(d.totals, i)]++;
  }
  return r.w + r.l + r.t ? r : null;
}
