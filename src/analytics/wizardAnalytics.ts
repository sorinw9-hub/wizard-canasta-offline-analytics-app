import type { Trump } from '../domain/types';
import { TRUMPS } from '../domain/types';
import {
  competitionPlaces,
  iqr,
  isPodium,
  longestRun,
  maxOf,
  mean,
  median,
  minOf,
  pct,
  safeDiv,
  shrink,
  standardizedDiff,
  stdDev,
  wilson,
  type Interval,
  type Stratum,
} from '../engine/stats';
import type { Prepared, WizEntry } from './prepare';
import { wizardPhases, type PhaseAnalytics } from './wizardPhases';
import { wizardSpecial, type SpecialStats } from './wizardSpecial';

/* ----------------------------------------------------------- Bausteine */

export interface RateStat {
  n: number;
  hits: number;
  rate: number;
  ci: Interval;
}
export interface PtsStat extends RateStat {
  avgPts: number;
}

class RateAcc {
  n = 0;
  hits = 0;
  pts = 0;
  add(hit: boolean, pts = 0) {
    this.n++;
    if (hit) this.hits++;
    this.pts += pts;
  }
  rate(): RateStat {
    return { n: this.n, hits: this.hits, rate: pct(this.hits, this.n), ci: wilson(this.hits, this.n) };
  }
  pstat(): PtsStat {
    return { ...this.rate(), avgPts: safeDiv(this.pts, this.n) };
  }
}

/** Kartenzahl-Bänder für k-adjustierte Baselines (Confounder-Kontrolle). */
export const kBand = (k: number): number => (k <= 3 ? 0 : k <= 6 ? 1 : k <= 10 ? 2 : k <= 15 ? 3 : 4);

/**
 * Vergleich Test- vs. Baseline-Runden mit gleicher Kartenzahl-Verteilung: Σ_{Testrunden} HitRate_base(kBand) / n.
 * Testrunden, zu denen es keine Vergleichsrunde mit ähnlicher Kartenzahl gibt, zählen im Vergleich nicht mit.
 */
class KAdjAcc {
  test = new RateAcc();
  base = new RateAcc();
  private strata: Stratum[] = Array.from({ length: 5 }, () => ({ a: { n: 0, hits: 0 }, b: { n: 0, hits: 0 } }));
  private add(side: 'a' | 'b', hit: boolean, k: number) {
    const x = this.strata[kBand(k)]![side];
    x.n++;
    if (hit) x.hits++;
  }
  addTest(hit: boolean, k: number, pts = 0) {
    this.test.add(hit, pts);
    this.add('a', hit, k);
  }
  addBase(hit: boolean, k: number, pts = 0) {
    this.base.add(hit, pts);
    this.add('b', hit, k);
  }
  result(): KAdjResult {
    const c = standardizedDiff(this.strata);
    return { test: this.test.rate(), base: this.base.rate(), n: c?.n ?? 0, rate: c?.rate ?? 0, ref: c?.ref ?? 0, delta: c?.delta ?? 0, band: c?.band ?? 0 };
  }
}

/** Ab so vielen vergleichbaren Runden zeigt die App einen Wert; darunter steht nur die Zahl der Runden. */
export const K_ADJ_MIN = 5;

/** Trefferquote unter einer Bedingung gegen die eigenen übrigen Runden mit ähnlich vielen Karten */
export interface KAdjResult {
  test: RateStat;
  base: RateStat;
  /** vergleichbare Testrunden (0 = kein Vergleich möglich), ihre Quote und die der Vergleichsrunden in % */
  n: number;
  rate: number;
  ref: number;
  /** Unterschied in Prozentpunkten und seine 95-%-Zufallsspanne (±) */
  delta: number;
  band: number;
}

