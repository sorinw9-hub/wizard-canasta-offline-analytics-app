import type { Trump, WizardConfig, WizardDraft, WizardGame, WizardRound } from '../domain/types';
import { averageRanks, placementScore, sum, trailingRun, winShares } from './stats';

export const WIZARD_DECK = 60;
export const WIZARD_MIN_PLAYERS = 3;
export const WIZARD_MAX_PLAYERS = 6;

export const maxRounds = (n: number): number => (n > 0 ? Math.floor(WIZARD_DECK / n) : 0);
export const cardsInRound = (r: number): number => r + 1;

export const dealerOf = (firstDealer: number, n: number, r: number): number => (n > 0 ? (((firstDealer + r) % n) + n) % n : 0);

/** Sitzreihenfolge der Ansage: beginnend links vom Geber, Geber zuletzt. */
export function bidOrder(n: number, dealer: number): number[] {
  const out: number[] = [];
  for (let i = 1; i <= n; i++) out.push((dealer + i) % n);
  return out;
}

/** Position (0 = 1. Ansager … n−1 = Geber) eines Sitzes. */
export const bidPosition = (seat: number, dealer: number, n: number): number => (((seat - dealer - 1) % n) + n) % n;

/** Wizard-Rundenwertung. */
export function wizardScore(bid: number, actual: number): number {
  return bid === actual ? 20 + 10 * actual : -10 * Math.abs(bid - actual);
}

/**
 * Verbotene Geber-Ansage bei "Stiche dürfen nicht aufgehen": f = k − Σ bisherige Bids,
 * nur relevant, wenn 0 ≤ f ≤ k.
 */
export function forbiddenBid(k: number, previousBidsSum: number, noEvenBids: boolean): number | null {
  if (!noEvenBids) return null;
  const f = k - previousBidsSum;
  return f >= 0 && f <= k ? f : null;
}

export type TableState = { kind: 'over' | 'under' | 'exact'; delta: number };

export function tableState(bidsSum: number, k: number): TableState {
  const delta = bidsSum - k;
  return { kind: delta > 0 ? 'over' : delta < 0 ? 'under' : 'exact', delta };
}

export interface RoundValidation {
  ok: boolean;
  errors: string[];
}

/**
 * Prüft eine abgeschlossene Runde.
 * - Σ Stiche ≤ k: Mit der Bombe gewinnt niemand den Bomben-Stich, daher darf Σ < k sein.
 * - Die Geber-Sperre wird hier bewusst nicht geprüft: Sie gilt nur während der Ansage
 *   (siehe `setBid`); eine Wolke darf die Geber-Ansage danach auf den gesperrten Wert ändern.
 * - Wolke: höchstens ±1 je Sitz, und auch die ursprüngliche Ansage (bids − cloud) muss in 0 … k liegen.
 */
export function validateWizardRound(round: Pick<WizardRound, 'bids' | 'tricks' | 'cloud'>, k: number, n: number): RoundValidation {
  const errors: string[] = [];
  if (round.bids.length !== n || round.tricks.length !== n) errors.push('Spieleranzahl passt nicht');
  if (round.cloud) {
    if (round.cloud.length !== n || round.cloud.some((c) => c !== -1 && c !== 0 && c !== 1)) errors.push('Ungültige Wolke');
    else if (round.cloud.some((c, s) => c !== 0 && ((round.bids[s] ?? 0) - c < 0 || (round.bids[s] ?? 0) - c > k))) errors.push('Wolke passt nicht zur Ansage');
  }
  for (const b of round.bids) if (!Number.isInteger(b) || b < 0 || b > k) errors.push(`Ungültige Ansage ${b}`);
  for (const t of round.tricks) if (!Number.isInteger(t) || t < 0 || t > k) errors.push(`Ungültige Stichzahl ${t}`);
  const tSum = sum(round.tricks);
  if (tSum > k) errors.push(`Σ Stiche = ${tSum}, maximal ${k}`);
  return { ok: errors.length === 0, errors };
}

