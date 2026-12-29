/** Zufallsspannen, Form, Kürzel und Textbausteine: Regeln, nach denen die App etwas „mehr als Zufall“ nennt. */
import { describe, expect, it } from 'vitest';
import type { Participation } from '../src/analytics/crossAnalytics';
import { FORM_DELTA, FORM_MIN, FORM_START, formCurves, performanceOf } from '../src/analytics/crossAnalytics';
import { CURVE_MIN_NIGHTS, curveIsReal, curveLabel, momentumAndCurve, pooledSd } from '../src/analytics/crossExtras';
import { count, namedByDate, nightDay, seasonName, sessionLine, sessionName } from '../src/analytics/format';
import { prepare } from '../src/analytics/prepare';
import { wizardAnalytics } from '../src/analytics/wizardAnalytics';
import { initialOptions, suggestInitials, withDistinctInitials } from '../src/domain/initials';
import { DEFAULT_SETTINGS, type Player, type WizardGame } from '../src/domain/types';
import { rateDiffBand, rng, standardizedDiff } from '../src/engine/stats';
import { wizGame } from '../src/selftest/unit';

const part = (over: Partial<Participation>): Participation => ({ playerId: 'a', gameId: 'g', type: 'wizard', t: 0, placement: 50, win: 0, rank: 2, n: 4, ...over }) as Participation;
const P = (id: string, initials: string, name = id): Player => ({ id, name, initials, color: '#338CED', createdAt: 1 });

describe('Zufallsspanne einer Quoten-Differenz', () => {
  it('Formel: je Gruppe ein Erfolg und ein Misserfolg dazu, geteilt durch das echte n', () => {
    const p1 = 3 / 7;
    const p2 = 4 / 12;
    expect(rateDiffBand(40, 5, 30, 10)).toBeCloseTo(1.96 * Math.sqrt((p1 * (1 - p1)) / 5 + (p2 * (1 - p2)) / 10) * 100, 9);
    expect(Math.round(rateDiffBand(40, 5, 30, 10))).toBe(52);
  });

  it('schrumpft mit wachsender Stichprobe und bleibt bei 0 %, 100 % und n = 0 endlich', () => {
    const ratio = rateDiffBand(50, 20, 50, 20) / rateDiffBand(50, 80, 50, 80);
    expect(ratio).toBeCloseTo(2, 1);
    expect(rateDiffBand(0, 8, 100, 8)).toBeGreaterThan(0);
    expect(Number.isFinite(rateDiffBand(0, 0, 100, 0))).toBe(true);
  });

  it('bei gleicher Trefferchance schlägt sie selten fehl (Ziel 5 %)', () => {
    const r = rng(7);
    const draw = (n: number, p: number) => Array.from({ length: n }, () => (r() < p ? 1 : 0) as number).reduce((a, b) => a + b, 0);
    for (const [n1, n2, p] of [
      [6, 14, 0.5],
      [15, 40, 0.6],
      [30, 200, 0.35],
    ] as const) {
      let alarm = 0;
      const N = 6000;
      for (let i = 0; i < N; i++) {
        const x = (draw(n1, p) / n1) * 100;
        const y = (draw(n2, p) / n2) * 100;
        if (Math.abs(x - y) > rateDiffBand(x, n1, y, n2)) alarm++;
      }
      expect(alarm / N).toBeLessThan(0.08);
    }
  });
});

