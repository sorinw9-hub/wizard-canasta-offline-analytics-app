/**
 * Spielübergreifende Zusatz-Kennzahlen (Spielabende, Rivalitäten, Elo-Prognose, Allrounder,
 * Momentum, Abend-Verlauf) und Spielerprofil inkl. Erfolge.
 * Exakte Werte an kleinen Hand-Beispielen + Invarianten auf Demo- und Fuzz-Daten.
 */
import { computeAnalytics } from '../src/analytics';
import type { Participation } from '../src/analytics/crossAnalytics';
import { allrounders, CALIB_EDGES, momentumAndCurve, NIGHT_CUTOFF_HOURS, NIGHT_MIN_GAMES, nightDate, olsSlope, rivalries } from '../src/analytics/crossExtras';
import { ACHIEVEMENTS, groupAchievements, playerProfile, profileFilters } from '../src/analytics/playerProfile';
import { prepare } from '../src/analytics/prepare';
import { DEFAULT_SETTINGS, type DataSnapshot } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { generateFuzzData } from '../src/selftest/fuzz';

const NOW = Date.UTC(2026, 11, 6, 18);
const EPS = 1e-9;

const part = (o: Partial<Participation> & Pick<Participation, 'playerId' | 'gameId' | 't'>): Participation => ({
  type: 'wizard',
  side: 0,
  rank: 1,
  score: 0,
  placement: 50,
  win: 0,
  ...o,
});

/** Rekursiv alle Zahlen eines Objekts einsammeln (für NaN/Infinity-Invarianten). */
function numbers(x: unknown, path = '$', out: [string, number][] = [], seen = new Set<unknown>()): [string, number][] {
  if (typeof x === 'number') out.push([path, x]);
  else if (x && typeof x === 'object') {
    if (seen.has(x)) return out;
    seen.add(x);
    if (x instanceof Map) for (const [k, v] of x) numbers(v, `${path}[${String(k)}]`, out, seen);
    else for (const [k, v] of Object.entries(x)) numbers(v, `${path}.${k}`, out, seen);
  }
  return out;
}

describe('Spielabende', () => {
  it('nightDate: Partien nach Mitternacht zählen zum Vorabend (Cutoff 6 Uhr)', () => {
    expect(NIGHT_CUTOFF_HOURS).toBe(6);
    expect(NIGHT_MIN_GAMES).toBe(2);
    expect(nightDate(new Date(2026, 10, 14, 19, 0).getTime())).toBe('2026-11-14');
    expect(nightDate(new Date(2026, 10, 14, 23, 59).getTime())).toBe('2026-11-14');
    expect(nightDate(new Date(2026, 10, 15, 2, 15).getTime())).toBe('2026-11-14');
    expect(nightDate(new Date(2026, 10, 15, 5, 59).getTime())).toBe('2026-11-14');
    expect(nightDate(new Date(2026, 10, 15, 6, 0).getTime())).toBe('2026-11-15');
  });
});

describe('Rivalitäten', () => {
  const prep = prepare({ ...generateDemo(20261206, NOW), settings: DEFAULT_SETTINGS });
  const bundle = computeAnalytics(prep, profileFilters(), DEFAULT_SETTINGS.bayesM, NOW);

  it('Index = n − |W − L|, nur a < b, n ≥ minN, absteigend sortiert', () => {
    const rs = rivalries(bundle.h2h, 3);
    expect(rs.length).toBeGreaterThan(0);
    for (const r of rs) {
      expect(r.a < r.b).toBe(true);
      expect(r.n).toBeGreaterThanOrEqual(3);
      expect(r.w + r.t + r.l).toBe(r.n);
      expect(r.intensity).toBe(r.n - Math.abs(r.w - r.l));
      expect(r.intensity).toBeGreaterThanOrEqual(0);
      expect(r.intensity).toBeLessThanOrEqual(r.n);
    }
    for (let i = 1; i < rs.length; i++) expect(rs[i - 1]!.intensity).toBeGreaterThanOrEqual(rs[i]!.intensity);
    // Höherer Schwellwert filtert nur, er sortiert nicht um
    const strict = rivalries(bundle.h2h, 10);
    expect(strict.every((r) => r.n >= 10)).toBe(true);
    expect(strict.length).toBeLessThanOrEqual(rs.length);
  });
});

