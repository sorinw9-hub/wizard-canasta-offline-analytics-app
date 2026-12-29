import { THRESHOLD_ZONES, type ThresholdZone } from '../engine/canasta';
import { maxOf, mean, median, pct, safeDiv, shrink, stdDev, wilson, type Interval } from '../engine/stats';
import type { CanEntry, Prepared } from './prepare';

export interface Breakdown {
  pure: number;
  mixed: number;
  wild: number;
  redThrees: number;
  goOut: number;
  table: number;
  hand: number;
}
export const BREAKDOWN_KEYS: (keyof Breakdown)[] = ['pure', 'mixed', 'wild', 'table', 'redThrees', 'goOut', 'hand'];
export const BREAKDOWN_LABEL: Record<keyof Breakdown, string> = {
  pure: 'Reine Canastas',
  mixed: 'Gemischte Canastas',
  wild: 'Wild-Canastas',
  table: 'Tisch-Kartenpunkte',
  redThrees: 'Rote Dreien',
  goOut: 'Ausmach-Boni',
  hand: 'Hand-Abzüge',
};

const emptyBd = (): Breakdown => ({ pure: 0, mixed: 0, wild: 0, redThrees: 0, goOut: 0, table: 0, hand: 0 });

export interface ValueRef {
  value: number;
  gameId: string;
}

export interface CanastaPlayerStats {
  playerId: string;
  games: number;
  wins: number;
  winRate: number;
  winCI: Interval;
  single: { games: number; wins: number; rate: number };
  team: { games: number; wins: number; rate: number };
  avgRank: number;
  placement: number;
  avgFinal: number;
  hands: number;
  avgPerHand: number;
  medianPerHand: number;
  sdPerHand: number;
  rae: number;
  pace: { n: number; avg: number };
  negRate: number;
  // Anatomie (nur Detail-Hände)
  detailedHands: number;
  detailedGames: number;
  purePerGame: number;
  mixedPerGame: number;
  purePerHand: number;
  mixedPerHand: number;
  purity: number;
  pureCount: number;
  mixedCount: number;
  breakdown: Breakdown;
  breakdownPerHand: Breakdown;
  // Closing
  goOutRate: number;
  concealedRate: number;
  caughtHeavy: { n: number; avg: number };
  zones: Record<ThresholdZone, { n: number; avg: number }>;
  from3000: { n: number; avg: number };
  biggestHand: ValueRef | null;
  biggestComeback: ValueRef | null;
  heaviestDeduction: ValueRef | null;
  elo: number;
  adj: { winRate: number; placement: number };
}

export interface DuoStats {
  a: string;
  b: string;
  games: number;
  wins: number;
  winRate: number;
  hands: number;
  avgPerHand: number;
  lift: number;
}

/** Darunter bleibt ein Synergie-Lift (gemeinsame Partien) bzw. Teammate-Lift (gemeinsame Hände) ohne Farbe */
export const DUO_MIN_GAMES = 5;
export const LIFT_MIN_HANDS = 10;

export interface TeammateLift {
  playerId: string;
  lift: number;
  hands: number;
  partners: { partnerId: string; withAvg: number; withoutAvg: number; lift: number; hands: number }[];
}

export interface CanastaAnalytics {
  players: CanastaPlayerStats[];
  duos: DuoStats[];
  teammateLift: TeammateLift[];
  games: number;
  hands: number;
  detailedHands: number;
  global: { winRate: number; placement: number; avgPerHand: number };
}

interface Acc {
  games: number;
  wins: number;
  sG: number;
  sW: number;
  tG: number;
  tW: number;
  rankSum: number;
  plSum: number;
  finals: number[];
  handPts: number[];
  neg: number;
  pace: number[];
  detHands: number;
  detGames: number;
  pure: number;
  mixed: number;
  bd: Breakdown;
  outs: number;
  concealed: number;
  caughtN: number;
  caughtSum: number;
  zones: Record<ThresholdZone, { n: number; s: number }>;
  from3000: number[];
  bigHand: ValueRef | null;
  comeback: ValueRef | null;
  deduction: ValueRef | null;
}

const newAcc = (): Acc => ({
  games: 0,
  wins: 0,
  sG: 0,
  sW: 0,
  tG: 0,
  tW: 0,
  rankSum: 0,
  plSum: 0,
  finals: [],
  handPts: [],
  neg: 0,
  pace: [],
  detHands: 0,
  detGames: 0,
  pure: 0,
  mixed: 0,
  bd: emptyBd(),
  outs: 0,
  concealed: 0,
  caughtN: 0,
  caughtSum: 0,
  zones: { 15: { n: 0, s: 0 }, 50: { n: 0, s: 0 }, 90: { n: 0, s: 0 }, 120: { n: 0, s: 0 } },
  from3000: [],
  bigHand: null,
  comeback: null,
  deduction: null,
});

const better = (cur: ValueRef | null, value: number, gameId: string): ValueRef | null =>
  !cur || value > cur.value ? { value, gameId } : cur;

