/**
 * Partie vom Zettel nachtragen: Auf dem Zettel stehen Ansagen und Punkte, aber keine Stiche.
 * Die Stiche lassen sich daraus rekonstruieren:
 *  – Treffer (Punkte > 0): gewertete Ansage b′ = (Punkte − 20) / 10 und Stiche = b′.
 *    Weicht b′ um 1 von der notierten Ansage ab, war eine Wolke im Spiel.
 *  – Fehlschlag (−10·d): Stiche = Ansage ± d.
 *  – Am Tisch: Σ Stiche = k, mit Bombe k − 1. Höchstens eine Wolke je Runde.
 * Das Ergebnis ist eindeutig, mehrdeutig oder widersprüchlich (Schreibfehler auf dem Zettel).
 */
import type { WizardRound } from '../domain/types';
import { sum } from './stats';
import { wizardScore } from './wizard';

/** Ergebnis eines Spielers laut Zettel */
export interface SheetEntry {
  /** notierte Ansage */
  bid: number;
  /** Punkte dieser Runde (nicht der Gesamtstand) */
  points: number;
}

/** Eine mögliche Erklärung der ganzen Runde */
export interface SheetSolution {
  /** gewertete Ansagen (nach Wolke) */
  bids: number[];
  tricks: number[];
  cloud: number[];
  /** Ein Stich ging an die Bombe */
  bomb: boolean;
}

export type SheetProblem =
  /** Punkte, die es bei dieser Ansage nicht geben kann (z. B. +50 bei Ansage 1) */
  | { kind: 'points'; seat: number }
  /** Es bräuchte mehr als eine Wolke */
  | { kind: 'clouds'; seats: number[] }
  /** Σ Stiche ist immer zu groß bzw. zu klein */
  | { kind: 'sum'; min: number; max: number }
  /** Σ Stiche geht nur mit anderen Zwischenwerten auf (z. B. nur gerade Summen) */
  | { kind: 'gap' };

export interface SheetResult {
  /** alle Erklärungen mit den wenigsten Wolken, wahrscheinlichste zuerst */
  solutions: SheetSolution[];
  problem: SheetProblem | null;
}

interface Cand {
  bid: number;
  tricks: number;
  cloud: number;
}

/** Karten im Spiel mit Wolke und Bombe */
const DECK = 62;

/** Mögliche Erklärungen für einen Spieler. */
export function sheetCandidates(e: SheetEntry, k: number): Cand[] {
  const out: Cand[] = [];
  const { bid, points } = e;
  if (!Number.isInteger(bid) || bid < 0 || bid > k || !Number.isInteger(points) || points % 10 !== 0) return out;
  for (const cloud of [0, -1, 1]) {
    const b = bid + cloud;
    if (b < 0 || b > k) continue;
    if (points > 0) {
      if (points === wizardScore(b, b)) out.push({ bid: b, tricks: b, cloud });
    } else if (points < 0) {
      const d = -points / 10;
      for (const t of [b + d, b - d]) if (t >= 0 && t <= k) out.push({ bid: b, tricks: t, cloud });
    }
  }
  return out;
}

/** Punkte, die zu einer notierten Ansage möglich sind: Treffer, Fehlschläge und Treffer dank Wolke. */
export interface SheetOption {
  points: number;
  kind: 'hit' | 'miss' | 'cloud';
  /** gewertete Ansage */
  bid: number;
}

export function sheetOptions(bid: number, k: number): SheetOption[] {
  const out: SheetOption[] = [{ points: wizardScore(bid, bid), kind: 'hit', bid }];
  for (let d = 1; d <= Math.max(bid, k - bid); d++) out.push({ points: -10 * d, kind: 'miss', bid });
  for (const c of [-1, 1]) if (bid + c >= 0 && bid + c <= k) out.push({ points: wizardScore(bid + c, bid + c), kind: 'cloud', bid: bid + c });
  return out;
}

/** Alle Erklärungen einer Runde aus notierten Ansagen und Punkten. */
export function solveSheetRound(entries: readonly SheetEntry[], k: number): SheetResult {
  const n = entries.length;
  const all = entries.map((e) => sheetCandidates(e, k));
  const bad = all.findIndex((c) => c.length === 0);
  if (bad >= 0) return { solutions: [], problem: { kind: 'points', seat: bad } };

  // Erzwungene Wolken: Treffer, die ohne Wolke nicht möglich sind
  const forced = all.flatMap((c, s) => (c.every((x) => x.cloud !== 0) ? [s] : []));
  if (forced.length > 1) return { solutions: [], problem: { kind: 'clouds', seats: forced } };

  const search = (maxClouds: number): SheetSolution[] => {
    const out: SheetSolution[] = [];
    const pick: Cand[] = [];
    const go = (s: number, tricks: number, clouds: number) => {
      if (tricks > k || clouds > maxClouds) return;
      if (s === n) {
        if (tricks < k - 1 || clouds !== maxClouds) return;
        out.push({ bids: pick.map((x) => x.bid), tricks: pick.map((x) => x.tricks), cloud: pick.map((x) => x.cloud), bomb: tricks === k - 1 });
        return;
      }
      for (const c of all[s]!) {
        pick[s] = c;
        go(s + 1, tricks + c.tricks, clouds + (c.cloud ? 1 : 0));
      }
    };
    go(0, 0, 0);
    return out;
  };

  // So wenig Annahmen wie möglich: eine Wolke nur, wenn es ohne keine Erklärung gibt
  let solutions = forced.length ? [] : search(0);
  if (!solutions.length) solutions = search(1);
  if (!solutions.length) {
    // Kleinste und größte Stichsumme mit höchstens einer Wolke am Tisch (eine erzwungene ist damit schon vergeben)
    const range = (f: (...t: number[]) => number) => {
      const of = (s: number, cloud: boolean) => all[s]!.filter((x) => (x.cloud !== 0) === cloud).map((x) => x.tricks);
      const plain = all.map((_, s) => f(...of(s, forced.includes(s))));
      const steps = forced.length ? [] : all.flatMap((_, s) => (of(s, true).length ? [f(...of(s, true)) - plain[s]!] : []));
      return sum(plain) + f(0, ...steps);
    };
    const min = range(Math.min);
    const max = range(Math.max);
    return { solutions: [], problem: min > k || max < k - 1 ? { kind: 'sum', min, max } : { kind: 'gap' } };
  }
  // Reihenfolge: Bombe so wahrscheinlich wie ihre Karte im Spiel, dann Fehlschläge möglichst gleich verteilt
  const pBomb = Math.min(0.98, (n * k) / DECK);
  const spread = (s: SheetSolution) => sum(s.tricks.map((t) => (t - k / n) ** 2));
  solutions.sort((a, b) => (b.bomb ? pBomb : 1 - pBomb) - (a.bomb ? pBomb : 1 - pBomb) || spread(a) - spread(b));
  return { solutions, problem: null };
}

/** Erklärung → speicherbare Runde */
export function sheetRound(s: SheetSolution, estimated: boolean): WizardRound {
  return {
    bids: [...s.bids],
    tricks: [...s.tricks],
    trump: null,
    ...(s.cloud.some((c) => c !== 0) ? { cloud: [...s.cloud] } : {}),
    ...(estimated ? { estimated: true } : {}),
  };
}
