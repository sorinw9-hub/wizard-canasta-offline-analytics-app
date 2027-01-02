import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS, SCHEMA_VERSION, type CanastaConfig, type CanastaGame, type CanastaSideDetail, type WizardGame } from '../domain/types';
import { computeAnalytics } from '../analytics';
import { canastaAnalytics } from '../analytics/canastaAnalytics';
import { FORM_START } from '../analytics/crossAnalytics';
import { allrounders, nightDate, olsSlope, rivalries } from '../analytics/crossExtras';
import { eloTimeline } from '../analytics/eloViews';
import { DEFAULT_FILTERS } from '../analytics/filters';
import { FORMULAS } from '../analytics/formulas';
import { leagueOf } from '../analytics/league';
import { ACHIEVEMENTS, groupAchievements, playerProfile, profileFilters } from '../analytics/playerProfile';
import { texToMathML } from '../ui/mathml';
import { prepare } from '../analytics/prepare';
import { playerRecords, recordRate, recordText } from '../analytics/records';
import { wizardAnalytics } from '../analytics/wizardAnalytics';
import { comebackValues } from '../analytics/report';
import { gamePhases, phaseRanges, phaseScores, rangesText } from '../analytics/wizardPhases';
import { cardSum, deriveCanasta, emptySideDetail, meldThreshold, sideBreakdown, validateCanastaHand } from '../engine/canasta';
import { generateDemo } from '../engine/demo';
import {
  computeRatings,
  ELO_SCALE,
  eloChance,
  eloGame,
  eloParams,
  expectedResult,
  expectedSoft,
  gameWeight,
  glickoInfo,
  learnFactor,
  multiplayerEloDeltas,
  OPP_SHARE,
  pairWeight,
  PLACE_SHARE,
  pAhead,
  pStronger,
  rdAfterGame,
  rdAfterPause,
  resultValue,
  softPair,
  teamEloDeltas,
  winChances,
} from '../engine/elo';
import { buildBackup, exportCsv, MATCH_HEADER, parseBackup, ROUND_HEADER } from '../engine/io';
import { solveSheetRound } from '../engine/sheet';
import { averageRanks, competitionPlaces, iqr, median, normCdf, normInv, placementScore, rateDiffBand, shrink, standardizedDiff, stdDev, wilson, winShares } from '../engine/stats';
import {
  assignRestToLast,
  bidOrder,
  bidPosition,
  deriveWizard,
  deriveWizardRounds,
  draftClosed,
  emptyDraft,
  forbiddenBid,
  forbiddenForSeat,
  maxRounds,
  validateWizardRound,
  wizardScore,
} from '../engine/wizard';
import { buildWizardWpModel, emptyWizardWpModel, roundDistWithBid, wizardLiveWinProb, wizardWinProbSeries } from '../engine/wpWizard';
import { canastaWinProb, emptyCanastaWpModel } from '../engine/wpCanasta';
import { convolve, distMax, distMean, distMass, winSharesFromDists } from '../engine/wpCore';
import { canCommit, canResume, commitRound, reopenLastRound, setBid, setCloud } from '../store/transitions';
import { eq, near, ok, type TestCase } from './assert';

const cfgC = (over: Partial<CanastaConfig> = {}): CanastaConfig => ({
  mode: 'single',
  sides: [['a'], ['b']],
  target: 5000,
  bonuses: { ...DEFAULT_CANASTA_BONUSES },
  wildCanastas: false,
  firstDealer: 0,
  ...over,
});
const det = (over: Partial<CanastaSideDetail>): CanastaSideDetail => ({ ...emptySideDetail(), ...over });

export function wizGame(seats: string[], rounds: { bids: number[]; tricks: number[] }[], over: Partial<WizardGame['config']> = {}, id = 'w1', t = 1): WizardGame {
  return {
    id,
    type: 'wizard',
    schema: SCHEMA_VERSION,
    createdAt: t,
    updatedAt: t,
    finishedAt: t,
    status: 'finished',
    sessionId: null,
    seats,
    config: { rounds: rounds.length, noEvenBids: false, blindFirstRound: false, trackTrump: false, firstDealer: 0, ...over },
    rounds: rounds.map((r) => ({ ...r, trump: null })),
    draft: null,
  };
}