export type BucketKey = 'zero' | 'low' | 'mid' | 'high';
export const BUCKETS: { key: BucketKey; label: string }[] = [
  { key: 'zero', label: '0er' },
  { key: 'low', label: '1–2' },
  { key: 'mid', label: '3–4' },
  { key: 'high', label: '5+' },
];
export const bucketOf = (bid: number): BucketKey => (bid === 0 ? 'zero' : bid <= 2 ? 'low' : bid <= 4 ? 'mid' : 'high');

export type EvKey = '0' | '1' | '2' | '3' | '4+';
export const EV_KEYS: EvKey[] = ['0', '1', '2', '3', '4+'];
const evOf = (bid: number): EvKey => (bid >= 4 ? '4+' : (String(bid) as EvKey));

export type SeatKey = 'first' | 'middle' | 'last';
export type TableKey = 'over' | 'under' | 'exact' | 'over1' | 'over2' | 'over3';

/** Clutch = die letzten drei gespielten Runden (r 0-basiert, R = gespielte Runden). Die Drittel-Phasen stehen in wizardPhases.ts. */
export const CLUTCH_ROUNDS = 3;
export const isClutch = (r: number, R: number): boolean => r >= R - CLUTCH_ROUNDS;

export interface SwingRef {
  value: number;
  gameId: string;
  round: number;
}

export interface WizardPlayerStats {
  playerId: string;
  // Core
  games: number;
  wins: number;
  winRate: number;
  winCI: Interval;
  podiumRate: number;
  avgRank: number;
  placement: number;
  avgFinal: number;
  medianFinal: number;
  iqrFinal: number;
  high: number;
  low: number;
  avgPerRound: number;
  volatility: number;
  rae: number;
  longestWinStreak: number;
  longestHitStreak: number;
  // Bidding
  rounds: number;
  hit: RateStat;
  avgBid: number;
  avgTricks: number;
  aggression: number;
  trickShare: number;
  buckets: Record<BucketKey, RateStat>;
  mse: number;
  mae: number;
  calibration: { bid: number; n: number; avgActual: number }[];
  hitAvgPts: number;
  missAvgLoss: number;
  ev: Record<EvKey, { n: number; ev: number }>;
  blind: RateStat;
  // Kontext
  seat: Record<SeatKey, PtsStat>;
  /** test = Geber mit gesperrter Ansage, base = alle eigenen Runden ohne Sperre */
  dealerCurse: KAdjResult;
  table: Record<TableKey, PtsStat>;
  /** Letzte drei gespielten Runden */
  clutch: PtsStat;
  leadConversion: { n: number; wins: number; rate: number };
  desperation: { n: number; aggression: number; delta: number; ev: number };
  /** test = Runden direkt nach −20 oder schlechter, base = alle übrigen ab Runde 2 */
  tilt: KAdjResult;
  wpa: { total: number; perGame: number; clutch: number; best: SwingRef | null; worst: SwingRef | null };
  trump: Record<Trump, PtsStat>;
  elo: number;
  // Bayes-adjustiert
  adj: { winRate: number; placement: number; hitRate: number };
}

export interface WizardAnalytics {
  players: WizardPlayerStats[];
  games: number;
  rounds: number;
  global: { winRate: number; placement: number; hitRate: number; medianVol: number; medianPpr: number; clutchRate: number };
  /** Early-, Mid- und Lategame je Spieler und am Tisch */
  phases: PhaseAnalytics;
  /** Wolke und Bombe */
  special: SpecialStats;
}

interface Acc {
  games: number;
  wins: number;
  podium: number;
  rankSum: number;
  placementSum: number;
  finals: number[];
  roundPts: number[];
  winSeq: boolean[];
  hitStreakMax: number;
  hit: RateAcc;
  bidSum: number;
  trickSum: number;
  aggrSum: number;
  shareSum: number;
  buckets: Record<BucketKey, RateAcc>;
  signed: number;
  abs: number;
  calib: Map<number, { n: number; s: number }>;
  hitPts: number;
  hitN: number;
  missPts: number;
  missN: number;
  ev: Record<EvKey, { n: number; s: number }>;
  blind: RateAcc;
  seat: Record<SeatKey, RateAcc>;
  dealer: KAdjAcc;
  table: Record<TableKey, RateAcc>;
  clutch: RateAcc;
  leadN: number;
  leadW: number;
  despN: number;
  despAggr: number;
  despPts: number;
  tilt: KAdjAcc;
  wpa: number;
  wpaClutch: number;
  best: SwingRef | null;
  worst: SwingRef | null;
  trump: Record<Trump, RateAcc>;
}

