import type { CanastaBonuses, CanastaConfig, CanastaGame, CanastaHand, CanastaSideDetail, GoOut } from '../domain/types';
import { averageRanks, maxOf, placementScore, sum, winShares } from './stats';

export const CANASTA_TARGETS: readonly (number | null)[] = [5000, 7500, 10000, null];

/** Erstmeldungs-Hürde nach aktuellem Stand. */
export function meldThreshold(score: number): 15 | 50 | 90 | 120 {
  if (score < 0) return 15;
  if (score < 1500) return 50;
  if (score < 3000) return 90;
  return 120;
}

export type ThresholdZone = 15 | 50 | 90 | 120;
export const THRESHOLD_ZONES: readonly ThresholdZone[] = [15, 50, 90, 120];

/** Schnell-Kartenrechner: Kartenwerte */
export const CARD_VALUES = [
  { key: 'joker', label: 'Joker', value: 50 },
  { key: 'two', label: '2', value: 20 },
  { key: 'ace', label: 'A', value: 20 },
  { key: 'high', label: '8–K', value: 10 },
  { key: 'low', label: '4–7', value: 5 },
  { key: 'b3', label: 'Schw. 3', value: 5 },
] as const;
export type CardKey = (typeof CARD_VALUES)[number]['key'];

export function cardSum(counts: Partial<Record<CardKey, number>>): number {
  let s = 0;
  for (const c of CARD_VALUES) s += Math.max(0, Math.floor(counts[c.key] ?? 0)) * c.value;
  return s;
}

export function redThreeScore(n: number, melded: boolean, b: CanastaBonuses): number {
  const cnt = Math.max(0, Math.min(4, Math.floor(n)));
  const raw = cnt === 4 ? b.allRedThrees : cnt * b.redThree;
  return melded ? raw : -raw;
}

export function goOutBonus(out: GoOut, b: CanastaBonuses): number {
  return out === 'regular' ? b.goOut : out === 'concealed' ? b.goOutConcealed : 0;
}

export interface CanastaBreakdown {
  pure: number;
  mixed: number;
  wild: number;
  redThrees: number;
  goOut: number;
  table: number;
  /** negativ (Abzug) */
  hand: number;
  total: number;
}

export function emptySideDetail(): CanastaSideDetail {
  return { out: 'none', pure: 0, mixed: 0, wild: 0, redThrees: 0, melded: true, table: 0, hand: 0 };
}

/** Punkte einer Partei in einer Detail-Hand: Boni + Tisch − Hand. */
export function sideBreakdown(d: CanastaSideDetail, cfg: Pick<CanastaConfig, 'bonuses' | 'wildCanastas'>): CanastaBreakdown {
  const b = cfg.bonuses;
  const m = d.melded ? 1 : 0;
  const pure = m * Math.max(0, d.pure) * b.pure;
  const mixed = m * Math.max(0, d.mixed) * b.mixed;
  const wild = cfg.wildCanastas ? m * Math.max(0, d.wild) * b.wild : 0;
  const redThrees = redThreeScore(d.redThrees, d.melded, b);
  const goOut = d.melded ? goOutBonus(d.out, b) : 0;
  const table = m * Math.max(0, d.table);
  const hand = -Math.max(0, d.hand);
  return { pure, mixed, wild, redThrees, goOut, table, hand, total: pure + mixed + wild + redThrees + goOut + table + hand };
}

export function handScores(hand: CanastaHand, cfg: CanastaConfig): number[] {
  const sides = cfg.sides.length;
  if (hand.isDetailed && hand.detail) return hand.detail.map((d) => sideBreakdown(d, cfg).total);
  const q = hand.quick ?? [];
  return Array.from({ length: sides }, (_, i) => (Number.isFinite(q[i]) ? Math.round(q[i]!) : 0));
}

