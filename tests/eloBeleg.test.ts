/**
 * Elo 3.0 sichtbar: Elo-Beleg (Posten summieren exakt zur Änderung), Elo-Quellen (Summe = Rating − Start),
 * Elo-Einsatz (Reihenfolge, Break-even, Nullsumme), Elo-Kurven (monoton) und Live-Hochrechnung.
 * Invarianten auf Demo- und Fuzz-Daten.
 */
import { BELEG_KEYS, eloBeleg, eloCurves, eloSources, eloStakes, liveElo, marginClass, typicalPairLuck } from '../src/analytics/eloBeleg';
import { trackResult, type EloTrack } from '../src/analytics/eloViews';
import { prepare } from '../src/analytics/prepare';
import { DEFAULT_SETTINGS, type CanastaGame, type DataSnapshot, type Game } from '../src/domain/types';
import { eloGame, eloParams, expectedSoft, learnFactor, RD0 } from '../src/engine/elo';
import { generateDemo } from '../src/engine/demo';
import { generateFuzzData } from '../src/selftest/fuzz';

const NOW = Date.UTC(2026, 11, 6, 18);
const TRACKS: EloTrack[] = ['wizard', 'canasta', 'combo'];

const sidesOf = (g: Game): string[][] => (g.type === 'wizard' ? g.seats.map((p) => [p]) : (g as CanastaGame).config.sides);

describe('marginClass', () => {
  it('ordnet den Abstand relativ zur Glücks-Streuung ein', () => {
    expect(marginClass(0, 200)).toBe('gleichauf');
    expect(marginClass(40, 200)).toBe('knapp');
    expect(marginClass(-120, 200)).toBe('deutlich');
    expect(marginClass(250, 200)).toBe('klar');
    expect(marginClass(5, undefined)).toBe('Sieg');
    expect(marginClass(-5, undefined)).toBe('Niederlage');
  });
});