const newAcc = (): Acc => ({
  games: 0,
  wins: 0,
  podium: 0,
  rankSum: 0,
  placementSum: 0,
  finals: [],
  roundPts: [],
  winSeq: [],
  hitStreakMax: 0,
  hit: new RateAcc(),
  bidSum: 0,
  trickSum: 0,
  aggrSum: 0,
  shareSum: 0,
  buckets: { zero: new RateAcc(), low: new RateAcc(), mid: new RateAcc(), high: new RateAcc() },
  signed: 0,
  abs: 0,
  calib: new Map(),
  hitPts: 0,
  hitN: 0,
  missPts: 0,
  missN: 0,
  ev: { '0': { n: 0, s: 0 }, '1': { n: 0, s: 0 }, '2': { n: 0, s: 0 }, '3': { n: 0, s: 0 }, '4+': { n: 0, s: 0 } },
  blind: new RateAcc(),
  seat: { first: new RateAcc(), middle: new RateAcc(), last: new RateAcc() },
  dealer: new KAdjAcc(),
  table: { over: new RateAcc(), under: new RateAcc(), exact: new RateAcc(), over1: new RateAcc(), over2: new RateAcc(), over3: new RateAcc() },
  clutch: new RateAcc(),
  leadN: 0,
  leadW: 0,
  despN: 0,
  despAggr: 0,
  despPts: 0,
  tilt: new KAdjAcc(),
  wpa: 0,
  wpaClutch: 0,
  best: null,
  worst: null,
  trump: { red: new RateAcc(), yellow: new RateAcc(), green: new RateAcc(), blue: new RateAcc(), none: new RateAcc() },
});

/* ----------------------------------------------------------- Engine */