export const UNIT_TESTS: TestCase[] = [
  /* ------------------------------------------------------------- Wizard */
  { group: 'Wizard', name: '0er-Ansage getroffen → +20', fn: () => eq(wizardScore(0, 0), 20) },
  { group: 'Wizard', name: '0er-Ansage verfehlt (2 Stiche) → −20', fn: () => eq(wizardScore(0, 2), -20) },
  { group: 'Wizard', name: 'Standard-Treffer 3/3 → +50', fn: () => eq(wizardScore(3, 3), 50) },
  { group: 'Wizard', name: 'Overbid 4 → 2 Stiche → −20', fn: () => eq(wizardScore(4, 2), -20) },
  { group: 'Wizard', name: 'Underbid 1 → 4 Stiche → −30', fn: () => eq(wizardScore(1, 4), -30) },
  { group: 'Wizard', name: 'Rundenzahl 60/n', fn: () => eq([3, 4, 5, 6].map(maxRounds), [20, 15, 12, 10]) },
  {
    group: 'Wizard',
    name: 'Gesperrte Geber-Ansage f = k − Σ',
    fn: () => {
      eq(forbiddenBid(5, 3, true), 2);
      eq(forbiddenBid(5, 0, true), 5);
      eq(forbiddenBid(5, 6, true), null, 'Σ > k → nichts gesperrt');
      eq(forbiddenBid(5, 3, false), null, 'Regel aus');
    },
  },
  {
    group: 'Wizard',
    name: 'Sperre greift erst, wenn alle anderen angesagt haben',
    fn: () => {
      const d = emptyDraft(4);
      // Geber = Sitz 3, Reihenfolge 0,1,2,3
      d.bids = [1, null, 0, null];
      eq(forbiddenForSeat(d, 3, 4, 3, 3, true), null);
      d.bids = [1, 1, 0, null];
      eq(forbiddenForSeat(d, 3, 4, 3, 3, true), 1);
      eq(forbiddenForSeat(d, 2, 4, 3, 3, true), null, 'Nicht-Geber nie gesperrt');
    },
  },
  {
    group: 'Wizard',
    name: 'Validierung: Wolke & Bombe (Ansage nachträglich änderbar, Σ Stiche ≤ k)',
    fn: () => {
      ok(validateWizardRound({ bids: [1, 1, 1], tricks: [1, 1, 1] }, 3, 3).ok, 'nachträglich geänderte Ansage (Wolke) erlaubt');
      ok(validateWizardRound({ bids: [1, 1, 0], tricks: [1, 1, 1] }, 3, 3).ok);
      ok(validateWizardRound({ bids: [1, 1, 0], tricks: [1, 1, 0] }, 3, 3).ok, 'Σ Stiche 2 < 3 (Bombe) erlaubt');
      ok(!validateWizardRound({ bids: [1, 1, 0], tricks: [2, 1, 1] }, 3, 3).ok, 'Σ Stiche 4 > 3');
      const d = emptyDraft(3);
      ok(!draftClosed(d), 'Ansagephase: Sperre aktiv');
      d.phase = 'tricks';
      ok(draftClosed(d), 'Stichphase: Sperre aus');
    },
  },
  {
    group: 'Wizard',
    name: 'Wolke ±1 relativ zur ursprünglichen Ansage, Runde 1 ohne Sperre',
    fn: () => {
      const done = [
        { bids: [1, 0, 0], tricks: [1, 0, 0] },
        { bids: [1, 1, 1], tricks: [1, 0, 1] },
      ];
      const g: WizardGame = {
        ...wizGame(['a', 'b', 'c'], done, { rounds: 5, noEvenBids: true }),
        status: 'active',
        finishedAt: null,
        draft: { phase: 'tricks', bids: [1, 0, 2], tricks: [2, 0, 1], trump: null },
      };
      let t = setCloud(g, 0, 1);
      eq(t.draft!.bids, [2, 0, 2]);
      eq(t.draft!.cloud, [1, 0, 0]);
      t = setCloud(t, 0, -1);
      eq(t.draft!.bids, [0, 0, 2], '−1 relativ zur Ansage 1');
      t = setCloud(t, 0, 0);
      eq(t.draft!.bids, [1, 0, 2], 'ohne Wolke = ursprüngliche Ansage');
      ok(setCloud(g, 1, -1) === g, '0 − 1 geht nicht');
      t = setBid(setCloud(g, 0, 1), 0, 3);
      eq(t.draft!.cloud, [0, 0, 0], 'direkte Ansage setzt Wolke zurück');
      ok(canCommit({ ...g, draft: { ...g.draft!, tricks: [2, 0, 0] } }).ok, 'Bombe: Σ Stiche 2 < k = 3');
      const rs = deriveWizardRounds(g.config, 3, g.rounds);
      eq(rs[0]!.dealerConstrained, false, 'Runde 1 frei');
      eq(rs[1]!.dealerConstrained, true, 'ab Runde 2 gesperrt');
      // Ansagephase: Runde 1 (Geber 0, k = 1) darf aufgehen, Runde 2 (Geber 1, k = 2) nicht
      const r1: WizardGame = { ...wizGame(['a', 'b', 'c'], [], { rounds: 5, noEvenBids: true }), status: 'active', finishedAt: null };
      eq(setBid(setBid(setBid(r1, 1, 0), 2, 0), 0, 1).draft!.bids, [1, 0, 0], 'Runde 1: Geber darf 1 = k − 0 ansagen');
      const r2: WizardGame = { ...wizGame(['a', 'b', 'c'], done.slice(0, 1), { rounds: 5, noEvenBids: true }), status: 'active', finishedAt: null };
      const open = setBid(setBid(r2, 2, 1), 0, 1);
      ok(setBid(open, 1, 0) === open, 'Runde 2: Geber-Ansage 0 = 2 − 2 gesperrt');
      eq(setBid(open, 1, 1).draft!.bids, [1, 1, 1]);
    },
  },
  {
    group: 'Wizard',
    name: 'Ansage-Reihenfolge links vom Geber, Geber = letzte Position',
    fn: () => {
      eq(bidOrder(4, 1), [2, 3, 0, 1]);
      eq(bidPosition(1, 1, 4), 3);
      eq(bidPosition(2, 1, 4), 0);
    },
  },
  {
    group: 'Wizard',
    name: '"Rest dem letzten Spieler zuweisen"',
    fn: () => {
      const d = emptyDraft(3);
      d.tricks = [2, 1, null];
      eq(assignRestToLast(d, 3, 2, 5), [2, 1, 2]);
      d.tricks = [4, 3, null];
      eq(assignRestToLast(d, 3, 2, 5), null, 'negativer Rest → null');
    },
  },
  {
    group: 'Wizard',
    name: 'Abgeleiteter Spielstand: Summenerhaltung & Serien',
    fn: () => {
      const g = wizGame(['a', 'b', 'c'], [
        { bids: [1, 0, 0], tricks: [1, 0, 0] },
        { bids: [1, 1, 1], tricks: [2, 0, 0] },
      ]);
      const d = deriveWizard(g);
      eq(d.totals, [30 + -10, 20 + -10, 20 + -10]);
      eq(d.series[0], [0, 30, 20]);
      eq(d.hitStreak, [0, 0, 0]);
      eq(d.rounds[1]!.tableDelta, 1);
    },
  },
  {
    group: 'Ränge',
    name: 'Tie-Breaking: Durchschnittsrang',
    fn: () => {
      eq(averageRanks([10, 30, 30, 5]), [3, 1.5, 1.5, 4]);
      eq(averageRanks([7, 7, 7]), [2, 2, 2]);
    },
  },
  {
    group: 'Ränge',
    name: 'Anzeige-Platz (Wettkampf-Zählung) bei Gleichstand',
    fn: () => {
      eq(competitionPlaces([10, 30, 30, 5]), [3, 1, 1, 4]);
      eq(competitionPlaces([0, 0, 0, 0]), [1, 1, 1, 1]);
      eq(competitionPlaces([-20, 40, 10]), [3, 1, 2]);
    },
  },
  {
    group: 'Ränge',
    name: 'Normalisierter Platzierungs-Score inkl. Ties',
    fn: () => {
      near(placementScore(1.5, 4), (4 - 1.5) / 3 * 100);
      eq(placementScore(1, 4), 100);
      eq(placementScore(4, 4), 0);
      eq(placementScore(2, 3), 50);
      eq(placementScore(2, 3) + placementScore(2, 3) + placementScore(2, 3), 150, 'Alle gleich → je 50');
    },
  },
  { group: 'Ränge', name: 'Geteilte Siege 1/m', fn: () => eq(winShares([5, 9, 9]), [0, 0.5, 0.5]) },

  /* ------------------------------------------------------------ Canasta */
  {
    group: 'Canasta',
    name: 'Reine/Gemischte Boni + Tisch − Hand',
    fn: () => {
      const b = sideBreakdown(det({ pure: 2, mixed: 1, table: 250, hand: 35 }), cfgC());
      eq(b.pure, 1000);
      eq(b.mixed, 300);
      eq(b.total, 1000 + 300 + 250 - 35);
    },
  },
  {
    group: 'Canasta',
    name: '4 Rote Dreien: +800 mit Auslage, −800 ohne',
    fn: () => {
      eq(sideBreakdown(det({ redThrees: 4 }), cfgC()).redThrees, 800);
      eq(sideBreakdown(det({ redThrees: 4, melded: false }), cfgC()).redThrees, -800);
      eq(sideBreakdown(det({ redThrees: 3 }), cfgC()).redThrees, 300);
      eq(sideBreakdown(det({ redThrees: 2, melded: false, hand: 60, table: 300, pure: 1 }), cfgC()).total, -200 - 60, 'ohne Auslage zählen Tisch/Canastas 0');
    },
  },
  {
    group: 'Canasta',
    name: 'Ausmachen +100 / verdeckt +200',
    fn: () => {
      eq(sideBreakdown(det({ out: 'regular', mixed: 1 }), cfgC()).total, 400);
      eq(sideBreakdown(det({ out: 'concealed', pure: 1 }), cfgC()).total, 700);
    },
  },
  { group: 'Canasta', name: 'Handabzug wird subtrahiert', fn: () => eq(sideBreakdown(det({ table: 100, hand: 140 }), cfgC()).total, -40) },
  {
    group: 'Canasta',
    name: 'Erstmeldungs-Hürden 15/50/90/120',
    fn: () => eq([-5, 0, 1495, 1500, 2995, 3000, 9000].map(meldThreshold), [15, 50, 50, 90, 90, 120, 120]),
  },
  {
    group: 'Canasta',
    name: 'Validierung: max. 1 Ausmacher, Σ Rote 3 ≤ 4',
    fn: () => {
      ok(!validateCanastaHand({ isDetailed: true, quick: null, detail: [det({ out: 'regular' }), det({ out: 'regular' })] }, cfgC()).ok);
      ok(!validateCanastaHand({ isDetailed: true, quick: null, detail: [det({ redThrees: 3 }), det({ redThrees: 2 })] }, cfgC()).ok);
      ok(validateCanastaHand({ isDetailed: true, quick: null, detail: [det({ out: 'regular', mixed: 1 }), det({ redThrees: 2 })] }, cfgC()).ok);
    },
  },
  { group: 'Canasta', name: 'Schnell-Kartenrechner', fn: () => eq(cardSum({ joker: 1, two: 2, ace: 1, high: 3, low: 2, b3: 1 }), 50 + 40 + 20 + 30 + 10 + 5) },
  {
    group: 'Canasta',
    name: 'Strikte Isolation von Quick-Mode-Händen (isDetailed: false)',
    fn: () => {
      const g: CanastaGame = {
        id: 'c1',
        type: 'canasta',
        schema: 1,
        createdAt: 1,
        updatedAt: 1,
        finishedAt: 1,
        status: 'finished',
        sessionId: null,
        seats: ['a', 'b'],
        config: cfgC(),
        hands: [
          { isDetailed: true, quick: null, detail: [det({ out: 'regular', pure: 1, table: 200 }), det({ mixed: 1, table: 100, hand: 50 })] },
          { isDetailed: false, detail: null, quick: [5000, 100] },
        ],
      };
      const d = deriveCanasta(g);
      eq(d.totals, [800 + 5000, 350 + 100]);
      const prep = prepare({ players: [], sessions: [], games: [g], settings: DEFAULT_SETTINGS });
      const ca = canastaAnalytics(prep, prep.canasta, 5);
      const a = ca.players.find((p) => p.playerId === 'a')!;
      eq(a.hands, 2, 'Pace/Hand-Statistik nutzt alle Hände');
      eq(a.detailedHands, 1, 'Detail-Analytics nur 1 Hand');
      eq(a.purity, 100);
      eq(a.breakdown.pure + a.breakdown.goOut + a.breakdown.table, 800, 'Anatomie ignoriert Quick-Punkte');
      eq(a.goOutRate, 100);
    },
  },

  /* ---------------------------------------------------------- Statistik */
  {
    group: 'Statistik',
    name: 'Wilson-Intervall',
    fn: () => {
      eq(wilson(0, 0), { lo: 0, hi: 100 });
      const w = wilson(5, 10);
      near(w.lo, 23.658959, 1e-5);
      near(w.hi, 76.341041, 1e-5);
      ok(wilson(10, 10).hi === 100 && wilson(0, 10).lo === 0);
    },
  },
  { group: 'Statistik', name: 'Empirical-Bayes-Shrinkage', fn: () => near(shrink(100, 1, 50, 5), (100 + 250) / 6) },
  {
    group: 'Statistik',
    name: 'Median / IQR / StdAbw',
    fn: () => {
      eq(median([1, 2, 3, 4]), 2.5);
      eq(iqr([1, 2, 3, 4, 5]), 2);
      near(stdDev([2, 4, 4, 4, 5, 5, 7, 9]), 2.138089935, 1e-8);
      eq(stdDev([5]), 0);
      eq(median([]), 0);
    },
  },
  { group: 'Statistik', name: 'Normalverteilung Φ', fn: () => (near(normCdf(0), 0.5, 1e-7), near(normCdf(1.96), 0.9750021, 1e-6), near(normCdf(-1), 0.1586553, 1e-6)) },
  { group: 'Statistik', name: 'Umkehrfunktion Φ⁻¹', fn: () => (near(normInv(0.975), 1.959963984540054, 1e-8), near(normInv(0.5), 0, 1e-12), near(normCdf(normInv(0.01)), 0.01, 1e-6)) },

  /* ---------------------------------------------------------------- Elo */
  { group: 'Elo', name: '2 Spieler, gleiches Rating: Sieger +16', fn: () => eq(multiplayerEloDeltas([1500, 1500], [10, 5], 32), [16, -16]) },
  { group: 'Elo', name: 'Gleichstand bei gleichem Rating → 0', fn: () => eq(multiplayerEloDeltas([1500, 1500, 1500], [5, 5, 5], 32), [0, 0, 0]) },
  {
    group: 'Elo',
    name: 'Nullsumme 6 Spieler mit Ties',
    fn: () => {
      const d = multiplayerEloDeltas([1400, 1550, 1610, 1500, 1500, 1720], [10, 30, 30, -5, 0, 12], 32);
      near(d.reduce((a, b) => a + b, 0), 0, 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Team-Elo Nullsumme (auch ungleiche Teamgrößen)',
    fn: () => {
      const d = teamEloDeltas([[1500, 1600], [1450, 1550]], [5000, 3000], 32);
      near(d.flat().reduce((a, b) => a + b, 0), 0, 1e-9);
      const u = teamEloDeltas([[1500, 1600, 1400], [1450]], [10, 20], 32);
      near(u.flat().reduce((a, b) => a + b, 0), 0, 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Elo-Historie chronologisch; erster Sieg gegen gleich Starke: K/√2 · ½',
    fn: () => {
      const inputs = [
        { gameId: 'g2', t: 2, sides: [['a'], ['b']], sideScores: [1, 0] },
        { gameId: 'g1', t: 1, sides: [['a'], ['b']], sideScores: [1, 0] },
      ];
      const r = computeRatings(inputs, eloParams(64, 1500, false));
      const h = r.history.get('a')!;
      eq(h.map((e) => e.gameId), ['g1', 'g2']);
      near(h[0]!.delta, (64 / Math.SQRT2) * 0.5, 1e-9);
      ok(h[1]!.delta > 0 && h[1]!.delta < h[0]!.delta, 'gegen den nun Schwächeren etwas weniger');
      near(r.ratings.get('a')! + r.ratings.get('b')!, 3000, 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Ergebnis-Wert: 70 % Platz + 30 % Abstand, Gleichstand ½, knappster Sieg 0,85',
    fn: () => {
      eq(PLACE_SHARE, 0.7);
      eq(resultValue(80, 80, 50), 0.5);
      near(resultValue(120, 80, 50) + resultValue(80, 120, 50), 1, 1e-7);
      near(resultValue(80.0001, 80, 50), 0.85, 1e-5);
      near(resultValue(5000, 80, 50), 1, 1e-9);
      eq(resultValue(3, 1), 1);
      eq(resultValue(1, 3), 0);
      ok(resultValue(85, 80, 50) < resultValue(180, 80, 50), 'klarer Sieg > knapper Sieg');
      ok(resultValue(180, 80, 50) - resultValue(85, 80, 50) < 0.15, 'der Abstand macht höchstens 0,15 aus');
      near(softPair(110, 100, 50), normCdf(0.2), 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Gegnerstärke abgeschwächt: Erwartung immer zwischen 17,5 % und 82,5 %',
    fn: () => {
      near(eloChance(1500 + ELO_SCALE, 1500), 10 / 11, 1e-12);
      near(expectedResult(1700, 1500), 0.5 + OPP_SHARE * (eloChance(1700, 1500) - 0.5), 1e-12);
      near(expectedResult(1700, 1500) + expectedResult(1500, 1700), 1, 1e-12);
      near(expectedResult(9000, 0), 0.825, 1e-3);
      ok(expectedResult(99_999, 0) <= 0.825 && expectedResult(0, 99_999) >= 0.175);
      ok(expectedResult(1700, 1500) < 0.57, '200 Elo Vorsprung: nur 56 % Erwartung');
      near(expectedSoft(1600, 1500), 1 / (1 + Math.pow(10, -100 / (1200 * Math.SQRT2))), 1e-12);
    },
  },
  {
    group: 'Elo',
    name: 'Wer allein gewinnt, gewinnt Elo; wer allein Letzter wird, verliert – auch hauchdünn als Favorit',
    fn: () => {
      const p = eloParams(64, 1500);
      for (const gap of [0, 100, 400, 3000]) {
        // Favorit gewinnt mit einem Punkt Vorsprung, der klare Außenseiter wird knapp Letzter
        const d = eloGame([[{ r: 1500 + gap, rd: 150 }], [{ r: 1500, rd: 150 }], [{ r: 1500 - gap, rd: 150 }]], [202, 201, 200], p, 250);
        ok(d[0]![0]!.delta > 0, `Erster +${gap}: ${d[0]![0]!.delta.toFixed(2)}`);
        ok(d[2]![0]!.delta < 0, `Letzter −${gap}: ${d[2]![0]!.delta.toFixed(2)}`);
        const team = eloGame([[{ r: 1500 + gap, rd: 150 }, { r: 1500, rd: 300 }], [{ r: 1500 - gap, rd: 150 }, { r: 1500, rd: 200 }]], [5005, 5000], p, 2200);
        ok(team[0]!.every((x) => x.delta > 0) && team[1]!.every((x) => x.delta < 0), 'Team');
      }
      // Gleiches Ergebnis, 200 Elo mehr: der Sieg bringt noch über 80 %
      const at = (r: number) => eloGame([[{ r, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }]], [300, 200], p, 250)[0]![0]!.delta;
      ok(at(1700) > 0.8 * at(1500) && at(1700) < at(1500));
      ok(at(1300) < 1.2 * at(1500) && at(1300) > at(1500));
    },
  },
  {
    group: 'Elo',
    name: 'Nullsumme mit Vorsprung (6 Spieler, ungleiche Teams)',
    fn: () => {
      const p = eloParams(64, 1500, false);
      const six = eloGame([1400, 1550, 1610, 1500, 1500, 1720].map((r) => [{ r, rd: 200 }]), [10, 30, 30, -5, 0, 12], p, 25);
      near(six.flat().reduce((a, x) => a + x.delta, 0), 0, 1e-9);
      const u = eloGame([[1500, 1600, 1400].map((r) => ({ r, rd: 200 })), [{ r: 1450, rd: 160 }]], [3200, 2400], p, 900);
      near(u.flat().reduce((a, x) => a + x.delta, 0), 0, 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Unsicherheit σ: Glickman-Beispiel 200 → 151,4 (Skala ×1,75)',
    fn: () => {
      const at = (r: number, rd: number) => ({ r: 1500 + (r - 1500) * 1.75, rd: rd * 1.75 });
      near(rdAfterGame(200 * 1.75, glickoInfo(1500, [at(1400, 30), at(1550, 100), at(1700, 300)])) / 1.75, 151.4, 0.1);
    },
  },
  {
    group: 'Elo',
    name: 'σ sinkt je Partie, wächst in Pausen, bleibt in [σ_min, σ₀]',
    fn: () => {
      const p = eloParams(64, 1500);
      near(p.rdMin, Math.sqrt(64 / (Math.LN10 / 700)), 1e-9);
      eq(p.rd0, 350);
      const inputs = Array.from({ length: 60 }, (_, i) => ({ gameId: `g${i}`, t: i * 86_400_000, sides: [['a'], ['b'], ['c']], sideScores: [i % 3, (i + 1) % 3, (i + 2) % 3], pairLuck: 2 }));
      const r = computeRatings(inputs, p);
      const h = r.history.get('a')!;
      ok(h.every((e, i) => i === 0 || e.rdAfter <= e.rdBefore + 1e-9), 'σ fällt monoton bei täglichem Spiel');
      ok(h.every((e) => e.rdAfter >= p.rdMin - 1e-9 && e.rdBefore <= p.rd0 + 1e-9));
      near(h[0]!.rdBefore, p.rd0, 1e-9);
      ok(h.at(-1)!.rdAfter < p.provisional, 'nach 60 Partien nicht mehr vorläufig');
      near(rdAfterPause(p.rdMin, 730, p), p.rd0, 1e-6);
      ok(rdAfterPause(175, 30, p) > 175 && rdAfterPause(175, 30, p) < 192);
    },
  },
  {
    group: 'Elo',
    name: 'Prognose: P(t vor u) symmetrisch, σ dämpft, Siegchancen Σ = 1',
    fn: () => {
      eq(pAhead(1500, 175, 1500, 140), 0.5);
      near(pAhead(1700, 150, 1500, 220) + pAhead(1500, 220, 1700, 150), 1, 1e-12);
      ok(pAhead(1700, 140, 1500, 140) > pAhead(1700, 350, 1500, 350), 'unsichere Ratings → vorsichtigere Prognose');
      ok(pAhead(1700, 140, 1500, 140) < eloChance(1700, 1500), 'σ dämpft');
      near(pAhead(1700, 175, 1500, 175), 0.5921, 1e-3);
      const w = winChances([
        { r: 1700, rd: 150 },
        { r: 1500, rd: 150 },
        { r: 1400, rd: 260 },
      ]);
      near(w.reduce((a, b) => a + b, 0), 1, 1e-12);
      ok(w[0]! > w[1]! && w[1]! > w[2]!);
      const two = winChances([
        { r: 1580, rd: 100 },
        { r: 1500, rd: 100 },
      ]);
      near(two[0]!, pAhead(1580, 100, 1500, 100), 1e-12);
      near(pStronger(1600, 0, 1500, 0), 1, 0);
      near(pStronger(1600, 60, 1500, 80), normCdf(1), 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Combo-Elo: eine Historie über beide Spiele',
    fn: () => {
      const wiz = [{ gameId: 'w1', t: 1, sides: [['a'], ['b'], ['c']], sideScores: [100, 60, 20], pairLuck: 60 }];
      const can = [{ gameId: 'c1', t: 2, sides: [['a', 'c'], ['b', 'd']], sideScores: [5200, 4100], pairLuck: 1500 }];
      const r = computeRatings([...wiz, ...can], eloParams(64, 1500));
      eq(r.history.get('a')!.map((h) => h.gameId), ['w1', 'c1']);
      eq(r.games.get('d'), 1);
      // Grundänderung je Partie Nullsumme (die Einspielphase skaliert je Partei)
      for (const pg of r.perGame.values()) near([...pg.values()].reduce((a, e) => a + e.delta - e.parts.boost, 0), 0, 1e-9);
      const off = computeRatings([...wiz, ...can], eloParams(64, 1500, false));
      near([...off.gameSums.values()].reduce((a, b) => a + Math.abs(b), 0), 0, 1e-9);
    },
  },

  {
    group: 'Elo',
    name: 'Gewicht je Gegner 1/√(2(T−1)), zu dritt ½',
    fn: () => {
      near(pairWeight(3), 0.5, 1e-12);
      near(pairWeight(2), 1 / Math.SQRT2, 1e-12);
      near(gameWeight(5), Math.sqrt(2), 1e-12);
      ok(gameWeight(6) > gameWeight(4) && gameWeight(4) > gameWeight(3) && gameWeight(3) > gameWeight(2), 'mehr Gegner zählen insgesamt mehr');
      ok(pairWeight(6) < pairWeight(3), '… aber jeder einzelne weniger');
      const p = eloParams(64, 1500, false);
      const st = [[{ r: 1500, rd: 210 }], [{ r: 1500, rd: 210 }], [{ r: 1500, rd: 210 }]];
      const d = eloGame(st, [300, 200, 100], p, 150);
      near(d[0]![0]!.delta, 64 * 0.5 * (resultValue(300, 200, 150) - 0.5 + resultValue(300, 100, 150) - 0.5), 1e-9);
      near(d.flat().reduce((a, x) => a + x.delta, 0), 0, 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Elo-Beleg: Platz + Abstand + Gegner + Partner + Anteil + Einspielphase = Änderung',
    fn: () => {
      const p = eloParams(64, 1500);
      const wiz = eloGame([[{ r: 1720, rd: 160 }], [{ r: 1480, rd: 240 }], [{ r: 1510, rd: 140 }], [{ r: 1290, rd: 350 }]], [410, 395, 120, -40], p, 380);
      const can = eloGame(
        [
          [
            { r: 1650, rd: 140 },
            { r: 1420, rd: 332 },
          ],
          [
            { r: 1500, rd: 175 },
            { r: 1520, rd: 175 },
          ],
        ],
        [5120, 3940],
        p,
        2600,
      );
      for (const st of [...wiz.flat(), ...can.flat()]) {
        const b = st.parts;
        near(b.win + b.margin + b.opp + b.partner + b.shareAdj + b.boost, st.delta, 1e-9);
        near(st.delta, b.lambda * (st.delta - b.boost), 1e-9);
      }
      near(wiz.flat().reduce((a, x) => a + x.delta - x.parts.boost, 0), 0, 1e-9);
      near(can.flat().reduce((a, x) => a + x.delta - x.parts.boost, 0), 0, 1e-9);
      // Platz 1: Platz und Abstand positiv, der Abstand höchstens 3/7 des Platzes; letzter Platz spiegelbildlich
      const top = wiz[0]![0]!.parts;
      const bottom = wiz[3]![0]!.parts;
      ok(top.win > 0 && top.margin > 0 && top.margin < (top.win * 3) / 7, 'Platz vor Abstand');
      ok(bottom.win < 0 && bottom.margin < 0 && bottom.margin > (bottom.win * 3) / 7, 'letzter Platz');
      ok(top.opp < 0 && bottom.opp > 0, 'Favorit: Gegnerstärke negativ, Außenseiter: positiv');
      // Canasta: unsicherer Partner (σ 332) bekommt den größeren Anteil, starker Spieler hat Partner-Effekt > 0 (schwächerer Partner)
      const [strong, newbie] = can[0]!;
      ok(newbie!.parts.share > 0.8 && strong!.parts.share < 0.2, `Anteile ${strong!.parts.share.toFixed(2)} / ${newbie!.parts.share.toFixed(2)}`);
      ok(strong!.parts.partner > 0 && newbie!.parts.partner < 0, 'Partner-Effekt: schwächerer Partner → Erwartung sinkt');
      near(strong!.delta + newbie!.delta, strong!.parts.lambda * 2 * (64 / Math.SQRT2) * (resultValue(5120, 3940, 2600) - expectedResult(1535, 1510)), 1e-9);
      ok(strong!.parts.lambda > 1 && strong!.parts.lambda === newbie!.parts.lambda, 'Team in der Einspielphase: ein Lernfaktor für beide');
    },
  },
  {
    group: 'Elo',
    name: 'Team-Anteil σ²: gleiche σ → halbe-halbe, Nullsumme bei ungleichen Teams',
    fn: () => {
      const p = eloParams(64, 1500);
      const eqT = eloGame(
        [
          [
            { r: 1500, rd: 100 },
            { r: 1600, rd: 100 },
          ],
          [
            { r: 1550, rd: 100 },
            { r: 1550, rd: 100 },
          ],
        ],
        [5000, 4000],
        p,
        2000,
      );
      near(eqT[0]![0]!.delta, eqT[0]![1]!.delta, 1e-12);
      near(eqT[0]![0]!.parts.shareAdj, 0, 1e-12);
      const uneven = eloGame([[{ r: 1500, rd: 150 }, { r: 1600, rd: 90 }, { r: 1400, rd: 200 }], [{ r: 1450, rd: 60 }]], [3200, 2400], p, 900);
      near(uneven.flat().reduce((a, x) => a + x.delta - x.parts.boost, 0), 0, 1e-9);
    },
  },
  {
    group: 'Elo',
    name: 'Einspielphase: neu ×3, eingespielt ×1, Mitspieler unverändert',
    fn: () => {
      const p = eloParams(64, 1500);
      const off = eloParams(64, 1500, false);
      near(learnFactor(p.rd0, p), 3, 1e-12);
      eq(learnFactor(p.rdMin, p), 1);
      eq(learnFactor(p.rd0, off), 1);
      ok(learnFactor(210, p) > learnFactor(175, p) && learnFactor(175, p) > 1, 'λ wächst mit der Unsicherheit');
      const st = [[{ r: 1500, rd: p.rd0 }], [{ r: 1500, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }]];
      const on3 = eloGame(st, [300, 200, 100], p, 200);
      const off3 = eloGame(st, [300, 200, 100], off, 200);
      near(on3[0]![0]!.delta, 3 * off3[0]![0]!.delta, 1e-9);
      near(on3[1]![0]!.delta, off3[1]![0]!.delta, 1e-12);
      near(on3[0]![0]!.parts.boost, 2 * off3[0]![0]!.delta, 1e-9);
      // nach einem Jahr Pause wieder Faktor 2
      near(learnFactor(rdAfterPause(p.rdMin, 365, p), p), 2, 0.01);
    },
  },

  /* ---------------------------------------------------- Spielphasen, Zettel */
  {
    group: 'Spielphasen',
    name: 'Drittel der geplanten Runden: 20 → 1–7 · 8–13 · 14–20',
    fn: () => {
      const t = (R: number) => rangesText(phaseRanges(R));
      eq([t(20), t(15), t(12), t(10), t(2)], ['1–7 · 8–13 · 14–20', '1–5 · 6–10 · 11–15', '1–4 · 5–8 · 9–12', '1–3 · 4–7 · 8–10', '']);
    },
  },
  {
    group: 'Spielphasen',
    name: 'Phasenpunkte ergeben den Endstand, Vorsprung am Tisch 0, Score im Schnitt 50',
    fn: () => {
      const g = wizGame(['a', 'b', 'c'], [{ bids: [1, 0, 0], tricks: [1, 0, 0] }, { bids: [1, 2, 0], tricks: [0, 2, 0] }, { bids: [2, 1, 3], tricks: [0, 0, 3] }], { rounds: 3 });
      const prep = prepare({ players: ['a', 'b', 'c'].map((id) => ({ id, name: id, initials: id, color: '#fff', createdAt: 0 })), sessions: [], games: [g], settings: DEFAULT_SETTINGS });
      const d = deriveWizard(g);
      const ph = gamePhases(d, 3);
      eq([0, 1, 2].map((s) => ph.reduce((a, p) => a + p.points[s]!, 0)), d.totals);
      eq(ph.map((p) => p.placeAfter[0]), [1, 3, 3], 'a fällt zurück');
      for (const p of ph) {
        near(p.lead.reduce((a, b) => a + b, 0), 0, 1e-9);
        near(phaseScores(p, prep.wizDiff).reduce((a, b) => a + b, 0) / 3, 0.5, 1e-6);
      }
    },
  },
  {
    group: 'Zettel',
    name: 'Stiche aus Ansagen und Punkten: Treffer, Fehlschlag, Wolke und Bombe',
    fn: () => {
      const solve = (k: number, ...e: [number, number][]) => solveSheetRound(e.map(([bid, points]) => ({ bid, points })), k);
      const plain = solve(3, [1, 30], [0, 20], [0, 20], [2, -10], [1, 30]).solutions;
      eq([plain.length, plain[0]!.tricks, plain[0]!.bomb], [1, [1, 0, 0, 1, 1], false]);
      const cloud = solve(4, [0, 30], [2, 40], [0, -10], [0, 20], [0, 20]).solutions;
      eq([cloud.length, cloud[0]!.tricks, cloud[0]!.cloud], [1, [1, 2, 1, 0, 0], [1, 0, 0, 0, 0]]);
      ok(solve(5, [1, -20], [0, 20], [0, 20], [2, -20], [1, 30]).solutions[0]!.bomb, 'ein Stich fehlt: Bombe');
      eq(solve(1, [1, 30], [1, 30], [0, 20]).problem?.kind, 'sum');
      eq(solve(3, [1, 60], [0, 20], [1, 30]).problem, { kind: 'points', seat: 0 });
    },
  },
  {
    group: 'Statistik',
    name: 'Zufallsspanne: 40 % von 5 gegen 30 % von 10 → ±52 pp',
    fn: () => {
      eq(Math.round(rateDiffBand(40, 5, 30, 10)), 52);
      ok(rateDiffBand(50, 80, 50, 80) < rateDiffBand(50, 20, 50, 20), 'mehr Runden, engere Spanne');
      const c = standardizedDiff([{ a: { n: 10, hits: 8 }, b: { n: 100, hits: 80 } }, { a: { n: 90, hits: 36 }, b: { n: 10, hits: 4 } }])!;
      near(c.delta, 0, 1e-9, 'gleich gut je Kartenzahl');
    },
  },
  {
    group: 'Wizard',
    name: 'Wieder geöffnete Partie: behält ihr Datum, Wolke bleibt in der Runde',
    fn: () => {
      const g: WizardGame = { ...wizGame(['a', 'b', 'c'], [], { rounds: 1 }, 'w', 500), rounds: [{ bids: [1, 0, 0], tricks: [1, 0, 0], trump: null, cloud: [1, 0, 0] }] };
      const open = reopenLastRound(g);
      eq([open.status, open.playedAt, open.draft!.cloud], ['active', 500, [1, 0, 0]]);
      eq(commitRound(open)!.game.rounds, g.rounds);
      eq(canResume(g), false);
      eq(canResume({ ...g, config: { ...g.config, rounds: 5 }, endedEarly: true }), true);
    },
  },
  /* ---------------------------------------------------------------- WPA */
  {
    group: 'WPA',
    name: 'Faltung: Masse 1, Mittelwerte addieren sich',
    fn: () => {
      const a = { lo: -1, p: Float64Array.of(0.25, 0.5, 0.25) };
      const b = { lo: 2, p: Float64Array.of(0.1, 0.9) };
      const c = convolve(a, b);
      near(distMass(c), 1, 1e-12);
      near(distMean(c), distMean(a) + distMean(b), 1e-12);
      eq([c.lo, distMax(c)], [1, 4]);
    },
  },
  {
    group: 'WPA',
    name: 'Sieganteile exakt: Gleichstand geteilt, Σ = 1',
    fn: () => {
      const d = { lo: 0, p: Float64Array.of(0.5, 0.5) };
      winSharesFromDists([0, 0, 0], [d, d, d]).forEach((p) => near(p, 1 / 3, 1e-12));
      // A: 1 sicher, B: 0 oder 1 je ½ → A gewinnt ½ + ½·½ = 0,75
      const pt = { lo: 1, p: Float64Array.of(1) };
      const w = winSharesFromDists([0, 0], [pt, d]);
      near(w[0]!, 0.75, 1e-12);
      near(w[0]! + w[1]!, 1, 1e-12);
    },
  },
  {
    group: 'WPA',
    name: 'Wizard letzte Runde: +200 → 100 %, +100 → klarer Favorit',
    fn: () => {
      const m = emptyWizardWpModel();
      const p200 = wizardLiveWinProb(m, [500, 300, 250], 19, 20);
      ok(p200[0]! > 0.9999, `+200: ${p200[0]}`);
      const p100 = wizardLiveWinProb(m, [400, 300, 250], 19, 20);
      ok(p100[0]! > 0.8 && p100[0]! < 0.97, `+100: ${p100[0]}`);
      near(p100.reduce((a, b) => a + b, 0), 1, 1e-9);
    },
  },
  {
    group: 'WPA',
    name: 'Wizard: Gleichstand symmetrisch, Ansage 0 deckelt die Runde bei +20',
    fn: () => {
      const m = emptyWizardWpModel();
      wizardLiveWinProb(m, [120, 120, 120, 120], 6, 15).forEach((p) => near(p, 0.25, 1e-9));
      const d = roundDistWithBid(m, 20, 3, 0, 0);
      eq(distMax(d) * 10, 20);
      // Führender sagt 0, Verfolger 12 → Verfolger-Chance steigt
      const base = wizardLiveWinProb(m, [400, 300, 250], 19, 20);
      const bids = wizardLiveWinProb(m, [400, 300, 250], 19, 20, [0, 12, 4]);
      ok(bids[1]! > base[1]!, `${bids[1]} > ${base[1]}`);
    },
  },
  {
    group: 'WPA',
    name: 'Wizard-Verlauf: Endstand fix, Werte ∈ [0, 1]',
    fn: () => {
      const m = buildWizardWpModel([{ k: 1, n: 3, bid: 1, tricks: 1 }]);
      const wp = wizardWinProbSeries(m, [[0, 30, 60], [0, -10, 30], [0, 20, 0]], 2);
      eq(wp[2], [1, 0, 0]);
      wp.forEach((row) => (near(row.reduce((a, b) => a + b, 0), 1, 1e-9), row.forEach((p) => ok(p >= 0 && p <= 1))));
    },
  },
  {
    group: 'WPA',
    name: 'Canasta 4900 : 3000 → Rückstand hat echte, kleine Chance',
    fn: () => {
      const m = emptyCanastaWpModel();
      const p = canastaWinProb(m, [4900, 3000], 5000, 4);
      ok(p[1]! > 0.02 && p[1]! < 0.12, `Rückstand: ${p[1]}`);
      near(p[0]! + p[1]!, 1, 1e-9);
      const mid = canastaWinProb(m, [2500, 500], 5000, 3);
      ok(mid[1]! > 0.1 && mid[1]! < 0.3, `Mitte: ${mid[1]}`);
      eq(canastaWinProb(m, [5200, 5100], 5000, 6), [1, 0]);
      near(canastaWinProb(m, [2000, 2000], 5000, 3)[0]!, 0.5, 1e-6);
    },
  },
  { group: 'WPA', name: 'Comeback-Wert', fn: () => eq(comebackValues([[0, 10, 100], [0, 80, 90], [0, 0, 50]]), [70, 0, 30]) },

  /* ---------------------------------------------- Cross-Game & Profil */
  {
    group: 'Cross-Game',
    name: 'Spielabend endet um 6 Uhr (2:15 Uhr zählt zum Vorabend)',
    fn: () => {
      eq(nightDate(new Date(2026, 10, 14, 23, 30).getTime()), '2026-11-14');
      eq(nightDate(new Date(2026, 10, 15, 2, 15).getTime()), '2026-11-14');
      eq(nightDate(new Date(2026, 10, 15, 6, 0).getTime()), '2026-11-15');
    },
  },
  {
    group: 'Cross-Game',
    name: 'OLS-Steigung & Allrounder-Index √(PS_W · PS_C)',
    fn: () => {
      near(olsSlope([1, 2, 3, 4], [10, 20, 30, 40]), 10);
      near(olsSlope([1, 2, 3, 4], [100, 100, 0, 100]), -10);
      eq(olsSlope([2, 2], [1, 3]), 0);
      const base = { side: 0, rank: 1, score: 0, win: 0 };
      const rows = allrounders([
        { ...base, playerId: 'a', gameId: 'w1', type: 'wizard', t: 1, placement: 100 },
        { ...base, playerId: 'a', gameId: 'w2', type: 'wizard', t: 2, placement: 50 },
        { ...base, playerId: 'a', gameId: 'c1', type: 'canasta', t: 3, placement: 25 },
        { ...base, playerId: 'b', gameId: 'w1', type: 'wizard', t: 1, placement: 0 },
      ]);
      eq(rows.length, 1);
      near(rows[0]!.index, Math.sqrt(75 * 25));
      eq(rows[0]!.balance, 50);
    },
  },
  {
    group: 'Cross-Game',
    name: 'Rivalitäts-Index, Elo-Prognose (Brier) & Spielabend-Liga',
    fn: () => {
      const d = generateDemo(42, Date.UTC(2026, 11, 6));
      const prep = prepare({ ...d, settings: DEFAULT_SETTINGS });
      const b = computeAnalytics(prep, profileFilters(), 5, Date.UTC(2026, 11, 6));
      const rs = rivalries(b.h2h, 3);
      ok(rs.length > 0, 'Rivalitäten vorhanden');
      for (const r of rs) eq(r.intensity, r.n - Math.abs(r.w - r.l), `${r.a}/${r.b}`);
      for (let i = 1; i < rs.length; i++) ok(rs[i - 1]!.intensity >= rs[i]!.intensity, 'absteigend sortiert');
      const fc = b.extras.forecast;
      ok(fc.all.brier >= 0 && fc.all.brier <= 1, `Brier ${fc.all.brier}`);
      near(fc.all.skill, (1 - fc.all.brier / fc.all.coinBrier) * 100, 1e-9, 'Skill-Definition (Münzwurf auf denselben Paaren)');
      ok(fc.all.games === fc.wizard.games + fc.canasta.games && Number.isFinite(fc.all.skillSE) && fc.all.skillSE > 0, `Zufallsspanne ±${(1.96 * fc.all.skillSE).toFixed(2)} aus ${fc.all.games} Partien`);
      ok(fc.all.coinBrier > 0 && fc.all.coinBrier <= 0.25 + 1e-12, `Münzwurf-Brier ${fc.all.coinBrier}`);
      eq(fc.bins.all.reduce((a, x) => a + x.n, 0), fc.all.pairs);
      eq(fc.combo.pairs, fc.all.pairs, 'Combo-Elo bewertet dieselben Paare');
      const ids = b.extras.nights.flatMap((n) => n.games.map((g) => g.gameId));
      eq(new Set(ids).size, d.games.length, 'jede Partie genau einem Abend');
      ok(b.extras.nights.every((n) => (n.games.length >= 2) === n.champions.length > 0), 'Champion erst ab 2 Partien');
    },
  },
  {
    group: 'Verläufe',
    name: 'Elo-Verlauf beginnt beim Startwert',
    fn: () => {
      const games = [wizGame(['a', 'b', 'c'], [{ bids: [1, 0, 0], tricks: [1, 0, 0] }], {}, 'w1', 1), wizGame(['a', 'b', 'd'], [{ bids: [0, 1, 0], tricks: [0, 1, 0] }], {}, 'w2', 2)];
      const prep = prepare({ players: [], sessions: [], games, settings: DEFAULT_SETTINGS });
      const { start, paths } = eloTimeline(prep, 'combo');
      eq(start, 1500);
      eq(paths.length, 4);
      paths.forEach((p) => eq(p.r.find((x) => x !== null), 1500));
      // d steigt erst in der zweiten Partie ein: davor kein Wert
      eq(paths.find((p) => p.playerId === 'd')!.r[0], null);
    },
  },
  {
    group: 'Verläufe',
    name: 'Form beginnt bei 50 und bleibt zwischen 0 und 100',
    fn: () => {
      const rounds = [{ bids: [1, 0, 0], tricks: [1, 0, 0] }];
      const games = Array.from({ length: 6 }, (_, i) => wizGame(['a', 'b', 'c'], rounds, {}, `w${i}`, i + 1));
      const prep = prepare({ players: [], sessions: [], games, settings: DEFAULT_SETTINGS });
      const rows = computeAnalytics(prep, { ...DEFAULT_FILTERS, type: 'cross' }, 5, 10).form;
      eq(rows.length, 3);
      rows.forEach((f) => {
        eq(f.curve[0]!.value, FORM_START);
        f.curve.forEach((x) => ok(x.value >= 0 && x.value <= 100, `${x.value}`));
      });
      const a = rows.find((f) => f.playerId === 'a')!;
      ok(a.curve.at(-1)!.value > FORM_START, 'Wer immer gewinnt, liegt über 50');
    },
  },
  {
    group: 'Verläufe',
    name: 'Ligen: Grenzen relativ zum Startwert',
    fn: () => {
      eq([1299, 1300, 1449, 1450, 1599, 1600, 1749, 1750, 1899, 1900].map((r) => leagueOf(r, 1500).id), ['bronze', 'silber', 'silber', 'gold', 'gold', 'platin', 'platin', 'diamant', 'diamant', 'legende']);
      eq(leagueOf(1200, 1200).id, 'gold');
    },
  },
  {
    group: 'Profil',
    name: 'Spielerprofile & Erfolge konsistent (keine NaN)',
    fn: () => {
      const d = generateDemo(42, Date.UTC(2026, 11, 6));
      const prep = prepare({ ...d, settings: DEFAULT_SETTINGS });
      const b = computeAnalytics(prep, profileFilters(), 5, Date.UTC(2026, 11, 6));
      const ach = groupAchievements(prep, b, b.extras);
      for (const pl of d.players) {
        const p = playerProfile(prep, b, b.extras, pl.id, 5, ach);
        ok(p, `Profil ${pl.name}`);
        eq(p.totals.games, p.games.length, `${pl.name}: Partien`);
        eq(p.placeDist.reduce((a, x) => a + x.total, 0), p.totals.games, `${pl.name}: Platzverteilung`);
        ok([p.totals.winRate, p.totals.placement, p.totals.podiumRate].every((v) => Number.isFinite(v) && v >= 0 && v <= 100), `${pl.name}: Quoten`);
        eq(p.achievements.length, ACHIEVEMENTS.length);
        ok(p.achievements.every((a) => a.progress >= 0 && a.progress <= 1 && (!a.unlocked || a.progress === 1)), `${pl.name}: Erfolgs-Fortschritt`);
      }
      eq(playerProfile(prep, b, b.extras, 'gibt-es-nicht', 5, ach), null);
    },
  },
  {
    group: 'Profil',
    name: 'Record: Platz 1 von 5 = 4–0, Platz 3 von 4 = 1–2, geteilter Platz 2 von 3 = 0–1–1',
    fn: () => {
      // Endstände nach einer Runde: null angesagt und je Stich zehn Punkte weniger
      const game = (seats: string[], tricks: number[], id: string) => wizGame(seats, [{ bids: seats.map(() => 0), tricks }], { rounds: 1 }, id, 1);
      const games = [game(['a', 'b', 'c', 'd', 'e'], [0, 1, 2, 3, 4], 'w1'), game(['b', 'c', 'a', 'd'], [0, 1, 2, 3], 'w2'), game(['b', 'a', 'c'], [0, 1, 1], 'w3')];
      const r = playerRecords(prepare({ players: [], sessions: [], games, settings: DEFAULT_SETTINGS }));
      const a = r.get('a')!.wizard!;
      eq(a.tables.map((t) => [t.n, recordText(t), t.places]), [[3, '0–1–1', [0, 1, 0]], [4, '1–2', [0, 0, 1, 0]], [5, '4–0', [1, 0, 0, 0, 0]]]);
      eq(recordText(a), '5–3–1');
      near(recordRate(a), (5.5 / 9) * 100, 1e-9);
      eq(r.get('a')!.canasta, null);
    },
  },
  {
    group: 'Formel-Lupe',
    name: `Alle ${Object.keys(FORMULAS).length} Formeln rendern als MathML (Formel + Worte)`,
    fn: () => {
      for (const [k, f] of Object.entries(FORMULAS)) {
        ok(f.math.length > 0 && f.words.length > 80, `${k}: Formel & Worte vorhanden`);
        for (const m of f.math) ok(texToMathML(m).startsWith('<math'), `${k}: ${m}`);
        for (const [sym] of f.where ?? []) ok(texToMathML(sym, 'inline').startsWith('<math'), `${k}: ${sym}`);
      }
    },
  },

  /* ------------------------------------------------------- Demo & IO */
  {
    group: 'Demo',
    name: '36 Partien: 22 Wizard (3/4/5er), 14 Canasta (2v2 & Einzel), alle valide',
    fn: () => {
      const d = generateDemo(42, Date.UTC(2026, 11, 6));
      const wiz = d.games.filter((g): g is WizardGame => g.type === 'wizard');
      const can = d.games.filter((g): g is CanastaGame => g.type === 'canasta');
      eq(wiz.length, 22);
      eq(can.length, 14);
      eq(d.players.length, 6);
      ok(d.games.every((g) => g.isDemo) && d.players.every((p) => p.isDemo) && d.sessions.every((s) => s.isDemo));
      eq([...new Set(wiz.map((g) => g.seats.length))].sort(), [3, 4, 5]);
      ok(can.some((g) => g.config.mode === 'teams') && can.some((g) => g.config.mode === 'single'));
      for (const g of wiz) {
        const dd = deriveWizard(g);
        dd.rounds.forEach((rd) => ok(validateWizardRound(g.rounds[rd.r]!, rd.k, g.seats.length).ok, `Runde ${rd.r} in ${g.id}`));
      }
      for (const g of can) {
        g.hands.forEach((h, i) => ok(validateCanastaHand(h, g.config).ok, `Hand ${i} in ${g.id}`));
        ok(deriveCanasta(g).targetReached, `${g.id} erreicht Ziel`);
      }
    },
  },
  {
    group: 'Demo',
    name: 'Archetypen sind messbar',
    fn: () => {
      const d = generateDemo(42, Date.UTC(2026, 11, 6));
      const prep = prepare({ ...d, settings: DEFAULT_SETTINGS });
      const wa = wizardAnalytics(prep, prep.wizard, 5);
      const ca = canastaAnalytics(prep, prep.canasta, 5);
      const max = wa.players.find((p) => p.playerId === 'demo-p1')!;
      const others = wa.players.filter((p) => p.playerId !== 'demo-p1');
      ok(others.every((o) => max.aggression > o.aggression), 'Max hat höchste Aggressivität');
      ok(max.mse < 0, 'Max ist Overbidder (MSE < 0)');
      const nora = wa.players.find((p) => p.playerId === 'demo-p2')!;
      ok(nora.buckets.zero.rate >= 80, `Nora 0er-Hit-Rate ${nora.buckets.zero.rate}`);
      const tina = wa.players.find((p) => p.playerId === 'demo-p4')!;
      ok(tina.tilt.delta < -10, `Tina Tilt Δ ${tina.tilt.delta}`);
      const rainer = ca.players.find((p) => p.playerId === 'demo-p6')!;
      ok(ca.players.every((p) => p.playerId === 'demo-p6' || rainer.purity > p.purity), 'Rainer höchste Purity');
    },
  },
  {
    group: 'IO',
    name: 'Backup Roundtrip & Validierung',
    fn: () => {
      const d = generateDemo(7, Date.UTC(2026, 0, 1));
      const snap = { ...d, settings: DEFAULT_SETTINGS };
      const res = parseBackup(JSON.stringify(buildBackup(snap)));
      ok(res.ok);
      if (res.ok) {
        eq(res.stats.games, 36);
        eq(JSON.stringify(res.data.games.map((g) => g.id)), JSON.stringify(d.games.map((g) => g.id)));
      }
      ok(!parseBackup('{kaputt').ok);
      ok(!parseBackup('{"app":"andere"}').ok);
      ok(!parseBackup(JSON.stringify({ ...buildBackup(snap), players: [] })).ok, 'verwaiste Spieler-Referenzen');
    },
  },
  {
    group: 'IO',
    name: 'CSV: konsistente Spaltenzahl & Escaping',
    fn: () => {
      const d = generateDemo(9, Date.UTC(2026, 0, 1));
      d.players[0]!.name = 'Max, "der Große"';
      const prep = prepare({ ...d, settings: DEFAULT_SETTINGS });
      const { matches, rounds } = exportCsv(d.games, prep);
      const cols = (line: string) => {
        let n = 1;
        let q = false;
        for (const ch of line) {
          if (ch === '"') q = !q;
          else if (ch === ',' && !q) n++;
        }
        return n;
      };
      const ml = matches.trim().split('\n');
      const rl = rounds.trim().split('\n');
      ok(ml.every((l) => cols(l) === MATCH_HEADER.length), 'Match-CSV Spalten');
      ok(rl.every((l) => cols(l) === ROUND_HEADER.length), 'Runden-CSV Spalten');
      ok(matches.includes('"Max, ""der Große"""'));
      ok(ml.length > 36 * 2);
    },
  },
];
