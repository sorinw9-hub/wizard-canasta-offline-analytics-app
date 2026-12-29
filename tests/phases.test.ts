/** Spielphasen (Early-, Mid-, Lategame): Einteilung, Summen, Phasen-Score, Zufallsspanne, Erfolge und Rekorde. */
import { describe, expect, it } from 'vitest';
import { computeAnalytics } from '../src/analytics';
import { DEFAULT_FILTERS } from '../src/analytics/filters';
import { groupAchievements, playerProfile, profileFilters } from '../src/analytics/playerProfile';
import { prepare } from '../src/analytics/prepare';
import { buildReportCard } from '../src/analytics/report';
import { completePhases, GAME_PHASES, gamePhaseOf, gamePhases, luckScoreVar, PHASE_MIN_ROUNDS, phaseGapBand, phaseRanges, phaseScores, phaseSub, plannedRounds, wizardPhases } from '../src/analytics/wizardPhases';
import { DEFAULT_SETTINGS, type DataSnapshot, type WizardGame } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { exportCsv, MATCH_HEADER, ROUND_HEADER } from '../src/engine/io';
import { sum } from '../src/engine/stats';
import { deriveWizard } from '../src/engine/wizard';
import { findBadValues } from '../src/selftest/assert';
import { generateFuzzData } from '../src/selftest/fuzz';
import { wizGame } from '../src/selftest/unit';

const NOW = Date.UTC(2026, 11, 6);
const text = (R: number) => phaseRanges(R).map((p) => `${p.from}–${p.to}`).join(' · ');
const P = (id: string) => ({ id, name: id.toUpperCase(), initials: id.toUpperCase(), color: '#338CED', createdAt: 1 });
const snapOf = (games: WizardGame[], ids: string[]): DataSnapshot => ({ players: ids.map(P), sessions: [], games, settings: DEFAULT_SETTINGS });

describe('Einteilung in Drittel der geplanten Runden', () => {
  it('übliche Rundenzahlen', () => {
    expect(text(20)).toBe('1–7 · 8–13 · 14–20');
    expect(text(15)).toBe('1–5 · 6–10 · 11–15');
    expect(text(12)).toBe('1–4 · 5–8 · 9–12');
    expect(text(10)).toBe('1–3 · 4–7 · 8–10');
    expect(text(3)).toBe('1–1 · 2–2 · 3–3');
    expect(phaseRanges(PHASE_MIN_ROUNDS - 1)).toEqual([]);
  });

  it('lückenlos, in Reihenfolge und höchstens eine Runde Unterschied', () => {
    for (let R = PHASE_MIN_ROUNDS; R <= 20; R++) {
      const rs = phaseRanges(R);
      expect(rs.map((x) => x.phase)).toEqual([...GAME_PHASES]);
      expect(rs[0]!.from).toBe(1);
      expect(rs[2]!.to).toBe(R);
      expect(rs[1]!.from).toBe(rs[0]!.to + 1);
      expect(rs[2]!.from).toBe(rs[1]!.to + 1);
      const len = rs.map((x) => x.to - x.from + 1);
      expect(Math.max(...len) - Math.min(...len)).toBeLessThanOrEqual(1);
      for (let r = 0; r < R; r++) expect(rs.find((x) => x.phase === gamePhaseOf(r, R))!.from).toBeLessThanOrEqual(r + 1);
    }
  });

  it('vorzeitig beendet: die geplante Einteilung bleibt, das Lategame fehlt', () => {
    const done = Array.from({ length: 9 }, (_, r) => ({ bids: [0, 0, 0], tricks: [r + 1, 0, 0] }));
    const g = { ...wizGame(['a', 'b', 'c'], done, { rounds: 20 }), endedEarly: true };
    const ph = gamePhases(deriveWizard(g), plannedRounds(g));
    expect(ph.map((p) => [p.rounds, p.complete])).toEqual([
      [7, true],
      [2, false],
      [0, false],
    ]);
    expect(completePhases(deriveWizard(g), plannedRounds(g))).toBeNull();
  });
});