/** Regel „Stiche dürfen nicht aufgehen“ greift ab Runde 2 (r ≥ 1); Runde 1 darf aufgehen. */
export const lockActive = (noEvenBids: boolean, r: number): boolean => noEvenBids && r > 0;

/* --------------------------------------------------------- Abgeleitet */

export interface WizardRoundDerived {
  r: number;
  k: number;
  dealer: number;
  bids: number[];
  tricks: number[];
  trump: Trump | null;
  points: number[];
  hits: boolean[];
  /** Kumulierte Punkte nach dieser Runde */
  cumulative: number[];
  /** Punkte vor dieser Runde */
  before: number[];
  /** Bid-Position je Sitz */
  positions: number[];
  bidsSum: number;
  /** Σbid − k */
  tableDelta: number;
  /** Geber war durch Regel gesperrt (0 ≤ f ≤ k) */
  dealerConstrained: boolean;
  forbidden: number | null;
  blind: boolean;
  /** Wolke je Sitz (−1 | 0 | +1) oder null, wenn in dieser Runde keine verzeichnet ist */
  cloud: number[] | null;
  /** Stiche ohne Gewinner (Bombe): k − Σ Stiche */
  noWinner: number;
  /** Stichverteilung vom Zettel geschätzt */
  estimated: boolean;
}

export interface WizardDerived {
  n: number;
  rounds: WizardRoundDerived[];
  totals: number[];
  ranks: number[];
  winShares: number[];
  placement: number[];
  hitStreak: number[];
  complete: boolean;
  /** Kumulierte Kurve inkl. Startpunkt 0: series[seat][0..R] */
  series: number[][];
}

/** Wolke einer Runde als vollständige Liste – null, wenn keine verzeichnet ist. */
export function roundCloud(rd: Pick<WizardRound, 'cloud'>, n: number): number[] | null {
  return rd.cloud?.some((c) => c !== 0) ? Array.from({ length: n }, (_, s) => rd.cloud![s] ?? 0) : null;
}

export function deriveWizardRounds(config: WizardConfig, n: number, rounds: readonly WizardRound[]): WizardRoundDerived[] {
  const out: WizardRoundDerived[] = [];
  let cum = new Array<number>(n).fill(0);
  rounds.forEach((rd, r) => {
    const k = cardsInRound(r);
    const dealer = dealerOf(config.firstDealer, n, r);
    const points: number[] = [];
    const hits: boolean[] = [];
    const positions: number[] = [];
    for (let s = 0; s < n; s++) {
      const b = rd.bids[s] ?? 0;
      const t = rd.tricks[s] ?? 0;
      points.push(wizardScore(b, t));
      hits.push(b === t);
      positions.push(bidPosition(s, dealer, n));
    }
    const before = cum;
    cum = cum.map((c, s) => c + (points[s] ?? 0));
    const bidsSum = sum(rd.bids);
    const cloud = roundCloud(rd, n);
    // Die Sperre galt für die Ansagen am Tisch, also vor einer Wolke
    const said = rd.bids.map((b, s) => b - (cloud?.[s] ?? 0));
    const forbidden = forbiddenBid(k, sum(said) - (said[dealer] ?? 0), lockActive(config.noEvenBids, r));
    out.push({
      r,
      k,
      dealer,
      bids: [...rd.bids],
      tricks: [...rd.tricks],
      trump: rd.trump ?? null,
      points,
      hits,
      cumulative: cum,
      before,
      positions,
      bidsSum,
      tableDelta: bidsSum - k,
      dealerConstrained: forbidden !== null,
      forbidden,
      blind: config.blindFirstRound && r === 0,
      cloud,
      noWinner: Math.max(0, k - sum(rd.tricks)),
      estimated: !!rd.estimated,
    });
  });
  return out;
}