describe('Elo-Prognosegüte', () => {
  it.each([
    ['demo', { ...generateDemo(20261206, NOW), settings: DEFAULT_SETTINGS }],
    ['fuzz-3', generateFuzzData(3, 50, 50)],
  ] as [string, DataSnapshot][])('%s: Brier ∈ [0,1], Skill-Definition, Bins konsistent', (_l, snap) => {
    const prep = prepare(snap);
    const fc = computeAnalytics(prep, profileFilters(), DEFAULT_SETTINGS.bayesM, NOW).extras.forecast;
    for (const s of [fc.all, fc.wizard, fc.canasta, fc.combo]) {
      expect(s.brier).toBeGreaterThanOrEqual(0);
      expect(s.brier).toBeLessThanOrEqual(1);
      expect(s.classicBrier).toBeGreaterThanOrEqual(0);
      expect(s.classicBrier).toBeLessThanOrEqual(1);
      if (s.pairs) {
        // Münzwurf-Referenz auf denselben Paaren: 0,25 je entschiedenem Paar, 0 bei Remis
        expect(s.coinBrier).toBeGreaterThan(0);
        expect(s.coinBrier).toBeLessThanOrEqual(0.25 + EPS);
        expect(s.skill).toBeCloseTo((1 - s.brier / s.coinBrier) * 100, 9);
        expect(s.gain).toBeCloseTo(((s.classicBrier - s.brier) / s.classicBrier) * 100, 9);
      } else expect(s.skill).toBe(0);
      expect(s.decided).toBeLessThanOrEqual(s.pairs);
      expect(s.accuracy).toBeGreaterThanOrEqual(0);
      expect(s.accuracy).toBeLessThanOrEqual(100);
      // Zufallsspanne: nach Partien geclusterter Standardfehler, endlich und positiv ab 2 Partien
      if (s.games >= 2) {
        expect(Number.isFinite(s.skillSE) && s.skillSE > 0 && s.skillSE < 50).toBe(true);
        expect(Number.isFinite(s.gainSE) && s.gainSE >= 0 && s.gainSE < 50).toBe(true);
      } else expect([s.skillSE, s.gainSE]).toEqual([0, 0]);
    }
    expect(fc.all.pairs).toBe(fc.wizard.pairs + fc.canasta.pairs);
    expect(fc.all.games).toBe(fc.wizard.games + fc.canasta.games);
    expect(fc.combo.games).toBe(fc.all.games);
    expect(fc.all.games).toBe(prep.wizard.length + prep.canasta.length);
    // Münzwurf-Referenz exakt: 0,25 je entschiedenem Paar, 0 je Gleichstand
    let pairs = 0;
    let ties = 0;
    const count = (t: readonly number[]) => {
      for (let i = 0; i < t.length; i++)
        for (let j = i + 1; j < t.length; j++) {
          pairs++;
          if (t[i] === t[j]) ties++;
        }
    };
    prep.wizard.forEach((e) => count(e.d.totals));
    prep.canasta.forEach((e) => count(e.d.totals));
    expect(fc.all.pairs).toBe(pairs);
    expect(fc.all.coinBrier).toBeCloseTo((0.25 * (pairs - ties)) / pairs, 12);
    // Combo-Elo bewertet dieselben Paare wie die Einzel-Wertungen zusammen
    expect(fc.combo.pairs).toBe(fc.all.pairs);
    for (const track of ['all', 'wizard', 'canasta', 'combo'] as const) {
      const bins = fc.bins[track];
      expect(bins.length).toBe(CALIB_EDGES.length - 1);
      // jedes Paar landet in genau einem Bin
      expect(bins.reduce((a, b) => a + b.n, 0)).toBe(fc[track].pairs);
      for (const b of bins) {
        if (!b.n) continue;
        expect(b.predicted).toBeGreaterThanOrEqual(b.lo * 100 - EPS);
        expect(b.predicted).toBeLessThanOrEqual(b.hi * 100 + EPS);
        expect(b.actual).toBeGreaterThanOrEqual(0);
        expect(b.actual).toBeLessThanOrEqual(100);
      }
    }
    for (const s of fc.surprise) {
      expect(s.delta).toBeCloseTo(s.actual - s.expected, 9);
      expect(s.expected).toBeGreaterThanOrEqual(0);
      expect(s.expected).toBeLessThanOrEqual(100);
    }
  });
});

