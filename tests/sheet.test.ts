/** Partie vom Zettel nachtragen: Stiche aus Ansagen und Punkten zurückrechnen, dazu Wolke und Bombe in den Statistiken. */
import { describe, expect, it } from 'vitest';
import { prepare } from '../src/analytics/prepare';
import { bombEffect, wizardSpecial } from '../src/analytics/wizardSpecial';
import { DEFAULT_SETTINGS, type WizardGame, type WizardRound } from '../src/domain/types';
import { sheetCandidates, sheetOptions, sheetRound, solveSheetRound, type SheetEntry } from '../src/engine/sheet';
import { rng, sum } from '../src/engine/stats';
import { deriveWizard, maxRounds, roundCloud, validateWizardRound, wizardScore } from '../src/engine/wizard';
import { wizGame } from '../src/selftest/unit';
import { appendRound } from '../src/store/transitions';

/** Echter Zettel, 12 Runden zu fünft: je Spieler (Punkte der Runde, notierte Ansage) */
const SHEET = [
  '(20,0)(20,0)(30,1)(20,0)(20,0)',
  '(-10,1)(20,0)(30,1)(-10,1)(-10,0)',
  '(30,1)(20,0)(20,0)(-10,2)(30,1)',
  '(30,0)(40,2)(-10,0)(20,0)(20,0)',
  '(-20,1)(20,0)(20,0)(-20,2)(30,1)',
  '(30,1)(-10,1)(30,1)(40,2)(20,0)',
  '(40,1)(-10,1)(40,2)(20,0)(40,2)',
  '(-10,2)(40,2)(-20,3)(-10,1)(40,2)',
  '(-10,3)(40,2)(20,0)(30,1)(30,2)',
  '(-10,1)(30,1)(-10,3)(-30,5)(-10,1)',
  '(30,1)(40,3)(60,4)(-10,2)(40,2)',
  '(-10,3)(60,3)(-20,2)(-10,3)(50,3)',
].map((l): SheetEntry[] => [...l.matchAll(/\((-?\d+),(\d+)\)/g)].map((m) => ({ points: Number(m[1]), bid: Number(m[2]) })));

const pts = (r: Pick<WizardRound, 'bids' | 'tricks'>) => r.bids.map((b, s) => wizardScore(b, r.tricks[s]!));