export function deriveWizard(game: WizardGame): WizardDerived {
  const n = game.seats.length;
  const rounds = deriveWizardRounds(game.config, n, game.rounds);
  const totals = rounds.length ? [...rounds[rounds.length - 1]!.cumulative] : new Array<number>(n).fill(0);
  const ranks = averageRanks(totals);
  const series: number[][] = [];
  for (let s = 0; s < n; s++) series.push([0, ...rounds.map((rd) => rd.cumulative[s] ?? 0)]);
  const hitStreak: number[] = [];
  for (let s = 0; s < n; s++) hitStreak.push(trailingRun(rounds.map((rd) => rd.hits[s] ?? false)));
  return {
    n,
    rounds,
    totals,
    ranks,
    winShares: winShares(totals),
    placement: ranks.map((rk) => placementScore(rk, n)),
    hitStreak,
    complete: game.rounds.length >= game.config.rounds,
    series,
  };
}

/* ------------------------------------------------------------- Draft */

export function emptyDraft(n: number): WizardDraft {
  return { phase: 'bid', bids: new Array(n).fill(null), tricks: new Array(n).fill(null), trump: null };
}

/** Nächster Sitz in Ansage-Reihenfolge ohne Ansage (oder null). */
export function nextBidder(draft: WizardDraft, n: number, dealer: number): number | null {
  for (const s of bidOrder(n, dealer)) if (draft.bids[s] === null || draft.bids[s] === undefined) return s;
  return null;
}

/** Gesperrter Wert für einen Sitz im aktuellen Draft (nur Geber, nur wenn alle anderen angesagt haben). */
export function forbiddenForSeat(draft: WizardDraft, seat: number, n: number, dealer: number, k: number, noEvenBids: boolean): number | null {
  if (!noEvenBids || seat !== dealer) return null;
  let others = 0;
  for (let s = 0; s < n; s++) {
    if (s === dealer) continue;
    const b = draft.bids[s];
    if (b === null || b === undefined) return null;
    others += b;
  }
  return forbiddenBid(k, others, true);
}

/**
 * Ansage abgeschlossen: Stichphase erreicht oder schon Stiche eingetragen. Danach ist die
 * Geber-Sperre aus – Ansagen ändern sich nur noch per Wolke (±1) bzw. als Korrektur.
 */
export function draftClosed(d: WizardDraft): boolean {
  return d.phase === 'tricks' || d.tricks.some((t) => t !== null && t !== undefined);
}

export function draftComplete(draft: WizardDraft, phase: 'bid' | 'tricks'): boolean {
  const arr = phase === 'bid' ? draft.bids : draft.tricks;
  return arr.every((x) => x !== null && x !== undefined);
}

/** Restliche Stiche (k − Σ eingetragene). */
export function remainingTricks(draft: WizardDraft, k: number): number {
  return k - sum(draft.tricks.map((t) => t ?? 0));
}

/** "Rest dem letzten Spieler": Füllt den einzigen fehlenden Sitz (oder den Geber) mit k − Σ übrige. */
export function assignRestToLast(draft: WizardDraft, n: number, dealer: number, k: number): (number | null)[] | null {
  const tricks = [...draft.tricks];
  const missing = tricks.map((t, i) => (t === null || t === undefined ? i : -1)).filter((i) => i >= 0);
  let target: number;
  if (missing.length === 1) target = missing[0]!;
  else if (missing.length === 0) target = bidOrder(n, dealer)[n - 1]!;
  else {
    // Alle bis auf den letzten in Ansage-Reihenfolge müssen gesetzt sein
    const order = bidOrder(n, dealer);
    const last = order[n - 1]!;
    if (missing.some((m) => m !== last)) return null;
    target = last;
  }
  let others = 0;
  for (let s = 0; s < n; s++) if (s !== target) others += tricks[s] ?? 0;
  const rest = k - others;
  if (rest < 0 || rest > k) return null;
  tricks[target] = rest;
  return tricks;
}

export function finalizeDraft(draft: WizardDraft): WizardRound | null {
  if (!draftComplete(draft, 'bid') || !draftComplete(draft, 'tricks')) return null;
  const cloud = roundCloud(draft, draft.bids.length);
  return { bids: draft.bids.map((b) => b ?? 0), tricks: draft.tricks.map((t) => t ?? 0), trump: draft.trump, ...(cloud ? { cloud } : {}) };
}