describe('Vergleich unter gleichen Bedingungen (standardizedDiff)', () => {
  it('nimmt die andere Schwierigkeit heraus', () => {
    // a spielt fast nur schwere Runden; je Schicht sind beide gleich gut
    const x = standardizedDiff([
      { a: { n: 10, hits: 8 }, b: { n: 100, hits: 80 } },
      { a: { n: 90, hits: 36 }, b: { n: 10, hits: 4 } },
    ])!;
    expect(x.n).toBe(100);
    expect(x.rate).toBeCloseTo(44, 9);
    expect(x.ref).toBeCloseTo(44, 9);
    expect(x.delta).toBeCloseTo(0, 9);
    expect(x.band).toBeGreaterThan(0);
  });

  it('Schichten ohne Vergleich zählen nicht, ganz ohne Vergleich gibt es keinen Wert', () => {
    const x = standardizedDiff([
      { a: { n: 4, hits: 4 }, b: { n: 0, hits: 0 } },
      { a: { n: 4, hits: 1 }, b: { n: 8, hits: 4 } },
    ])!;
    expect([x.n, x.rate, x.ref, x.delta]).toEqual([4, 25, 50, -25]);
    expect(standardizedDiff([{ a: { n: 4, hits: 4 }, b: { n: 0, hits: 0 } }])).toBeNull();
    expect(standardizedDiff([])).toBeNull();
  });

  it('Geber-Fluch und Tilt: nur vergleichbare Runden, ohne Vergleich neutral', () => {
    const miss = { bids: [2, 0, 0], tricks: [0, 1, 1] };
    const games: WizardGame[] = [
      wizGame(['a', 'b', 'c'], [{ bids: [1, 0, 0], tricks: [1, 0, 0] }, miss, { bids: [1, 1, 0], tricks: [1, 1, 1] }, { bids: [1, 1, 1], tricks: [2, 1, 1] }], { rounds: 4 }, 'w1', 1),
      wizGame(['a', 'b', 'c'], [{ bids: [0, 1, 0], tricks: [0, 1, 0] }], { rounds: 20 }, 'w2', 2),
    ];
    const prep = prepare({ players: ['a', 'b', 'c'].map((x) => P(x, x)), sessions: [], games, settings: DEFAULT_SETTINGS });
    const res = wizardAnalytics(prep, prep.wizard, 10);
    for (const s of res.players.values())
      for (const x of [s.dealerCurse, s.tilt]) {
        expect(x.n).toBeLessThanOrEqual(x.test.n);
        if (!x.n) expect([x.delta, x.band, x.rate, x.ref]).toEqual([0, 0, 0, 0]);
        else expect(x.delta).toBeCloseTo(x.rate - x.ref, 9);
      }
  });
});

describe('Abend-Verlauf', () => {
  it('gemeinsame Streuung: Vorwissen bei wenigen Daten, sonst die gemessene', () => {
    expect(pooledSd([])).toBe(37);
    expect(pooledSd([[50]])).toBe(37);
    const many = Array.from({ length: 40 }, (_, i) => [50 + (i % 2 ? 10 : -10), 50 + (i % 2 ? -10 : 10)]);
    expect(pooledSd(many)).toBeGreaterThan(14);
    expect(pooledSd(many)).toBeLessThan(20);
  });

  it('ein Abend allein ist nie ein Trend, darüber entscheidet die Zufallsspanne', () => {
    expect(curveLabel({ slope: 30, band: 5, nights: 1 })).toBe('erst ein Abend');
    expect(curveIsReal({ slope: 30, band: 5, nights: CURVE_MIN_NIGHTS - 1 })).toBe(false);
    expect(curveLabel({ slope: 30, band: 5, nights: 2 })).toBe('Spätzünder');
    expect(curveLabel({ slope: -30, band: 5, nights: 2 })).toBe('Frühstarter');
    expect(curveLabel({ slope: 4, band: 5, nights: 9 })).toBe('kein klarer Trend');
  });

  it('zählt Abende mit mindestens zwei Partien und schätzt eine endliche Spanne', () => {
    const night: Record<string, string> = { g1: 'X', g2: 'X', g3: 'Y', g4: 'Y', g5: 'Z' };
    const ps = ['g1', 'g2', 'g3', 'g4', 'g5'].map((gameId, i) => part({ gameId, t: i, placement: [0, 100, 0, 100, 50][i]!, win: i % 2 }));
    const c = momentumAndCurve(ps, (p) => night[p.gameId]!).curve[0]!;
    expect([c.n, c.nights, c.slope]).toEqual([4, 2, 100]);
    expect(c.band).toBeGreaterThan(0);
    expect(c.band).toBeCloseTo((1.96 * pooledSd([[0, 100, 0, 100]])) / Math.sqrt(1), 9);
  });
});