describe('Stiche vom Zettel', () => {
  it('der echte Zettel: jede Runde hat eine Erklärung, zehn genau eine', () => {
    const res = SHEET.map((e, i) => solveSheetRound(e, i + 1));
    expect(res.every((r) => r.problem === null)).toBe(true);
    expect(res.map((r) => r.solutions.length)).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 1, 3, 1, 1]);
    expect(res.map((r) => r.solutions[0]!.tricks.join(''))).toEqual(['00100', '00101', '10011', '12100', '30001', '12120', '20202', '12122', '42011', '21222', '12412', '24023']);
    expect(res.flatMap((r, i) => (r.solutions[0]!.bomb ? [i + 1] : []))).toEqual([5, 7, 9, 10, 11, 12]);
    expect(res.flatMap((r, i) => r.solutions[0]!.cloud.flatMap((c, s) => (c ? [`${i + 1}/${s}/${c}`] : [])))).toEqual(['4/0/1', '7/0/1', '9/4/-1', '11/1/-1', '12/1/1']);
  });

  it('Endstand und alle Rundenpunkte wie notiert', () => {
    let g: WizardGame = { ...wizGame(['a', 'b', 'c', 'd', 'e'], [], { rounds: 12, noEvenBids: true }), status: 'active', finishedAt: null, fromSheet: true, playedAt: 5 };
    SHEET.forEach((e, i) => {
      const { solutions } = solveSheetRound(e, i + 1);
      const res = appendRound(g, sheetRound(solutions[0]!, solutions.length > 1));
      if ('errors' in res) throw new Error(res.errors.join());
      expect(res.finished).toBe(i === 11);
      g = res.game;
      expect(pts(g.rounds[i]!)).toEqual(e.map((x) => x.points));
    });
    expect(deriveWizard(g).totals).toEqual([110, 310, 190, 30, 300]);
    expect(g.rounds.flatMap((r, i) => (r.estimated ? [i + 1] : []))).toEqual([8, 10]);
    expect(appendRound(g, g.rounds[0]!)).toEqual({ errors: ['Alle Runden sind schon eingetragen'] });
  });

  it('jede Lösung erfüllt die Regeln und ergibt genau die notierten Punkte', () => {
    SHEET.forEach((e, i) => {
      for (const s of solveSheetRound(e, i + 1).solutions) {
        const rd = sheetRound(s, false);
        expect(validateWizardRound(rd, i + 1, e.length).ok).toBe(true);
        expect(pts(rd)).toEqual(e.map((x) => x.points));
        expect(s.bids.map((b, k) => b - s.cloud[k]!)).toEqual(e.map((x) => x.bid));
        expect(sum(s.tricks)).toBe(i + 1 - (s.bomb ? 1 : 0));
        expect(s.cloud.filter((c) => c !== 0).length).toBeLessThanOrEqual(1);
      }
    });
  });

  it('Zufallsrunden: die wahre Verteilung ist unter den Lösungen (ohne Wolke immer)', () => {
    const r = rng(20261225);
    const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    let single = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) {
      const n = int(3, 6);
      const k = int(1, maxRounds(n));
      const bomb = r() < 0.3 && k > 0;
      const tricks = new Array<number>(n).fill(0);
      for (let t = 0; t < k - (bomb ? 1 : 0); t++) tricks[int(0, n - 1)]!++;
      const bids = tricks.map((t) => (r() < 0.6 ? t : Math.max(0, Math.min(k, t + int(-2, 2)))));
      const seat = r() < 0.2 ? int(0, n - 1) : -1;
      const c = seat >= 0 ? (r() < 0.5 ? 1 : -1) : 0;
      const said = bids.map((b, s) => (s === seat && b - c >= 0 && b - c <= k ? b - c : b));
      const clouded = said.some((b, s) => b !== bids[s]);
      const entries = said.map((bid, s) => ({ bid, points: wizardScore(bids[s]!, tricks[s]!) }));
      const { solutions, problem } = solveSheetRound(entries, k);
      expect(problem).toBeNull();
      const hit = solutions.some((s) => s.tricks.join() === tricks.join() && s.bids.join() === bids.join());
      // Mit Wolke darf eine Erklärung ohne Wolke Vorrang haben, ohne Wolke muss die Wahrheit dabei sein
      if (!clouded) expect(hit).toBe(true);
      if (solutions.length === 1) single++;
      for (const s of solutions) expect(s.bids.map((b, j) => wizardScore(b, s.tricks[j]!))).toEqual(entries.map((e) => e.points));
    }
    expect(single / N).toBeGreaterThan(0.4);
  });
});

describe('Schreibfehler auf dem Zettel', () => {
  const e = (...xs: [number, number][]): SheetEntry[] => xs.map(([bid, points]) => ({ bid, points }));
  it('unmögliche Punkte nennen den Spieler', () => {
    expect(solveSheetRound(e([1, 60], [0, 20], [1, 30]), 3).problem).toEqual({ kind: 'points', seat: 0 });
    expect(solveSheetRound(e([0, 20], [1, 35], [1, 30]), 3).problem).toEqual({ kind: 'points', seat: 1 });
    expect(solveSheetRound(e([0, 20], [4, 60], [1, 30]), 3).problem).toEqual({ kind: 'points', seat: 1 });
  });
  it('mehr als eine Wolke', () => {
    expect(solveSheetRound(e([1, 40], [2, 30], [0, 20]), 3).problem).toEqual({ kind: 'clouds', seats: [0, 1] });
  });
  it('Summe zu groß, zu klein oder nie passend', () => {
    expect(solveSheetRound(e([1, 30], [1, 30], [0, 20]), 1).problem).toEqual({ kind: 'sum', min: 2, max: 2 });
    expect(solveSheetRound(e([0, 20], [0, 20], [0, 20]), 5).problem).toMatchObject({ kind: 'sum', max: 0 });
    // Nur EINE Wolke kann die Summe senken: 1 + 1 + 2 = 4, mit Wolke mindestens 3
    expect(solveSheetRound(e([0, -10], [0, -10], [0, -20]), 2).problem).toMatchObject({ kind: 'sum', min: 3 });
    // 0 Stiche, 1 Stich (Wolke) und 2 angesagt, um 2 daneben → 0 oder 4: zusammen 1 oder 5, nie 4 oder 3
    expect(solveSheetRound(e([0, 20], [0, 30], [2, -20]), 4).problem).toEqual({ kind: 'gap' });
  });
  it('Kandidaten und Auswahl passen zusammen', () => {
    for (const k of [1, 2, 5, 12, 20])
      for (let bid = 0; bid <= k; bid++) {
        const opts = sheetOptions(bid, k);
        expect(new Set(opts.map((o) => `${o.kind}${o.points}`)).size).toBe(opts.length);
        for (const o of opts) expect(sheetCandidates({ bid, points: o.points }, k).length).toBeGreaterThan(0);
      }
  });
});