/** Maximales Defizit einer Partei gegenüber der Führung im Partieverlauf. */
export function maxDeficit(series: readonly (readonly number[])[], side: number): number {
  const len = series[0]?.length ?? 0;
  let worst = 0;
  for (let t = 0; t < len; t++) {
    const top = maxOf(series.map((s) => s[t] ?? 0));
    worst = Math.max(worst, top - (series[side]?.[t] ?? 0));
  }
  return worst;
}

export function canastaAnalytics(prep: Prepared, entries: readonly CanEntry[], bayesM: number): CanastaAnalytics {
  const accs = new Map<string, Acc>();
  const get = (p: string) => {
    let a = accs.get(p);
    if (!a) {
      a = newAcc();
      accs.set(p, a);
    }
    return a;
  };
  // Duo / Teammate Rohdaten: je Spieler und Partner-Set: Hände & Punkte
  const duoMap = new Map<string, { a: string; b: string; games: number; wins: number; hands: number; pts: number }>();
  // perPlayerTeam[p] = Liste {partners:Set, hands, pts}
  const teamRows: { p: string; partners: string[]; hands: number; pts: number }[] = [];
  let hands = 0;
  let detailedHands = 0;

  for (const e of entries) {
    const { g, d } = e;
    const cfg = g.config;
    const S = d.sides;
    const H = d.hands.length;
    hands += H;
    detailedHands += d.hands.filter((h) => h.isDetailed).length;
    cfg.sides.forEach((side, si) => {
      const won = d.winShares[si]!;
      const sideHands = d.hands.map((h) => h.scores[si]!);
      const sidePts = sideHands.reduce((x, y) => x + y, 0);
      const def = won > 0 ? maxDeficit(d.series, si) : 0;
      // 3000-Schwelle
      let from3000 = -1;
      if (won > 0) {
        const h0 = d.hands.findIndex((h) => h.after[si]! >= 3000);
        if (h0 >= 0) from3000 = H - 1 - h0;
      }
      for (const pid of side) {
        const a = get(pid);
        a.games++;
        a.wins += won;
        if (cfg.mode === 'single') {
          a.sG++;
          a.sW += won;
        } else {
          a.tG++;
          a.tW += won;
        }
        a.rankSum += d.ranks[si]!;
        a.plSum += d.placement[si]!;
        a.finals.push(d.totals[si]!);
        if (d.targetReached && cfg.target !== null && d.totals[si]! >= cfg.target) a.pace.push(H);
        if (from3000 >= 0) a.from3000.push(from3000);
        if (def > 0) a.comeback = better(a.comeback, def, g.id);
        let gameDetailed = false;
        d.hands.forEach((h) => {
          const pts = h.scores[si]!;
          a.handPts.push(pts);
          if (pts < 0) a.neg++;
          a.bigHand = better(a.bigHand, pts, g.id);
          const zone = h.thresholds[si]!;
          a.zones[zone].n++;
          a.zones[zone].s += pts;
          if (h.isDetailed && h.detail && h.breakdown) {
            gameDetailed = true;
            const det = h.detail[si]!;
            const bd = h.breakdown[si]!;
            a.detHands++;
            if (det.melded) {
              a.pure += det.pure;
              a.mixed += det.mixed;
            }
            a.bd.pure += bd.pure;
            a.bd.mixed += bd.mixed;
            a.bd.wild += bd.wild;
            a.bd.redThrees += bd.redThrees;
            a.bd.goOut += bd.goOut;
            a.bd.table += bd.table;
            a.bd.hand += bd.hand;
            if (det.out !== 'none') a.outs++;
            if (det.out === 'concealed') a.concealed++;
            if (h.outSide >= 0 && h.outSide !== si) {
              a.caughtN++;
              a.caughtSum += det.hand;
            }
            if (det.hand > 0) a.deduction = better(a.deduction, det.hand, g.id);
          }
        });
        if (gameDetailed) a.detGames++;
      }
      if (cfg.mode === 'teams') {
        for (const pid of side) teamRows.push({ p: pid, partners: side.filter((x) => x !== pid), hands: H, pts: sidePts });
        for (let i = 0; i < side.length; i++)
          for (let j = i + 1; j < side.length; j++) {
            const [x, y] = [side[i]!, side[j]!].sort();
            const key = `${x}|${y}`;
            const duo = duoMap.get(key) ?? { a: x!, b: y!, games: 0, wins: 0, hands: 0, pts: 0 };
            duo.games++;
            duo.wins += won;
            duo.hands += H;
            duo.pts += sidePts;
            duoMap.set(key, duo);
          }
      }
    });
    void S;
  }

  const players: CanastaPlayerStats[] = [];
  for (const [pid, a] of accs) {
    const avgPerHand = mean(a.handPts);
    const sd = stdDev(a.handPts);
    const nh = a.detHands;
    players.push({
      playerId: pid,
      games: a.games,
      wins: a.wins,
      winRate: pct(a.wins, a.games),
      winCI: wilson(a.wins, a.games),
      single: { games: a.sG, wins: a.sW, rate: pct(a.sW, a.sG) },
      team: { games: a.tG, wins: a.tW, rate: pct(a.tW, a.tG) },
      avgRank: safeDiv(a.rankSum, a.games),
      placement: safeDiv(a.plSum, a.games),
      avgFinal: mean(a.finals),
      hands: a.handPts.length,
      avgPerHand,
      medianPerHand: median(a.handPts),
      sdPerHand: sd,
      rae: safeDiv(avgPerHand, sd),
      pace: { n: a.pace.length, avg: mean(a.pace) },
      negRate: pct(a.neg, a.handPts.length),
      detailedHands: nh,
      detailedGames: a.detGames,
      purePerGame: safeDiv(a.pure, a.detGames),
      mixedPerGame: safeDiv(a.mixed, a.detGames),
      purePerHand: safeDiv(a.pure, nh),
      mixedPerHand: safeDiv(a.mixed, nh),
      purity: pct(a.pure, a.pure + a.mixed),
      pureCount: a.pure,
      mixedCount: a.mixed,
      breakdown: { ...a.bd },
      breakdownPerHand: Object.fromEntries(Object.entries(a.bd).map(([k, v]) => [k, safeDiv(v, nh)])) as unknown as Breakdown,
      goOutRate: pct(a.outs, nh),
      concealedRate: pct(a.concealed, nh),
      caughtHeavy: { n: a.caughtN, avg: safeDiv(a.caughtSum, a.caughtN) },
      zones: Object.fromEntries(THRESHOLD_ZONES.map((z) => [z, { n: a.zones[z].n, avg: safeDiv(a.zones[z].s, a.zones[z].n) }])) as Record<
        ThresholdZone,
        { n: number; avg: number }
      >,
      from3000: { n: a.from3000.length, avg: mean(a.from3000) },
      biggestHand: a.bigHand,
      biggestComeback: a.comeback,
      heaviestDeduction: a.deduction,
      elo: prep.eloCanasta.ratings.get(pid) ?? prep.eloStart,
      adj: { winRate: 0, placement: 0 },
    });
  }

  const totGames = players.reduce((s, p) => s + p.games, 0);
  const gWin = safeDiv(players.reduce((s, p) => s + p.wins, 0), totGames) * 100;
  const gPl = safeDiv(players.reduce((s, p) => s + p.placement * p.games, 0), totGames, 50);
  const gPpH = safeDiv(players.reduce((s, p) => s + p.avgPerHand * p.hands, 0), players.reduce((s, p) => s + p.hands, 0));
  for (const p of players) p.adj = { winRate: shrink(p.winRate, p.games, gWin, bayesM), placement: shrink(p.placement, p.games, gPl, bayesM) };
  players.sort((a, b) => b.placement - a.placement || b.games - a.games);

  const teamRate = new Map(players.map((p) => [p.playerId, p.team.rate]));
  const duos: DuoStats[] = [...duoMap.values()].map((d) => {
    const winRate = pct(d.wins, d.games);
    return {
      ...d,
      winRate,
      avgPerHand: safeDiv(d.pts, d.hands),
      lift: winRate - ((teamRate.get(d.a) ?? 0) + (teamRate.get(d.b) ?? 0)) / 2,
    };
  });
  duos.sort((x, y) => y.games - x.games || y.lift - x.lift);

  // Teammate-Lift
  const teammates = new Set<string>();
  for (const r of teamRows) teammates.add(r.p);
  const teammateLift: TeammateLift[] = [];
  for (const x of teammates) {
    const partnerIds = new Set<string>();
    for (const r of teamRows) if (r.p !== x && r.partners.includes(x)) partnerIds.add(r.p);
    const partners: TeammateLift['partners'] = [];
    for (const y of partnerIds) {
      let wH = 0;
      let wP = 0;
      let oH = 0;
      let oP = 0;
      for (const r of teamRows) {
        if (r.p !== y) continue;
        if (r.partners.includes(x)) {
          wH += r.hands;
          wP += r.pts;
        } else {
          oH += r.hands;
          oP += r.pts;
        }
      }
      if (wH > 0 && oH > 0) {
        const withAvg = wP / wH;
        const withoutAvg = oP / oH;
        partners.push({ partnerId: y, withAvg, withoutAvg, lift: withAvg - withoutAvg, hands: wH });
      }
    }
    const hw = partners.reduce((s, p) => s + p.hands, 0);
    teammateLift.push({ playerId: x, lift: safeDiv(partners.reduce((s, p) => s + p.lift * p.hands, 0), hw), hands: hw, partners });
  }
  teammateLift.sort((a, b) => b.lift - a.lift);

  return { players, duos, teammateLift, games: entries.length, hands, detailedHands, global: { winRate: gWin, placement: gPl, avgPerHand: gPpH } };
}