describe('Allrounder & Regression', () => {
  it('Allrounder-Index = geometrisches Mittel, nur Spieler mit beiden Spielen', () => {
    const rows = allrounders([
      part({ playerId: 'a', gameId: 'w1', t: 1, placement: 100 }),
      part({ playerId: 'a', gameId: 'w2', t: 2, placement: 50 }),
      part({ playerId: 'a', gameId: 'c1', t: 3, placement: 25, type: 'canasta' }),
      part({ playerId: 'b', gameId: 'w1', t: 1, placement: 0 }),
      part({ playerId: 'c', gameId: 'w3', t: 4, placement: 80 }),
      part({ playerId: 'c', gameId: 'c2', t: 5, placement: 80, type: 'canasta' }),
    ]);
    expect(rows.map((r) => r.playerId)).toEqual(['c', 'a']);
    const a = rows.find((r) => r.playerId === 'a')!;
    expect(a.wizard).toEqual({ n: 2, placement: 75 });
    expect(a.canasta).toEqual({ n: 1, placement: 25 });
    expect(a.index).toBeCloseTo(Math.sqrt(75 * 25), 12);
    expect(a.balance).toBe(50);
    expect(rows[0]!.index).toBeCloseTo(80, 12);
  });

  it('olsSlope: exakte Steigung, Randfälle = 0', () => {
    expect(olsSlope([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(10, 12);
    expect(olsSlope([1, 2, 3, 4], [100, 100, 0, 100])).toBeCloseTo(-10, 12);
    expect(olsSlope([1, 2, 3], [5, 5, 5])).toBe(0);
    expect(olsSlope([2, 2, 2], [1, 2, 3])).toBe(0);
    expect(olsSlope([1], [1])).toBe(0);
    expect(olsSlope([], [])).toBe(0);
  });
});

describe('Momentum & Abend-Verlauf', () => {
  // Abend X: W, W, L, W · Abend Y: L (allein → kein Übergang, kein Verlauf)
  const night: Record<string, string> = { g1: 'X', g2: 'X', g3: 'X', g4: 'X', g5: 'Y' };
  const ps = [
    part({ playerId: 'a', gameId: 'g1', t: 1, win: 1, placement: 100 }),
    part({ playerId: 'a', gameId: 'g2', t: 2, win: 1, placement: 100 }),
    part({ playerId: 'a', gameId: 'g3', t: 3, win: 0, placement: 0 }),
    part({ playerId: 'a', gameId: 'g4', t: 4, win: 0.5, placement: 100 }),
    part({ playerId: 'a', gameId: 'g5', t: 5, win: 0, placement: 0 }),
  ];
  const res = momentumAndCurve(ps, (p) => night[p.gameId]!);

  it('zählt nur Übergänge innerhalb desselben Abends (geteilter Sieg = Sieg)', () => {
    const m = res.momentum[0]!;
    expect(m.afterWin).toEqual({ n: 2, wins: 1, rate: 50 });
    expect(m.afterLoss).toEqual({ n: 1, wins: 1, rate: 100 });
    expect(m.delta).toBe(-50);
    expect(res.pooled.afterWin.n + res.pooled.afterLoss.n).toBe(3);
  });

  it('Verlauf: Slots 1–4+, Steigung per OLS, Einzel-Abende ausgeschlossen', () => {
    const c = res.curve[0]!;
    expect(c.n).toBe(4);
    expect(c.slots.map((s) => s.n)).toEqual([1, 1, 1, 1]);
    expect(c.slots.map((s) => s.placement)).toEqual([100, 100, 0, 100]);
    expect(c.slope).toBeCloseTo(-10, 12);
  });
});

describe.each([
  ['demo', { ...generateDemo(20261206, NOW), settings: { ...DEFAULT_SETTINGS, demoActive: true } }],
  ['fuzz-7', generateFuzzData(7, 60, 40)],
  ['fuzz-99', generateFuzzData(99, 40, 60)],
] as [string, DataSnapshot][])('Spielerprofil & Erfolge: %s', (_label, snap) => {
  const prep = prepare(snap);
  const bundle = computeAnalytics(prep, profileFilters(), snap.settings.bayesM, NOW);
  const ach = groupAchievements(prep, bundle, bundle.extras);

  it('Spielabende: jede Partie genau einem Abend, Champion nur ab Mindestzahl', () => {
    const ex = bundle.extras;
    const ids = ex.nights.flatMap((n) => n.games.map((g) => g.gameId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(bundle.set.wizard.length + bundle.set.canasta.length);
    for (const n of ex.nights) {
      expect(n.wizard + n.canasta).toBe(n.games.length);
      if (n.games.length < NIGHT_MIN_GAMES) expect(n.champions).toEqual([]);
      else expect(n.champions.length).toBeGreaterThan(0);
      for (const s of n.standings) {
        expect(s.points).toBeGreaterThanOrEqual(-EPS);
        expect(s.points).toBeLessThanOrEqual(s.games + EPS);
        expect(s.avgPlacement).toBeGreaterThanOrEqual(-EPS);
        expect(s.avgPlacement).toBeLessThanOrEqual(100 + EPS);
      }
    }
    const titles = ex.nightRows.reduce((a, r) => a + r.titles, 0);
    expect(titles).toBe(ex.nights.reduce((a, n) => a + n.champions.length, 0));
    for (const r of ex.nightRows) {
      expect(r.titles).toBeLessThanOrEqual(r.nights);
      expect(r.titleRate).toBeGreaterThanOrEqual(0);
      expect(r.titleRate).toBeLessThanOrEqual(100);
    }
  });

  it('Profil für jeden Spieler: keine NaN/Infinity, Prozente in [0, 100], konsistente Summen', () => {
    for (const p of snap.players) {
      const prof = playerProfile(prep, bundle, bundle.extras, p.id, snap.settings.bayesM, ach);
      expect(prof).not.toBeNull();
      if (!prof) continue;
      const bad = numbers(prof).filter(([, v]) => !Number.isFinite(v));
      expect(bad).toEqual([]);
      const t = prof.totals;
      expect(t.games).toBe(prof.games.length);
      expect(t.wizard + t.canasta).toBe(t.games);
      for (const v of [t.winRate, t.podiumRate, t.placement]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
      expect(t.ci.lo).toBeLessThanOrEqual(t.ci.hi + EPS);
      expect(prof.placeDist.reduce((a, d) => a + d.total, 0)).toBe(t.games);
      for (const d of prof.placeDist) expect(d.wizard + d.canasta).toBe(d.total);
      // Spielverlauf chronologisch, Plätze plausibel
      for (const g of prof.games) {
        expect(g.place).toBeGreaterThanOrEqual(1);
        expect(g.place).toBeLessThanOrEqual(g.sides);
        expect(g.placement).toBeGreaterThanOrEqual(0);
        expect(g.placement).toBeLessThanOrEqual(100);
        if (g.eloBefore !== null && g.eloAfter !== null) expect(g.eloDelta).toBeCloseTo(g.eloAfter - g.eloBefore, 6);
      }
      for (const r of prof.ranks) {
        expect(r.rank).toBeGreaterThanOrEqual(1);
        expect(r.rank).toBeLessThanOrEqual(r.of);
      }
      expect(prof.achievements.length).toBe(ACHIEVEMENTS.length);
      for (const a of prof.achievements) {
        expect(a.progress).toBeGreaterThanOrEqual(0);
        expect(a.progress).toBeLessThanOrEqual(1);
        expect(a.rarity).toBeGreaterThanOrEqual(0);
        expect(a.rarity).toBeLessThanOrEqual(100);
        if (a.unlocked) expect(a.progress).toBe(1);
      }
      if (prof.elo.wizard) {
        expect(prof.elo.wizard.peak).toBeGreaterThanOrEqual(prof.elo.wizard.now - EPS);
        expect(prof.elo.wizard.low).toBeLessThanOrEqual(prof.elo.wizard.now + EPS);
      }
    }
    expect(playerProfile(prep, bundle, bundle.extras, 'gibt-es-nicht', snap.settings.bayesM, ach)).toBeNull();
  });

  it('Erfolge: eindeutige Keys, Seltenheit = Anteil der Gruppe', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.key)).size).toBe(ACHIEVEMENTS.length);
    const active = [...ach.keys()];
    if (!active.length) return;
    for (const def of ACHIEVEMENTS) {
      const holders = active.filter((id) => ach.get(id)!.find((a) => a.key === def.key)?.unlocked).length;
      for (const id of active) {
        const a = ach.get(id)!.find((x) => x.key === def.key)!;
        expect(a.rarity).toBeCloseTo((holders / active.length) * 100, 6);
      }
    }
  });
});