export function wizardAnalytics(prep: Prepared, entries: readonly WizEntry[], bayesM: number): WizardAnalytics {
  const accs = new Map<string, Acc>();
  const get = (p: string) => {
    let a = accs.get(p);
    if (!a) {
      a = newAcc();
      accs.set(p, a);
    }
    return a;
  };
  let totalRounds = 0;

  for (const e of entries) {
    const { g, d } = e;
    const n = d.n;
    const R = d.rounds.length;
    totalRounds += R;
    const wpa = prep.wpaWizard(e);
    const half = Math.floor(R / 2);
    const halfLeaders = new Set<number>();
    if (half >= 1) {
      const cum = d.rounds[half - 1]!.cumulative;
      const top = maxOf(cum);
      cum.forEach((c, s) => c === top && halfLeaders.add(s));
    }
    const places = competitionPlaces(d.totals);
    g.seats.forEach((pid, s) => {
      const a = get(pid);
      a.games++;
      a.wins += d.winShares[s]!;
      a.winSeq.push(d.winShares[s]! > 0);
      if (isPodium(places[s]!, n)) a.podium++;
      a.rankSum += d.ranks[s]!;
      a.placementSum += d.placement[s]!;
      a.finals.push(d.totals[s]!);
      a.hitStreakMax = Math.max(a.hitStreakMax, longestRun(d.rounds.map((rd) => rd.hits[s]!)));
      if (halfLeaders.has(s)) {
        a.leadN++;
        a.leadW += d.winShares[s]! > 0 ? 1 : 0;
      }
      d.rounds.forEach((rd, r) => {
        const b = rd.bids[s]!;
        const t = rd.tricks[s]!;
        const pts = rd.points[s]!;
        const hit = rd.hits[s]!;
        const k = rd.k;
        a.roundPts.push(pts);
        a.hit.add(hit, pts);
        a.bidSum += b;
        a.trickSum += t;
        const aggr = ((b / k) * n) * 100;
        a.aggrSum += aggr;
        a.shareSum += ((t / k) * n) * 100;
        a.buckets[bucketOf(b)].add(hit, pts);
        a.signed += t - b;
        a.abs += Math.abs(t - b);
        const c = a.calib.get(b) ?? { n: 0, s: 0 };
        c.n++;
        c.s += t;
        a.calib.set(b, c);
        if (hit) {
          a.hitPts += pts;
          a.hitN++;
        } else {
          a.missPts += pts;
          a.missN++;
        }
        const ev = a.ev[evOf(b)];
        ev.n++;
        ev.s += pts;
        if (rd.blind) a.blind.add(hit, pts);
        const pos = rd.positions[s]!;
        a.seat[pos === 0 ? 'first' : pos === n - 1 ? 'last' : 'middle'].add(hit, pts);
        if (s === rd.dealer && rd.dealerConstrained) a.dealer.addTest(hit, k, pts);
        else a.dealer.addBase(hit, k, pts);
        const td = rd.tableDelta;
        a.table[td > 0 ? 'over' : td < 0 ? 'under' : 'exact'].add(hit, pts);
        if (td > 0) a.table[td === 1 ? 'over1' : td === 2 ? 'over2' : 'over3'].add(hit, pts);
        const clutch = isClutch(r, R);
        if (clutch) {
          a.clutch.add(hit, pts);
          const lead = maxOf(rd.before);
          if (rd.before[s]! < lead) {
            a.despN++;
            a.despAggr += aggr;
            a.despPts += pts;
          }
        }
        if (r >= 1) {
          if (d.rounds[r - 1]!.points[s]! <= -20) a.tilt.addTest(hit, k, pts);
          else a.tilt.addBase(hit, k, pts);
        }
        if (rd.trump) a.trump[rd.trump].add(hit, pts);
        const w = wpa[r]?.[s] ?? 0;
        a.wpa += w;
        if (clutch) a.wpaClutch += w;
        if (!a.best || w > a.best.value) a.best = { value: w, gameId: g.id, round: r };
        if (!a.worst || w < a.worst.value) a.worst = { value: w, gameId: g.id, round: r };
      });
    });
  }

  const raw: WizardPlayerStats[] = [];
  for (const [pid, a] of accs) {
    const rounds = a.hit.n;
    const avgPerRound = mean(a.roundPts);
    const volatility = stdDev(a.roundPts);
    const aggression = safeDiv(a.aggrSum, rounds);
    const despAggr = safeDiv(a.despAggr, a.despN);
    const tilt = a.tilt.result();
    const dealer = a.dealer.result();
    raw.push({
      playerId: pid,
      games: a.games,
      wins: a.wins,
      winRate: pct(a.wins, a.games),
      winCI: wilson(a.wins, a.games),
      podiumRate: pct(a.podium, a.games),
      avgRank: safeDiv(a.rankSum, a.games),
      placement: safeDiv(a.placementSum, a.games),
      avgFinal: mean(a.finals),
      medianFinal: median(a.finals),
      iqrFinal: iqr(a.finals),
      high: maxOf(a.finals),
      low: minOf(a.finals),
      avgPerRound,
      volatility,
      rae: safeDiv(avgPerRound, volatility),
      longestWinStreak: longestRun(a.winSeq),
      longestHitStreak: a.hitStreakMax,
      rounds,
      hit: a.hit.rate(),
      avgBid: safeDiv(a.bidSum, rounds),
      avgTricks: safeDiv(a.trickSum, rounds),
      aggression,
      trickShare: safeDiv(a.shareSum, rounds),
      buckets: { zero: a.buckets.zero.rate(), low: a.buckets.low.rate(), mid: a.buckets.mid.rate(), high: a.buckets.high.rate() },
      mse: safeDiv(a.signed, rounds),
      mae: safeDiv(a.abs, rounds),
      calibration: [...a.calib.entries()]
        .sort((x, y) => x[0] - y[0])
        .map(([bid, c]) => ({ bid, n: c.n, avgActual: safeDiv(c.s, c.n) })),
      hitAvgPts: safeDiv(a.hitPts, a.hitN),
      missAvgLoss: safeDiv(a.missPts, a.missN),
      ev: Object.fromEntries(EV_KEYS.map((k) => [k, { n: a.ev[k].n, ev: safeDiv(a.ev[k].s, a.ev[k].n) }])) as Record<
        EvKey,
        { n: number; ev: number }
      >,
      blind: a.blind.rate(),
      seat: { first: a.seat.first.pstat(), middle: a.seat.middle.pstat(), last: a.seat.last.pstat() },
      dealerCurse: dealer,
      table: {
        over: a.table.over.pstat(),
        under: a.table.under.pstat(),
        exact: a.table.exact.pstat(),
        over1: a.table.over1.pstat(),
        over2: a.table.over2.pstat(),
        over3: a.table.over3.pstat(),
      },
      clutch: a.clutch.pstat(),
      leadConversion: { n: a.leadN, wins: a.leadW, rate: pct(a.leadW, a.leadN) },
      desperation: { n: a.despN, aggression: despAggr, delta: a.despN ? despAggr - aggression : 0, ev: safeDiv(a.despPts, a.despN) },
      tilt,
      wpa: { total: a.wpa, perGame: safeDiv(a.wpa, a.games), clutch: a.wpaClutch, best: a.best, worst: a.worst },
      trump: Object.fromEntries(TRUMPS.map((t) => [t, a.trump[t].pstat()])) as Record<Trump, PtsStat>,
      elo: prep.eloWizard.ratings.get(pid) ?? prep.eloStart,
      adj: { winRate: 0, placement: 0, hitRate: 0 },
    });
  }

  const totGames = raw.reduce((s, p) => s + p.games, 0);
  const totRounds = raw.reduce((s, p) => s + p.rounds, 0);
  const gWin = safeDiv(raw.reduce((s, p) => s + p.wins, 0), totGames) * 100;
  const gPl = safeDiv(raw.reduce((s, p) => s + p.placement * p.games, 0), totGames, 50);
  const gHit = safeDiv(raw.reduce((s, p) => s + p.hit.hits, 0), totRounds) * 100;
  for (const p of raw) {
    p.adj = {
      winRate: shrink(p.winRate, p.games, gWin, bayesM),
      placement: shrink(p.placement, p.games, gPl, bayesM),
      hitRate: shrink(p.hit.rate, p.games, gHit, bayesM),
    };
  }
  raw.sort((a, b) => b.placement - a.placement || b.games - a.games);
  return {
    players: raw,
    games: entries.length,
    rounds: totalRounds,
    global: {
      winRate: gWin,
      placement: gPl,
      hitRate: gHit,
      medianVol: median(raw.map((p) => p.volatility)),
      medianPpr: median(raw.map((p) => p.avgPerRound)),
      clutchRate: pct(raw.reduce((x, p) => x + p.clutch.hits, 0), raw.reduce((x, p) => x + p.clutch.n, 0)),
    },
    phases: wizardPhases(prep, entries),
    special: wizardSpecial(entries),
  };
}

export type Quadrant = 'dominant' | 'highrisk' | 'passive' | 'chaos';
/** Quadrant im Risiko/Rendite-Plot (Split an Gruppen-Medianen). */
export function quadrantOf(ppr: number, vol: number, medPpr: number, medVol: number): Quadrant {
  const high = ppr >= medPpr;
  const volatile = vol > medVol;
  return high ? (volatile ? 'highrisk' : 'dominant') : volatile ? 'chaos' : 'passive';
}

export const QUADRANT_LABEL: Record<Quadrant, string> = {
  dominant: 'Dominant / Konstant',
  highrisk: 'High-Risk / High-Reward',
  passive: 'Passiv / Sicher',
  chaos: 'Chaos',
};
