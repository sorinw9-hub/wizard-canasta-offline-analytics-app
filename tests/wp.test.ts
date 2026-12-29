import { describe, expect, it } from 'vitest';
import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS } from '../src/domain/types';
import { DEMO_ARCHETYPES, generateDemo, simulateCanastaHand, simulateWizardRound } from '../src/engine/demo';
import { deriveCanastaHands } from '../src/engine/canasta';
import { cardsInRound, dealerOf, wizardScore } from '../src/engine/wizard';
import { rng, winShares } from '../src/engine/stats';
import { convolve, distMass, distMean, mixDists, winSharesFromDists, type Dist } from '../src/engine/wpCore';
import {
  buildWizardWpModel,
  emptyWizardWpModel,
  FORM_PRIOR,
  hitBidDist,
  hitRate,
  missDist,
  roundDist,
  roundDistWithBid,
  wizardLiveWinProb,
  wizardWinProbSeries,
  type WizardObs,
} from '../src/engine/wpWizard';
import { buildCanastaWpModel, canastaWinProb, canastaWinProbSeries, canastaWinProbSim, emptyCanastaWpModel } from '../src/engine/wpCanasta';
import { liveWizardWpNow, prepare } from '../src/analytics/prepare';

const NOW = Date.UTC(2026, 11, 6, 18);

/** Brute Force: alle Kombinationen, Sieg bei Gleichstand geteilt */
function bruteShares(offsets: number[], dists: Dist[]): number[] {
  const n = dists.length;
  const res = new Array<number>(n).fill(0);
  const rec = (j: number, prob: number, vals: number[]) => {
    if (j === n) {
      winShares(vals).forEach((w, i) => (res[i]! += prob * w));
      return;
    }
    dists[j]!.p.forEach((p, t) => p > 0 && rec(j + 1, prob * p, [...vals, offsets[j]! + dists[j]!.lo + t]));
  };
  rec(0, 1, []);
  return res;
}

describe('WP-Kern', () => {
  it('Sieganteile exakt wie Brute Force (inkl. Gleichstände)', () => {
    const r = rng(5);
    for (let rep = 0; rep < 40; rep++) {
      const n = 2 + Math.floor(r() * 4);
      const dists: Dist[] = Array.from({ length: n }, () => {
        const len = 1 + Math.floor(r() * 4);
        const p = Float64Array.from({ length: len }, () => r() + 0.05);
        const s = p.reduce((a, b) => a + b, 0);
        return { lo: Math.floor(r() * 3) - 1, p: p.map((x) => x / s) };
      });
      const offsets = dists.map(() => Math.floor(r() * 4));
      const a = winSharesFromDists(offsets, dists);
      const b = bruteShares(offsets, dists);
      a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 12));
    }
  });
  it('Faltung und Mischung erhalten Masse und Mittelwert', () => {
    const a: Dist = { lo: -2, p: Float64Array.of(0.2, 0.3, 0.5) };
    const b: Dist = { lo: 3, p: Float64Array.of(0.6, 0.4) };
    const c = convolve(a, b);
    expect(distMass(c)).toBeCloseTo(1, 12);
    expect(distMean(c)).toBeCloseTo(distMean(a) + distMean(b), 12);
    const m = mixDists([
      { w: 0.25, d: a },
      { w: 0.75, d: b },
    ]);
    expect(distMass(m)).toBeCloseTo(1, 12);
    expect(distMean(m)).toBeCloseTo(0.25 * distMean(a) + 0.75 * distMean(b), 12);
  });
});