export interface HandValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateCanastaHand(hand: CanastaHand, cfg: CanastaConfig): HandValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sides = cfg.sides.length;
  if (hand.isDetailed) {
    const d = hand.detail ?? [];
    if (d.length !== sides) errors.push('Parteien-Anzahl passt nicht');
    const outs = d.filter((x) => x.out !== 'none').length;
    if (outs > 1) errors.push('Nur eine Partei kann ausmachen');
    const r3 = sum(d.map((x) => x.redThrees));
    if (r3 > 4) errors.push(`Σ Rote Dreien = ${r3} (max. 4)`);
    d.forEach((x, i) => {
      for (const [k, v] of Object.entries({ pure: x.pure, mixed: x.mixed, wild: x.wild, table: x.table, hand: x.hand, redThrees: x.redThrees })) {
        if (!Number.isInteger(v) || v < 0) errors.push(`Partei ${i + 1}: ${k} ungültig`);
      }
      if (x.out !== 'none' && !x.melded) errors.push(`Partei ${i + 1}: Ausmachen ohne Auslage unmöglich`);
      if (x.out !== 'none' && x.hand > 0) warnings.push(`Partei ${i + 1}: macht aus, hat aber Handabzug`);
      if (x.out !== 'none' && x.pure + x.mixed + x.wild === 0) warnings.push(`Partei ${i + 1}: Ausmachen ohne Canasta?`);
      if (x.table % 5 !== 0 || x.hand % 5 !== 0) warnings.push(`Partei ${i + 1}: Kartenpunkte nicht durch 5 teilbar`);
    });
    if (outs === 0) warnings.push('Niemand hat ausgemacht');
  } else {
    const q = hand.quick ?? [];
    if (q.length !== sides) errors.push('Parteien-Anzahl passt nicht');
    q.forEach((v, i) => {
      if (!Number.isFinite(v) || !Number.isInteger(v)) errors.push(`Partei ${i + 1}: Punkte ungültig`);
    });
  }
  return { ok: errors.length === 0, errors, warnings };
}

/* --------------------------------------------------------- Abgeleitet */

export interface CanastaHandDerived {
  h: number;
  isDetailed: boolean;
  scores: number[];
  before: number[];
  after: number[];
  breakdown: CanastaBreakdown[] | null;
  detail: CanastaSideDetail[] | null;
  /** Partei, die ausgemacht hat (oder −1) */
  outSide: number;
  outType: GoOut;
  thresholds: ThresholdZone[];
}

export interface CanastaDerived {
  sides: number;
  hands: CanastaHandDerived[];
  totals: number[];
  ranks: number[];
  winShares: number[];
  placement: number[];
  targetReached: boolean;
  /** series[side][0..H] inkl. Startpunkt 0 */
  series: number[][];
  sideOfPlayer: Map<string, number>;
}

export function deriveCanastaHands(cfg: CanastaConfig, hands: readonly CanastaHand[]): CanastaHandDerived[] {
  const S = cfg.sides.length;
  let cum = new Array<number>(S).fill(0);
  return hands.map((hand, h) => {
    const scores = handScores(hand, cfg);
    const before = cum;
    cum = cum.map((c, i) => c + (scores[i] ?? 0));
    const det = hand.isDetailed && hand.detail ? hand.detail : null;
    const outSide = det ? det.findIndex((d) => d.out !== 'none') : -1;
    return {
      h,
      isDetailed: !!det,
      scores,
      before,
      after: cum,
      breakdown: det ? det.map((d) => sideBreakdown(d, cfg)) : null,
      detail: det,
      outSide,
      outType: outSide >= 0 && det ? det[outSide]!.out : 'none',
      thresholds: before.map(meldThreshold),
    };
  });
}

export function deriveCanasta(game: CanastaGame): CanastaDerived {
  const cfg = game.config;
  const S = cfg.sides.length;
  const hands = deriveCanastaHands(cfg, game.hands);
  const totals = hands.length ? [...hands[hands.length - 1]!.after] : new Array<number>(S).fill(0);
  const ranks = averageRanks(totals);
  const series: number[][] = [];
  for (let s = 0; s < S; s++) series.push([0, ...hands.map((h) => h.after[s] ?? 0)]);
  const sideOfPlayer = new Map<string, number>();
  cfg.sides.forEach((side, i) => side.forEach((p) => sideOfPlayer.set(p, i)));
  return {
    sides: S,
    hands,
    totals,
    ranks,
    winShares: winShares(totals),
    placement: ranks.map((r) => placementScore(r, S)),
    targetReached: cfg.target !== null && hands.length > 0 && maxOf(totals) >= cfg.target,
    series,
    sideOfPlayer,
  };
}

export const sideLabel = (cfg: CanastaConfig, i: number, nameOf: (id: string) => string): string =>
  (cfg.sides[i] ?? []).map(nameOf).join(' & ') || `Partei ${i + 1}`;