describe.each([
  ['demo', { ...generateDemo(20261206, NOW), settings: { ...DEFAULT_SETTINGS, demoActive: true } }],
  ['fuzz-7', generateFuzzData(7, 60, 40)],
  ['fuzz-99', generateFuzzData(99, 40, 60)],
] as [string, DataSnapshot][])('Elo 3.0 sichtbar: %s', (_label, snap) => {
  const prep = prepare(snap);
  const finished = snap.games.filter((g) => g.status === 'finished');

  it('Elo-Beleg: Posten ergeben exakt die Änderung, Grundänderung je Partie Nullsumme, Partner nur im Team', () => {
    let checked = 0;
    for (const g of finished) {
      for (const combo of [false, true]) {
        const res = combo ? prep.eloCombo : g.type === 'wizard' ? prep.eloWizard : prep.eloCanasta;
        const pg = res.perGame.get(g.id);
        if (!pg) continue;
        let sum = 0;
        for (const pid of g.seats) {
          const v = eloBeleg(prep, g, pid, combo);
          expect(v).not.toBeNull();
          const lineSum = v!.lines.reduce((a, l) => a + l.value, 0);
          expect(Math.abs(lineSum - v!.delta)).toBeLessThan(1e-9);
          expect(Math.abs(v!.after - v!.before - v!.delta)).toBeLessThan(1e-9);
          for (const l of v!.lines) expect(Number.isFinite(l.value)).toBe(true);
          const team = sidesOf(g).some((s) => s.length > 1 && s.includes(pid));
          expect(v!.lines.some((l) => l.key === 'partner')).toBe(team);
          // Beiträge je Gegner summieren zur Änderung
          expect(Math.abs(v!.pairs.reduce((a, x) => a + x.contrib, 0) - v!.delta)).toBeLessThan(1e-9);
          // Einspielphase: λ ∈ [1, 3], Posten nur bei λ > 1, Änderung = λ · Grundänderung
          expect(v!.lambda).toBeGreaterThanOrEqual(1);
          expect(v!.lambda).toBeLessThanOrEqual(3 + 1e-12);
          expect(v!.lines.some((l) => l.key === 'boost')).toBe(v!.lambda > 1 + 1e-9);
          expect(Math.abs(v!.delta - v!.lambda * v!.base)).toBeLessThan(1e-9);
          sum += v!.base;
          checked++;
        }
        expect(Math.abs(sum)).toBeLessThan(1e-9);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('Elo-Quellen: Summe der Posten = Σ Änderungen = Rating − Start', () => {
    for (const t of TRACKS) {
      const res = trackResult(prep, t);
      for (const [pid] of res.history) {
        const s = eloSources(res, pid)!;
        const parts = BELEG_KEYS.reduce((a, k) => a + s.sums[k], 0);
        expect(Math.abs(parts - s.total)).toBeLessThan(1e-6);
        expect(Math.abs(s.total - ((res.ratings.get(pid) ?? prep.eloStart) - prep.eloStart))).toBeLessThan(1e-6);
        expect(s.games).toBe(res.history.get(pid)!.length);
        if (!s.teamGames) {
          expect(Math.abs(s.sums.partner)).toBeLessThan(1e-12);
          expect(Math.abs(s.sums.shareAdj)).toBeLessThan(1e-12);
        }
      }
    }
  });

  it('Elo-Einsatz: klar > knapp > knapp verloren > klar verloren, Break-even ergibt ±0, Nullsumme', () => {
    const ids = [...prep.eloCombo.history.keys()];
    if (ids.length < 4) return;
    const setups = [
      { track: 'canasta' as const, sides: [[ids[0]!, ids[2]!], [ids[1]!, ids[3]!]], setup: { game: 'canasta' as const, target: 5000 } },
      { track: 'combo' as const, sides: [[ids[0]!], [ids[1]!]], setup: { game: 'canasta' as const, target: 3000 } },
      { track: 'wizard' as const, sides: ids.slice(0, 4).map((x) => [x]), setup: { game: 'wizard' as const, rounds: 15 } },
    ];
    for (const { track, sides, setup } of setups) {
      const st = eloStakes(prep, track, sides, setup, NOW)!;
      expect(st).not.toBeNull();
      expect(st.luck).toBeGreaterThan(0);
      expect(st.marginClear).toBeGreaterThan(st.marginClose);
      expect(Math.abs(st.luck - typicalPairLuck(prep, setup, sides.length))).toBeLessThan(1e-9);
      for (const r of st.rows)
        for (const m of r.members) {
          expect(m.winClear).toBeGreaterThan(m.winClose);
          expect(m.winClose).toBeGreaterThan(m.lossClose);
          expect(m.lossClose).toBeGreaterThan(m.lossClear);
        }
      if (sides.length === 2) {
        const res = trackResult(prep, track);
        const R = st.rows.map((r) => r.members.reduce((a, m) => a + m.r, 0) / r.members.length);
        const E0 = expectedSoft(R[0]!, R[1]!);
        // Favorit (E > ½) braucht Vorsprung, Außenseiter gewinnt schon bei knapper Niederlage
        if (E0 > 0.5 + 1e-9) expect(st.rows[0]!.breakEven!).toBeGreaterThan(0);
        if (E0 < 0.5 - 1e-9) expect(st.rows[0]!.breakEven!).toBeLessThan(0);
        expect(Math.abs(st.rows[0]!.breakEven! + st.rows[1]!.breakEven!)).toBeLessThan(1e-6);
        const states = st.rows.map((r) => r.members.map((m) => ({ r: m.r, rd: m.rd })));
        const at = eloGame(states, [st.rows[0]!.breakEven!, 0], res.params, st.luck);
        // (Φ⁻¹ ist auf ~1e-9 genau; der Lernfaktor λ ≤ 3 vergrößert den Rest höchstens dreifach)
        for (const side of at) for (const x of side) expect(Math.abs(x.delta)).toBeLessThan(5e-6);
        // Grundänderung (ohne Einspielphase) ist im knappen Sieg-Szenario eine Nullsumme
        const sumWin = st.rows[0]!.members.reduce((a, m) => a + m.winClose, 0) / st.rows[0]!.lambda + st.rows[1]!.members.reduce((a, m) => a + m.lossClose, 0) / st.rows[1]!.lambda;
        expect(Math.abs(sumWin)).toBeLessThan(1e-6);
      }
    }
  });

  it('Elo-Kurve: steigt mit dem eigenen Vorsprung (Gegenseite fällt)', () => {
    const ids = [...prep.eloCombo.history.keys()];
    if (ids.length < 4) return;
    const xs = Array.from({ length: 21 }, (_, i) => -2000 + i * 200);
    const two = eloCurves(prep, 'canasta', [[ids[0]!, ids[2]!], [ids[1]!, ids[3]!]], xs, 2200, NOW);
    for (const c of two)
      for (let i = 1; i < xs.length; i++) {
        if (c.sideIdx === 0) expect(c.values[i]!).toBeGreaterThan(c.values[i - 1]!);
        else expect(c.values[i]!).toBeLessThan(c.values[i - 1]!);
      }
    const multi = eloCurves(prep, 'wizard', ids.slice(0, 4).map((x) => [x]), xs.map((x) => x / 10), 220, NOW);
    for (const c of multi) for (let i = 1; i < xs.length; i++) expect(c.values[i]!).toBeGreaterThan(c.values[i - 1]!);
  });

  it('Live-Hochrechnung: Grundänderung Nullsumme, null ohne gespielte Runde oder bei falscher Länge', () => {
    const open = snap.games.find((g) => g.type === 'wizard') ?? snap.games[0]!;
    const sides = sidesOf(open);
    const totals = sides.map((_, i) => 100 - i * 30);
    expect(liveElo(prep, open, totals, 0, NOW)).toBeNull();
    expect(liveElo(prep, open, totals.slice(1), 3, NOW)).toBeNull();
    const rows = liveElo(prep, open, totals, 3, NOW)!;
    expect(rows).not.toBeNull();
    const all = rows.flatMap((r) => r.deltas);
    const baseSum = rows.reduce((a, r) => a + r.deltas.reduce((x, y) => x + y, 0) / r.lambda, 0);
    expect(Math.abs(baseSum)).toBeLessThan(1e-9);
    for (const d of all) expect(Number.isFinite(d)).toBe(true);
    // Gleicher Stand nach mehr Runden → größere Glücks-Streuung → der Vorsprung zählt weniger
    // (Abstand zur reinen Erwartung bei Gleichstand schrumpft)
    const base = liveElo(prep, open, totals.map(() => 0), 3, NOW)!;
    const later = liveElo(prep, open, totals, open.type === 'wizard' ? 10 : 8, NOW)!;
    const lead = (r: typeof rows) => r[0]!.deltas[0]! - base[0]!.deltas[0]!;
    expect(lead(rows)).toBeGreaterThan(0);
    expect(lead(later)).toBeGreaterThan(0);
    expect(lead(later)).toBeLessThan(lead(rows));
  });
});

describe('Elo-Einspielphase', () => {
  const p = eloParams(32, 1500);
  it('Lernfaktor: neu ×3, eingespielt ×1, monoton, begrenzt, abschaltbar', () => {
    expect(learnFactor(RD0, p)).toBeCloseTo(3, 12);
    expect(learnFactor(p.rdMin, p)).toBe(1);
    expect(learnFactor(10, p)).toBe(1);
    expect(learnFactor(500, p)).toBeCloseTo(3, 12);
    let last = 0;
    for (let rd = p.rdMin; rd <= RD0; rd += 5) {
      const l = learnFactor(rd, p);
      expect(l).toBeGreaterThanOrEqual(last);
      last = l;
    }
    expect(learnFactor(RD0, eloParams(32, 1500, false))).toBe(1);
  });
  it('Neuling bewegt sich stärker, Eingespielte nicht stärker als sonst', () => {
    const off = eloParams(32, 1500, false);
    const st = [[{ r: 1500, rd: RD0 }], [{ r: 1500, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }]];
    const on3 = eloGame(st, [300, 200, 100], p, 200);
    const off3 = eloGame(st, [300, 200, 100], off, 200);
    expect(on3[0]![0]!.delta).toBeCloseTo(3 * off3[0]![0]!.delta, 10);
    expect(on3[1]![0]!.delta).toBeCloseTo(off3[1]![0]!.delta, 12);
    expect(on3[2]![0]!.delta).toBeCloseTo(off3[2]![0]!.delta, 12);
    // Alle gleich neu ⇒ gleicher Faktor ⇒ wieder exakte Nullsumme
    const fresh = eloGame([0, 1, 2].map(() => [{ r: 1500, rd: RD0 }]), [300, 200, 100], p, 200);
    expect(Math.abs(fresh.flat().reduce((a, x) => a + x.delta, 0))).toBeLessThan(1e-12);
    // Canasta-Team: Faktor aus der Team-Unsicherheit √(Ø σ²), beide Partner mit demselben λ
    const team = eloGame([[{ r: 1500, rd: RD0 }, { r: 1500, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }, { r: 1500, rd: p.rdMin }]], [3000, 2000], p, 2000);
    const sd = Math.sqrt((RD0 * RD0 + p.rdMin * p.rdMin) / 2);
    expect(team[0]![0]!.parts.lambda).toBeCloseTo(learnFactor(sd, p), 12);
    expect(team[0]![1]!.parts.lambda).toBe(team[0]![0]!.parts.lambda);
    expect(team[1]![0]!.parts.lambda).toBe(1);
  });
  it('Einstellung aus ⇒ überall λ = 1 und exakte Nullsumme je Partie', () => {
    const snap = generateFuzzData(7, 60, 40);
    const prep = prepare({ ...snap, settings: { ...snap.settings, eloBoost: false } });
    for (const res of [prep.eloWizard, prep.eloCanasta, prep.eloCombo]) {
      for (const [, sum] of res.gameSums) expect(Math.abs(sum)).toBeLessThan(1e-9);
      for (const [, h] of res.history) for (const e of h) expect(e.parts.lambda).toBe(1);
    }
    // eingeschaltet (Standard): erste Partien zählen mehr
    const on = prepare(snap);
    const firsts = [...on.eloWizard.history.values()].map((h) => h[0]!.parts.lambda);
    expect(Math.max(...firsts)).toBeGreaterThan(2.5);
  });
});