describe('Wizard-Siegchance 2.0', () => {
  const m = emptyWizardWpModel();
  it('Rundenverteilung: Masse 1, nur gültige Wizard-Punkte', () => {
    for (const n of [3, 4, 5, 6])
      for (let k = 1; k <= Math.floor(60 / n); k++) {
        const d = roundDist(m, k, n);
        expect(distMass(d)).toBeCloseTo(1, 10);
        d.p.forEach((p, t) => {
          const pts = (d.lo + t) * 10;
          if (p > 0) expect(pts >= 20 ? (pts - 20) / 10 <= k : pts < 0 && -pts / 10 <= k).toBe(true);
        });
        expect(hitRate(m, k, n)).toBeGreaterThan(0);
        expect(hitBidDist(m, k, n).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
        expect(missDist(m, k, n).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
      }
  });
  it('Szenarien: letzte Runde +200 entschieden, Vorsprung zählt mehr je später', () => {
    expect(wizardLiveWinProb(m, [500, 300, 250], 19, 20)[0]).toBeGreaterThan(0.9999);
    const p100 = wizardLiveWinProb(m, [400, 300, 250], 19, 20)[0]!;
    const p100early = wizardLiveWinProb(m, [400, 300, 250], 10, 20)[0]!;
    expect(p100).toBeGreaterThan(0.8);
    expect(p100).toBeLessThan(0.97);
    expect(p100early).toBeLessThan(p100);
    // monoton im Vorsprung
    let prev = 0;
    for (const lead of [0, 20, 50, 100, 150]) {
      const p = wizardLiveWinProb(m, [300 + lead, 300, 300], 15, 20)[0]!;
      expect(p).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = p;
    }
  });
  it('Ansagen der laufenden Runde fließen ein', () => {
    const d0 = roundDistWithBid(m, 20, 3, 0, 0);
    expect((d0.lo + d0.p.length - 1) * 10).toBe(20);
    const base = wizardLiveWinProb(m, [400, 300, 250], 19, 20);
    const withBids = wizardLiveWinProb(m, [400, 300, 250], 19, 20, [0, 12, null]);
    expect(withBids[1]).toBeGreaterThan(base[1]!);
    expect(withBids.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });
  it('Verlauf: Σ = 1, Endstand fix', () => {
    const wp = wizardWinProbSeries(m, [[0, 30, 60], [0, -10, 30], [0, 20, 0]], 2);
    expect(wp[2]).toEqual([1, 0, 0]);
    wp.forEach((row) => expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9));
  });
  it('Tagesform-Schätzung erkennt echte Formschwankung (und keine, wo keine ist)', () => {
    const r = rng(9);
    const sim = (spread: number): WizardObs[] => {
      const obs: WizardObs[] = [];
      for (let g = 0; g < 120; g++)
        for (let pl = 0; pl < 3; pl++) {
          const f = spread * (r() < 0.5 ? -1 : 1);
          for (let k = 1; k <= 12; k++) {
            const h0 = hitRate(m, k, 3);
            const h = 1 / (1 + Math.exp(-(Math.log(h0 / (1 - h0)) + f)));
            const bidD = hitBidDist(m, k, 3);
            let u = r();
            let b = 0;
            while (b < k && (u -= bidD[b]!) > 0) b++;
            if (r() < h) obs.push({ k, n: 3, bid: b, tricks: b, gameId: `g${g}`, playerId: `p${pl}` });
            else obs.push({ k, n: 3, bid: 0, tricks: Math.min(k, 1 + Math.floor(r() * 2)), gameId: `g${g}`, playerId: `p${pl}` });
          }
        }
      return obs;
    };
    const none = buildWizardWpModel(sim(0));
    const strong = buildWizardWpModel(sim(0.9));
    expect(none.tauData).toBeLessThan(0.3);
    expect(strong.tauData).toBeGreaterThan(0.5);
    expect(strong.tau).toBeGreaterThan(none.tau);
    expect(none.tau).toBeLessThanOrEqual(FORM_PRIOR.tau + 1e-9);
  });
});

describe('Canasta-Siegchance 2.0', () => {
  const m = emptyCanastaWpModel();
  it('Szenarien des Nutzers: knapp vor dem Ziel und 2000 Vorsprung in der Mitte', () => {
    const end = canastaWinProb(m, [4900, 3000], 5000, 4);
    expect(end[1]).toBeGreaterThan(0.02);
    expect(end[1]).toBeLessThan(0.12);
    const mid = canastaWinProb(m, [2500, 500], 5000, 3);
    expect(mid[1]).toBeGreaterThan(0.1);
    expect(mid[1]).toBeLessThan(0.3);
    expect(canastaWinProb(m, [5100, 5200], 5000, 7)).toEqual([0, 1]);
  });
  it('Exakte Rekursion = Simulation (2 Parteien)', () => {
    for (const [a, b] of [
      [4900, 3000],
      [3000, 1000],
      [1500, 2500],
      [0, 0],
    ] as const) {
      const exact = canastaWinProb(m, [a, b], 5000, 3)[0]!;
      const sim = canastaWinProbSim(m, [a, b], 5000, 3)[0]!;
      expect(Math.abs(exact - sim)).toBeLessThan(0.035);
    }
    // Open End (2 Parteien): exakte Faltung = Simulation
    for (const [a, b, played] of [
      [3000, 2000, 3],
      [1200, 1900, 5],
      [500, 500, 1],
    ] as const) {
      const exact = canastaWinProb(m, [a, b], null, played)[0]!;
      const sim = canastaWinProbSim(m, [a, b], null, played)[0]!;
      expect(Math.abs(exact - sim)).toBeLessThan(0.035);
    }
  });
  it('3 Parteien und Open End: Σ = 1, reproduzierbar', () => {
    const p3 = canastaWinProb(m, [3000, 2000, 1000], 5000, 3);
    expect(p3.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(p3[0]).toBeGreaterThan(p3[1]!);
    expect(canastaWinProb(m, [3000, 2000, 1000], 5000, 3)).toEqual(p3);
    const po = canastaWinProb(m, [3000, 2000], null, 3);
    expect(po[0]).toBeGreaterThan(0.5);
  });
  it('Lernt aus euren Händen: größere Ausschläge ⇒ mehr Chance für den Rückstand', () => {
    const calm = buildCanastaWpModel(Array.from({ length: 200 }, (_, i) => (i % 2 ? [900, 700] : [700, 900])));
    const wild = buildCanastaWpModel(Array.from({ length: 200 }, (_, i) => (i % 2 ? [3200, -200] : [-200, 3200])));
    expect(canastaWinProb(wild, [4000, 2000], 5000, 4)[1]).toBeGreaterThan(canastaWinProb(calm, [4000, 2000], 5000, 4)[1]!);
  });
});

describe('Kalibrierung (simulierte Partien, Regression)', () => {
  it('Wizard: Prognosen passen zu den tatsächlichen Siegquoten', () => {
    const r = rng(77);
    const games = Array.from({ length: 140 }, (_, gi) => {
      const n = 4;
      const idx = [0, 1, 2, 3, 4, 5].sort(() => r() - 0.5).slice(0, n);
      const arch = idx.map((j) => DEMO_ARCHETYPES[j]!);
      const R = 15;
      const first = Math.floor(r() * n);
      let last = new Array<number>(n).fill(0);
      const series = arch.map(() => [0]);
      const obs: WizardObs[] = [];
      for (let rr = 0; rr < R; rr++) {
        const k = cardsInRound(rr);
        const { bids, tricks } = simulateWizardRound(r, arch, k, dealerOf(first, n, rr), true, last.map((x) => x <= -20), rr >= R - 3);
        const pts = bids.map((b, s) => wizardScore(b, tricks[s]!));
        pts.forEach((p, s) => series[s]!.push(series[s]![series[s]!.length - 1]! + p));
        bids.forEach((b, s) => obs.push({ k, n, bid: b, tricks: tricks[s]!, gameId: `g${gi}`, playerId: String(idx[s]) }));
        last = pts;
      }
      return { series, obs, R };
    });
    const model = buildWizardWpModel(games.slice(0, 70).flatMap((g) => g.obs));
    let brier = 0;
    let brierEq = 0;
    let cnt = 0;
    const bins = Array.from({ length: 5 }, () => ({ p: 0, o: 0, n: 0 }));
    for (const g of games.slice(70)) {
      const wp = wizardWinProbSeries(model, g.series, g.R);
      const o = winShares(g.series.map((s) => s[g.R]!));
      for (let p = 1; p < g.R; p++)
        wp[p]!.forEach((x, i) => {
          brier += (x - o[i]!) ** 2;
          brierEq += (0.25 - o[i]!) ** 2;
          cnt++;
          const b = bins[Math.min(4, Math.floor(x * 5))]!;
          b.p += x;
          b.o += o[i]!;
          b.n++;
        });
    }
    expect(brier / cnt).toBeLessThan(0.9 * (brierEq / cnt));
    for (const b of bins) if (b.n > 60) expect(Math.abs(b.p / b.n - b.o / b.n)).toBeLessThan(0.08);
  });
  it('Canasta: Prognosen passen zu den tatsächlichen Siegquoten', () => {
    const r = rng(78);
    const cfg = { mode: 'single' as const, sides: [['a'], ['b']], target: 5000, bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, firstDealer: 0 };
    const games = Array.from({ length: 160 }, () => {
      const idx = [0, 1, 2, 3, 4, 5].sort(() => r() - 0.5);
      const sides = [[DEMO_ARCHETYPES[idx[0]!]!], [DEMO_ARCHETYPES[idx[1]!]!]];
      let scores = [0, 0];
      const raw: ReturnType<typeof simulateCanastaHand>[] = [];
      const series = [[0], [0]];
      const hands: number[][] = [];
      while (Math.max(...scores) < 5000 && raw.length < 40) {
        raw.push(simulateCanastaHand(r, sides, true, scores));
        const d = deriveCanastaHands(cfg, raw);
        const last = d[d.length - 1]!;
        hands.push(last.scores);
        scores = [...last.after];
        series[0]!.push(scores[0]!);
        series[1]!.push(scores[1]!);
      }
      return { series, hands, totals: scores };
    });
    const model = buildCanastaWpModel(games.slice(0, 80).flatMap((g) => g.hands));
    const bins = Array.from({ length: 5 }, () => ({ p: 0, o: 0, n: 0 }));
    for (const g of games.slice(80)) {
      const wp = canastaWinProbSeries(model, g.series, 5000, true);
      const o = winShares(g.totals);
      for (let h = 1; h < wp.length - 1; h++) {
        const x = wp[h]![0]!;
        const b = bins[Math.min(4, Math.floor(x * 5))]!;
        b.p += x;
        b.o += o[0]!;
        b.n++;
      }
    }
    for (const b of bins) if (b.n > 40) expect(Math.abs(b.p / b.n - b.o / b.n)).toBeLessThan(0.1);
  });
});

describe('Anbindung', () => {
  it('prepare: Modelle aus allen Partien, Live-WP mit Ansagen', () => {
    const demo = generateDemo(20261206, NOW);
    const prep = prepare({ ...demo, settings: DEFAULT_SETTINGS });
    expect(prep.wizWp.obs).toBeGreaterThan(100);
    expect(prep.canWp.hands2).toBeGreaterThan(10);
    const g = prep.wizard[0]!.g;
    const live = { ...g, status: 'active' as const, rounds: g.rounds.slice(0, 3), draft: { phase: 'bid' as const, bids: g.seats.map((_, s) => (s === 0 ? 0 : null)), tricks: g.seats.map(() => null), trump: null } };
    const now = liveWizardWpNow(live, prep.wizWp);
    expect(now.withBids).toBe(1);
    expect(now.wp.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    for (const e of prep.wizard) prep.wpWizard(e).forEach((row) => expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9));
    for (const e of prep.canasta) prep.wpCanasta(e).forEach((row) => expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9));
  });
});