describe('Form (heiß / kalt)', () => {
  /** Leistungen 0–100 der Reihe nach → Formzeile */
  const run = (perfs: number[]) => formCurves(perfs.map((placement, i) => part({ gameId: `g${i}`, t: i, placement })), (p) => p.placement)[0]!;

  it('beginnt in der Mitte und geht mit jeder Partie ein Viertel des Weges zur Leistung', () => {
    const f = run([90, 44]);
    expect(f.curve.map((c) => c.value)).toEqual([50, 60, 56]);
    expect(f.curve[0]).toEqual({ gameId: null, t: null, value: FORM_START, perf: null });
    expect(f.curve.map((c) => c.perf)).toEqual([null, 90, 44]);
    expect([f.n, f.now, f.delta]).toEqual([2, 56, 6]);
  });
  it('springt auch nach einer extremen ersten Partie nicht auf 0 oder 100', () => {
    expect(run([0]).curve.map((c) => c.value)).toEqual([50, 37.5]);
    expect(run([100]).curve.map((c) => c.value)).toEqual([50, 62.5]);
    const wild = run([100, 0, 100, 0, 100, 0, 0, 0, 100, 100]);
    for (const c of wild.curve) expect(c.value > 0 && c.value < 100).toBe(true);
  });
  it('Status erst ab der Mindestzahl an Partien', () => {
    const few = run([100, 100]);
    expect(few.n).toBeLessThan(FORM_MIN);
    expect([few.ready, few.status]).toEqual([false, 'neutral']);
    expect(few.delta).toBeGreaterThan(FORM_DELTA);
    expect(run([100, 100, 100]).status).toBe('hot');
  });
  it('Topform ab +15, Formtief ab −15, dazwischen stabil', () => {
    expect(run([100, 100, 65]).status).toBe('hot');
    expect(run([0, 0, 35]).status).toBe('cold');
    const calm = run([70, 40, 60, 45, 55]);
    expect(Math.abs(calm.delta)).toBeLessThan(FORM_DELTA);
    expect(calm.status).toBe('neutral');
  });
  it('Leistung = Ergebnis minus Elo-Erwartung, 50 heißt: genau wie erwartet', () => {
    const g = wizGame(['a', 'b', 'c'], [{ bids: [1, 0, 0], tricks: [1, 0, 0] }, { bids: [2, 0, 0], tricks: [2, 0, 0] }, { bids: [3, 0, 1], tricks: [3, 0, 0] }], {}, 'g1', 1000);
    const prep = prepare({ players: [P('a', 'A'), P('b', 'B'), P('c', 'C')], sessions: [], games: [g], settings: DEFAULT_SETTINGS });
    const of = (id: string) => performanceOf(prep, part({ playerId: id, gameId: 'g1' }));
    const e = prep.eloCombo.perGame.get('g1')!.get('a')!;
    expect(of('a')).toBeCloseTo(50 + 100 * (e.score - e.exp), 9);
    expect(of('a')).toBeGreaterThan(50);
    expect(of('a') + of('b') + of('c')).toBeCloseTo(150, 6);
    expect(performanceOf(prep, part({ playerId: 'zz', gameId: 'g1' }))).toBe(50);
  });
});

describe('Kürzel', () => {
  it('Vorschläge aus dem Namen, vergebene werden gemieden', () => {
    expect(initialOptions('Tom Berg')[0]).toBe('TB');
    expect(suggestInitials('Tom Berg', ['tb'])).toBe('TOB');
    expect(suggestInitials('Lia')).toBe('LI');
    expect(suggestInitials('')).toBe('??');
    expect(initialOptions('Öl').every((o) => o === o.toLocaleUpperCase('de-DE'))).toBe(true);
  });
  it('doppelte Kürzel bekommen in der Anzeige eigene, gespeicherte bleiben', () => {
    const ps = [P('1', 'LI', 'Lina'), P('2', 'LI', 'Lisa'), P('3', 'TB', 'Tom Berg')];
    const shown = withDistinctInitials(ps);
    expect(new Set(shown.map((p) => p.initials)).size).toBe(3);
    expect(shown[2]).toBe(ps[2]);
    expect(ps.map((p) => p.initials)).toEqual(['LI', 'LI', 'TB']);
    const unique = [P('1', 'A'), P('2', 'B')];
    expect(withDistinctInitials(unique)).toBe(unique);
  });
  it('auch bei vielen gleichen Namen eindeutig', () => {
    const shown = withDistinctInitials(Array.from({ length: 7 }, (_, i) => P(String(i), 'AN', 'Anna')));
    expect(new Set(shown.map((p) => p.initials)).size).toBe(7);
  });
});

describe('Textbausteine', () => {
  it('Einzahl und Mehrzahl', () => {
    expect([count(1, 'Partie', 'Partien'), count(0, 'Partie', 'Partien'), count(1200, 'Runde', 'Runden')]).toEqual(['1 Partie', '0 Partien', '1.200 Runden']);
  });
  it('Spielabende: Datum steht nur einmal da', () => {
    expect(sessionName('Spielabend 25.12')).toBe('Spielabend 25.12.');
    expect(sessionName('Silvester')).toBe('Silvester');
    expect(namedByDate({ name: 'Spielabend 25.12', date: '2026-12-25' })).toBe(true);
    expect(sessionLine({ name: 'Spielabend 25.12.', date: '2026-12-25' })).toBe('Spielabend 25.12.26');
    expect(sessionLine({ name: 'Silvester', date: '2026-12-31' })).toBe('31.12.26 · Silvester');
    expect(nightDay('Spielabend 25.12.', '2026-12-25')).toBe('');
    expect(nightDay('Silvester', '2026-12-31')).toBe('31.12.26');
    expect([seasonName('2026'), seasonName('Saison 2')]).toEqual(['Saison 2026', 'Saison 2']);
  });
});