describe('Eine Partie in Phasen', () => {
  // 3 Runden = 3 Phasen; Punkte: a 30/−10/−20 · b 20/40/−10 · c 20/20/50
  const g = wizGame(
    ['a', 'b', 'c'],
    [
      { bids: [1, 0, 0], tricks: [1, 0, 0] },
      { bids: [1, 2, 0], tricks: [0, 2, 0] },
      { bids: [2, 1, 3], tricks: [0, 0, 3] },
    ],
    { rounds: 3 },
  );
  const d = deriveWizard(g);
  const ph = gamePhases(d, 3);

  it('Punkte, Treffer, Phasensieg und Stand danach', () => {
    expect(ph.map((p) => p.points)).toEqual([
      [30, 20, 20],
      [-10, 40, 20],
      [-20, -10, 50],
    ]);
    expect(ph.map((p) => p.hits)).toEqual([
      [1, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
    ]);
    expect(ph.map((p) => p.shares)).toEqual([
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    expect(ph.map((p) => p.placeAfter)).toEqual([
      [1, 2, 2],
      [3, 1, 2],
      [3, 2, 1],
    ]);
    expect(phaseSub(ph[1]!, 0)).toBe('Runde 2 · 0/1 getroffen');
  });

  it('Vorsprung = eigene Punkte − Ø der Gegner, Summe am Tisch null', () => {
    expect(ph[2]!.lead).toEqual([-20 - 20, -10 - 15, 50 - -15]);
    for (const p of ph) expect(sum(p.lead)).toBeCloseTo(0, 9);
  });

  it('Phasen-Score: 50 bei Gleichstand, je klarer desto höher, Ø am Tisch 50', () => {
    const prep = prepare(snapOf([g], ['a', 'b', 'c']));
    for (const p of ph) {
      const s = phaseScores(p, prep.wizDiff);
      expect(sum(s) / s.length).toBeCloseTo(0.5, 6);
      expect(s.every((x) => x > 0 && x < 1)).toBe(true);
      expect([...s].sort((a, b) => b - a)).toEqual([...s.keys()].sort((a, b) => p.points[b]! - p.points[a]!).map((i) => s[i]));
    }
    expect(phaseScores({ ...ph[0]!, points: [20, 20, 20] }, prep.wizDiff)).toEqual([0.5, 0.5, 0.5].map((x) => expect.closeTo(x, 6)));
  });
});

const DATA: [string, DataSnapshot][] = [
  ['demo', { ...generateDemo(20261206, NOW), settings: DEFAULT_SETTINGS }],
  ['fuzz-11', generateFuzzData(11, 70, 10)],
  ['fuzz-42', generateFuzzData(42, 70, 10)],
];

describe.each(DATA)('Phasen je Spieler: %s', (_label, snap) => {
  const prep = prepare(snap);
  const res = wizardPhases(prep, prep.wizard);

  it('Phasen zerlegen jede Partie vollständig (Runden, Punkte, Treffer)', () => {
    for (const e of prep.wizard) {
      const planned = plannedRounds(e.g);
      if (planned < PHASE_MIN_ROUNDS) continue;
      const ph = gamePhases(e.d, planned);
      expect(sum(ph.map((p) => p.rounds))).toBe(e.d.rounds.length);
      e.g.seats.forEach((_, s) => {
        expect(sum(ph.map((p) => p.points[s]!))).toBe(e.d.totals[s]);
        expect(sum(ph.map((p) => p.hits[s]!))).toBe(e.d.rounds.filter((r) => r.hits[s]).length);
      });
      for (const p of ph) expect(sum(p.lead)).toBeCloseTo(0, 6);
    }
  });

  it('Spielersummen passen zu den Partien, keine NaN, Quoten in [0, 100]', () => {
    expect(findBadValues(res)).toEqual([]);
    for (const [pid, pl] of res.players) {
      const own = prep.wizard.filter((e) => e.g.seats.includes(pid) && plannedRounds(e.g) >= PHASE_MIN_ROUNDS && e.d.rounds.length > 0);
      expect(pl.games).toBe(own.length);
      expect(sum(GAME_PHASES.map((p) => pl.phase[p].rounds))).toBe(sum(own.map((e) => e.d.rounds.length)));
      for (const p of GAME_PHASES) {
        const s = pl.phase[p];
        expect(s.hits).toBeLessThanOrEqual(s.rounds);
        for (const q of [s.hitRate, s.winRate, s.score]) {
          expect(q).toBeGreaterThanOrEqual(0);
          expect(q).toBeLessThanOrEqual(100);
        }
        expect(s.hitCI.lo).toBeLessThanOrEqual(s.hitRate + 1e-9);
        expect(s.hitCI.hi).toBeGreaterThanOrEqual(s.hitRate - 1e-9);
      }
    }
  });

  it('Siegchancen-Bewegung der drei Phasen ergibt zusammen die Ø Bewegung je Partie', () => {
    for (const [pid, pl] of res.players) {
      let total = 0;
      for (const e of prep.wizard) {
        const s = e.g.seats.indexOf(pid);
        if (s < 0 || plannedRounds(e.g) < PHASE_MIN_ROUNDS || !e.d.rounds.length) continue;
        total += sum(prep.wpaWizard(e).map((r) => r[s] ?? 0));
      }
      expect(sum(GAME_PHASES.map((p) => pl.phase[p].wpa))).toBeCloseTo(total / pl.games, 9);
    }
  });

  it('Score am ganzen Tisch im Mittel 50 (mit vollständigen Phasen gewichtet)', () => {
    for (const p of GAME_PHASES) {
      let s = 0;
      let n = 0;
      for (const pl of res.players.values()) {
        s += pl.phase[p].score * pl.phase[p].full;
        n += pl.phase[p].full;
      }
      if (n) expect(s / n).toBeCloseTo(50, 4);
    }
    const swing = sum(GAME_PHASES.map((p) => res.table[p].swing));
    if (res.games) expect(swing).toBeCloseTo(100, 6);
  });

  it('Etikett nur, wenn der Abstand über der Zufallsspanne liegt', () => {
    for (const pl of res.players.values()) {
      const { profile: x } = pl;
      expect(x.clear).toBe(x.games >= 2 && x.gap > x.band);
      if (x.games < 2) expect(x.kind).toBe('open');
      else {
        expect(x.gap).toBeGreaterThanOrEqual(0);
        expect(x.band).toBeGreaterThan(0);
        expect(x.best).not.toBe(x.worst);
      }
    }
  });
});

describe('Zufallsspanne der stärksten Phase', () => {
  it('wird mit mehr Partien enger und nie null', () => {
    const v = 1.5 * luckScoreVar(4);
    const bands = [2, 5, 10, 20, 40].map((G) => phaseGapBand(v * (G - 1), v, G));
    for (let i = 1; i < bands.length; i++) expect(bands[i]!).toBeLessThan(bands[i - 1]!);
    expect(bands[4]!).toBeGreaterThan(0);
    expect(phaseGapBand(0, v, 1)).toBe(0);
  });

  it('Glücks-Streuung sinkt mit der Zahl der Gegner', () => {
    expect(luckScoreVar(2)).toBeCloseTo(1 / 12, 12);
    expect(luckScoreVar(3)).toBeLessThan(luckScoreVar(2));
    expect(luckScoreVar(6)).toBeLessThan(luckScoreVar(3));
  });
});

describe('Phasen in Report-Card, CSV, Profil und Erfolgen', () => {
  // Sechs Runden zu dritt, damit alles von Hand nachrechenbar bleibt.
  // b liegt bis nach dem Midgame hinten und gewinnt trotzdem, a gewinnt in der zweiten Partie alle drei Phasen.
  const hit = (k: number, who: number) => {
    const t = [0, 0, 0];
    t[who] = k;
    return { bids: t, tricks: t };
  };
  const late = wizGame(
    ['a', 'b', 'c'],
    [hit(1, 0), { bids: [1, 1, 1], tricks: [1, 0, 1] }, { bids: [1, 0, 1], tricks: [1, 1, 1] }, { bids: [1, 1, 1], tricks: [2, 0, 2] }, hit(5, 1), hit(6, 1)],
    { rounds: 6 },
    'late',
    100,
  );
  const sweep = wizGame(['a', 'b', 'c'], [hit(1, 0), hit(2, 0), hit(3, 0), hit(4, 0), hit(5, 0), hit(6, 0)], { rounds: 6 }, 'sweep', 200);
  const snap = snapOf([late, sweep], ['a', 'b', 'c']);
  const prep = prepare(snap);
  const bundle = computeAnalytics(prep, profileFilters(), 10, NOW);
  const ach = groupAchievements(prep, bundle, bundle.extras);
  const got = (pid: string, key: string) => ach.get(pid)!.find((a) => a.key === key)!;

  it('Erfolg „Endspurt“: nach dem Midgame Letzter, am Ende gewonnen', () => {
    const d = deriveWizard(late);
    expect(gamePhases(d, 6)[1]!.placeAfter[1]).toBe(3);
    expect(d.totals).toEqual([120, 140, 110]);
    expect(got('b', 'late-turn').unlocked).toBe(true);
    expect(got('a', 'late-turn').unlocked).toBe(false);
  });

  it('Erfolg „Durchmarsch“: alle drei Phasen allein gewonnen', () => {
    expect(got('a', 'sweep').unlocked).toBe(true);
    expect(got('c', 'sweep').unlocked).toBe(false);
  });

  it('Rekord „Bestes Lategame“', () => {
    const rec = playerProfile(prep, bundle, bundle.extras, 'a', 10, ach)!.records.find((r) => r.key === 'wiz-late')!;
    expect(rec.display).toBe('+150'); // Runde 5: 20 + 50, Runde 6: 20 + 60
    expect(rec.gameId).toBe('sweep');
    expect(rec.sub).toBe('Runden 5–6 · 2/2 getroffen');
  });

  it('CSV: feste Spaltenzahl, Punkte je Phase ergeben den Endstand', () => {
    expect(MATCH_HEADER).toHaveLength(33);
    expect(ROUND_HEADER).toHaveLength(29);
    const { matches, rounds } = exportCsv(snap.games, prep);
    const rows = matches.trim().split('\n').map((l) => l.split(','));
    const col = (name: string) => MATCH_HEADER.indexOf(name);
    const phaseCols = MATCH_HEADER.filter((h) => /early|mid|late/i.test(h) && /point/i.test(h));
    expect(phaseCols).toHaveLength(3);
    const total = MATCH_HEADER.find((h) => /^(final_)?(score|points|total)/i.test(h))!;
    for (const r of rows.slice(1)) {
      expect(r).toHaveLength(33);
      expect(sum(phaseCols.map((h) => Number(r[col(h)])))).toBe(Number(r[col(total)]));
    }
    for (const l of rounds.trim().split('\n')) expect(l.split(',')).toHaveLength(29);
  });

  it('Report-Card nennt die Phasen nur bei vollständigen Partien', () => {
    const full = JSON.stringify(buildReportCard(sweep, prep));
    expect(full).toMatch(/Early|Late/);
    const early = { ...wizGame(['a', 'b', 'c'], [hit(1, 0), hit(2, 0)], { rounds: 20 }, 'kurz', 300), endedEarly: true };
    const p2 = prepare(snapOf([early], ['a', 'b', 'c']));
    expect(findBadValues(buildReportCard(early, p2))).toEqual([]);
  });

  it('Filter ohne Wizard-Partien: keine Phasen, kein Absturz', () => {
    const none = computeAnalytics(prep, { ...DEFAULT_FILTERS, playerCounts: [6] } as typeof DEFAULT_FILTERS, 10, NOW);
    expect(findBadValues(none)).toEqual([]);
  });
});