describe('Wolke & Bombe in den Statistiken', () => {
  const player = (id: string) => ({ id, name: id, initials: id, color: '#338CED', createdAt: 1 });
  const g: WizardGame = {
    ...wizGame(['a', 'b', 'c'], [], { rounds: 6 }),
    rounds: [
      { bids: [1, 0, 0], tricks: [1, 0, 0], trump: null, cloud: [1, 0, 0] }, // a: 0 → 1, 1 Stich: Treffer dank Wolke
      { bids: [1, 1, 0], tricks: [1, 0, 0], trump: null, cloud: [0, 1, 0] }, // Bombe; b: 0 → 1, 0 Stiche: Treffer verpasst
      { bids: [1, 1, 1], tricks: [1, 0, 2], trump: null, cloud: [0, 0, -1] }, // c: 2 → 1, 2 Stiche: Treffer verpasst
      { bids: [1, 1, 1], tricks: [1, 1, 0], trump: null }, // zwei Stiche fehlen
      { bids: [2, 1, 2], tricks: [2, 1, 2], trump: null },
      { bids: [2, 1, 2], tricks: [2, 1, 2], trump: null }, // Bombe
    ],
  };
  const prep = prepare({ players: ['a', 'b', 'c'].map(player), sessions: [], games: [g], settings: DEFAULT_SETTINGS });
  const s = wizardSpecial(prep.wizard);

  it('zählt Bomben, auffällige Runden und jede Wolke mit ihrer Wirkung', () => {
    expect([s.rounds, s.bombs]).toEqual([6, 3]);
    expect(s.odd.map((o) => [o.r, o.missing])).toEqual([[3, 2]]);
    expect(s.byPhase.map((p) => p.bombs)).toEqual([1, 1, 1]);
    expect(s.events.map((e) => [e.playerId, e.said, e.bid, e.effect, e.points])).toEqual([
      ['a', 0, 1, 'saved', 40],
      ['b', 0, 1, 'spoiled', -30],
      ['c', 2, 1, 'spoiled', -50],
    ]);
    expect(s.cloud).toEqual({ n: 3, up: 2, down: 1, saved: 1, spoiled: 2, points: -40 });
    expect(sum(s.players.map((p) => p.cloud.points))).toBe(s.cloud.points);
  });

  it('roundCloud: fehlt oder nur Nullen → null', () => {
    expect(roundCloud({ cloud: [0, 0, 0] }, 3)).toBeNull();
    expect(roundCloud({}, 3)).toBeNull();
    expect(roundCloud({ cloud: [0, 1, 0] }, 3)).toEqual([0, 1, 0]);
  });

  it('Bombe mit gegen ohne: verglichen wird nur innerhalb derselben Phase', () => {
    const z = { n: 0, hits: 0 };
    // Ohne Bereinigung sähe es nach −30 pp aus, je Phase ist die Quote mit und ohne Bombe aber gleich
    const strata = {
      early: { with: { n: 10, hits: 8 }, without: { n: 90, hits: 72 } },
      mid: { with: z, without: { n: 50, hits: 30 } },
      late: { with: { n: 90, hits: 36 }, without: { n: 10, hits: 4 } },
    };
    const x = bombEffect(strata);
    expect(x.delta).toBeCloseTo(0, 9);
    expect(x.band).toBeGreaterThan(5);
    expect(x.with).toEqual({ n: 100, hits: 44 });
    const none = bombEffect({ early: { with: z, without: { n: 5, hits: 2 } }, mid: { with: z, without: z }, late: { with: z, without: z } });
    expect([none.delta, none.band]).toEqual([null, 0]);
  });
});
