/** Rechenteile der Darstellung: Verläufe ab dem Startwert, Ligen, Kurven, Ziffernwalzen, Rennen, Siegerehrung, Konfetti, Tischdesigns. */
import { beforeEach, describe, expect, it } from 'vitest';
import { computeAnalytics } from '../src/analytics';
import { buildCeremony, leagueMoves } from '../src/analytics/ceremony';
import { deFormat, deNum } from '../src/analytics/format';
import { ELO_TRACKS, eloLadder, eloTimeline, trackResult } from '../src/analytics/eloViews';
import { LEAGUES, leagueOf, leagueProgress, leagueTier } from '../src/analytics/league';
import { groupAchievements, profileFilters } from '../src/analytics/playerProfile';
import { prepare, type Prepared } from '../src/analytics/prepare';
import { buildReportCard } from '../src/analytics/report';
import { DEFAULT_SETTINGS, THEMES, themeOf, type CanastaGame, type Player, type WizardGame } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { wizGame } from '../src/selftest/unit';
import { createWizardGame, finishGame, getState, importSnapshot, showCeremony, showReport, updateGame } from '../src/store/store';
import { curveAt, curvePath, segments, textPx, type Pt } from '../src/ui/charts/core';
import { pinRows } from '../src/ui/charts/form';
import { raceAt, raceSlopes, spread } from '../src/ui/charts/race';
import { makeBits, rng } from '../src/ui/confetti';
import { outline, program, shell, type ShellKind } from '../src/ui/fireworks';
import { arc } from '../src/ui/fly';
import { easeOut, resample, rollCells } from '../src/ui/motion';
import { coarser } from '../src/ui/backdrop';
import css from '../src/index.css?raw';
import { gameOrder, leaderText } from '../src/ui/screens/Home';
import { project, trackEnd } from '../src/ui/screens/canasta/Track';

const NOW = Date.UTC(2026, 11, 6, 20, 0);
const P = (id: string, name = id): Player => ({ id, name, initials: id.toUpperCase(), color: '#338CED', createdAt: 1 });
const R3 = [
  { bids: [1, 0, 0], tricks: [1, 0, 0] },
  { bids: [2, 0, 0], tricks: [2, 0, 0] },
  { bids: [3, 0, 1], tricks: [3, 0, 0] },
];
const demo = generateDemo(20261206, NOW);
const prep: Prepared = prepare({ ...demo, settings: DEFAULT_SETTINGS });

describe('Elo-Verläufe beginnen beim Startwert', () => {
  for (const start of [1500, 1200])
    for (const { key } of ELO_TRACKS)
      it(`${key}, Start ${start}: erster Punkt = Startwert, danach die Elo nach jeder Partie`, () => {
        const pr = start === 1500 ? prep : prepare({ ...demo, settings: { ...DEFAULT_SETTINGS, eloStart: start } });
        const res = trackResult(pr, key);
        const tl = eloTimeline(pr, key);
        expect(tl.start).toBe(start);
        expect(tl.games.map((g) => g.gameId)).toEqual([...res.perGame.keys()]);
        expect(tl.paths.length).toBe(res.history.size);
        for (const p of tl.paths) {
          expect(p.r).toHaveLength(tl.games.length + 1);
          const first = p.r.findIndex((x) => x !== null);
          expect(p.r[first]).toBe(start);
          expect(p.rd[first]).toBe(res.params.rd0);
          expect(p.played[first]).toBe(false);
          // direkt danach kommt die erste eigene Partie, nichts davor
          const firstGame = tl.games.findIndex((g) => res.perGame.get(g.gameId)!.has(p.playerId));
          expect(first).toBe(firstGame);
          tl.games.forEach((g, i) => {
            const e = res.perGame.get(g.gameId)!.get(p.playerId);
            expect(p.played[i + 1]).toBe(!!e);
            if (e) expect(p.r[i + 1]).toBe(e.after);
            else if (i + 1 > first) expect(p.r[i + 1]).toBe(p.r[i]);
          });
        }
      });

  it('der letzte Punkt ist die Elo der Rangliste', () => {
    const now = new Map(eloLadder(prep, 'combo', NOW).map((e) => [e.playerId, e.r]));
    for (const p of eloTimeline(prep, 'combo').paths) expect(p.r.at(-1)).toBe(now.get(p.playerId));
  });

  it('Auswahl an Personen: Reihenfolge bleibt, Unbekannte fallen weg', () => {
    const ids = [...prep.eloCombo.history.keys()].slice(0, 2).reverse();
    expect(eloTimeline(prep, 'combo', [ids[0]!, 'gibtsnicht', ids[1]!]).paths.map((p) => p.playerId)).toEqual(ids);
  });

  it('ohne Partien bleibt alles leer', () => {
    const none = prepare({ players: [P('a')], sessions: [], games: [], settings: DEFAULT_SETTINGS });
    expect(eloTimeline(none, 'combo')).toEqual({ start: 1500, games: [], paths: [] });
  });
});

describe('Elo-Ligen', () => {
  it('Grenzen rund um den Startwert, gerundet wie angezeigt', () => {
    const at = (e: number) => leagueOf(e).id;
    expect([1299, 1300, 1449, 1450, 1500, 1599, 1600, 1749, 1750, 1899, 1900].map(at)).toEqual(['bronze', 'silber', 'silber', 'gold', 'gold', 'gold', 'platin', 'platin', 'diamant', 'diamant', 'legende']);
    expect(at(1599.5)).toBe('platin');
    expect(at(1599.4)).toBe('gold');
    expect(leagueOf(1000, 1000).id).toBe('gold');
  });
  it('Fortschritt bis zur nächsten Liga, immer zwischen 0 und 1', () => {
    expect(leagueProgress(1705)).toMatchObject({ missing: 45, share: 0.7 });
    expect(leagueProgress(1705).next?.id).toBe('diamant');
    expect(leagueProgress(2060)).toMatchObject({ next: null, missing: 0, share: 1 });
    expect(leagueProgress(1000)).toMatchObject({ missing: 300, share: 0 });
    for (let e = 1000; e < 2100; e += 7) {
      const p = leagueProgress(e);
      expect(p.share >= 0 && p.share <= 1 && Number.isFinite(p.missing)).toBe(true);
      expect(LEAGUES.indexOf(p.league)).toBe(leagueTier(e));
    }
  });
});

describe('Kurven', () => {
  const nums = (d: string) => (d.match(/-?\d+\.\d/g) ?? []).map(Number);
  it('läuft durch alle Punkte und schwingt nie darüber hinaus', () => {
    const p: Pt[] = [[0, 50], [10, 50], [20, 10], [30, 80], [40, 80]];
    const d = curvePath(p);
    expect(d.startsWith('M0.0,50.0')).toBe(true);
    const c = nums(d);
    for (const [x, y] of p) expect(c.some((v, i) => i % 2 === 0 && v === x && c[i + 1] === y)).toBe(true);
    // Stützpunkte einer Kante bleiben zwischen den Höhen ihrer Enden
    d.split('C').slice(1).forEach((seg, i) => {
      const [, y1, , y2] = nums(seg);
      const [lo, hi] = [Math.min(p[i]![1], p[i + 1]![1]), Math.max(p[i]![1], p[i + 1]![1])];
      expect(y1! >= lo - 0.1 && y1! <= hi + 0.1 && y2! >= lo - 0.1 && y2! <= hi + 0.1).toBe(true);
    });
  });
  it('rückwärts gezeichnet ergibt dieselbe Linie; leer und einzeln bleiben gültig', () => {
    const p: Pt[] = [[0, 5], [10, 20], [25, 8]];
    const f = nums(curvePath(p));
    const b = nums(curvePath([...p].reverse(), 'L'));
    const pairs = (v: number[]) => v.reduce<string[]>((a, x, i) => (i % 2 ? a : [...a, `${x}|${v[i + 1]}`]), []);
    expect(pairs(b).reverse()).toEqual(pairs(f));
    expect(curvePath([])).toBe('');
    expect(curvePath([[3, 4]])).toBe('M3.0,4.0');
  });
  it('curveAt liegt auf der gezeichneten Linie: trifft die Punkte, bleibt zwischen Nachbarn, außerhalb leer', () => {
    const p: Pt[] = [[0, 50], [40, 10], [70, 10], [100, 90], [180, 60]];
    for (const [x, y] of p) expect(curveAt(p, x)).toBeCloseTo(y, 9);
    for (let i = 1; i < p.length; i++) {
      const [lo, hi] = [Math.min(p[i - 1]![1], p[i]![1]), Math.max(p[i - 1]![1], p[i]![1])];
      for (let k = 0; k <= 10; k++) {
        const y = curveAt(p, p[i - 1]![0] + ((p[i]![0] - p[i - 1]![0]) * k) / 10)!;
        expect(y).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(y).toBeLessThanOrEqual(hi + 1e-9);
      }
    }
    expect([curveAt(p, -1), curveAt(p, 181), curveAt([], 0)]).toEqual([null, null, null]);
    expect(curveAt([[5, 7]], 5)).toBe(7);
  });
  it('Lücken trennen die Linie in Stücke', () => {
    const s = segments([NaN, 1, 2, NaN, 3], (i) => i, (v) => v);
    expect(s.map((x) => x.map((q) => q.i))).toEqual([[1, 2], [4]]);
  });
  it('Textbreite wächst mit Länge und Schriftgröße', () => {
    expect(textPx('MW')).toBeGreaterThan(textPx('il'));
    expect(textPx('Topform', 22)).toBeCloseTo(textPx('Topform', 11) * 2, 9);
  });
});

describe('Elo-Rennen', () => {
  const v = [null, 1500, 1520, 1490, 1490];
  const m = raceSlopes(v);
  it('trifft an jeder Partie den echten Wert, dazwischen kein Überschwingen', () => {
    expect(raceAt(v, m, 0)).toBeNull();
    expect(raceAt(v, m, 0.99)).toBeNull();
    [1, 2, 3, 4].forEach((i) => expect(raceAt(v, m, i)).toBeCloseTo(v[i]!, 9));
    for (let x = 1; x <= 4; x += 0.05) {
      const y = raceAt(v, m, x)!;
      const k = Math.min(3, Math.floor(x + 1e-9));
      expect(y).toBeGreaterThanOrEqual(Math.min(v[k]!, v[k + 1]!) - 1e-6);
      expect(y).toBeLessThanOrEqual(Math.max(v[k]!, v[k + 1]!) + 1e-6);
    }
  });
  it('Bilder am Linienende halten Abstand, Reihenfolge und Rand ein', () => {
    const pts = [{ id: 'a', y: 100 }, { id: 'b', y: 101 }, { id: 'c', y: 102 }, { id: 'd', y: 5 }, { id: 'e', y: 199 }];
    const o = spread(pts, 20, 0, 200);
    const ys = ['d', 'a', 'b', 'c', 'e'].map((id) => o.get(id)!);
    ys.forEach((y, i) => {
      expect(y >= -1e-9 && y <= 200 + 1e-9).toBe(true);
      if (i) expect(y - ys[i - 1]!).toBeGreaterThanOrEqual(20 - 1e-6);
    });
    expect(o.get('b')).toBeCloseTo(101, 9);
  });
});

describe('Formbarometer', () => {
  it('Köpfe mit ähnlicher Form stehen in verschiedenen Reihen, sonst alle unten', () => {
    expect(pinRows([10, 60, 110], 40)).toEqual([0, 0, 0]);
    expect(pinRows([50, 52, 95, 51], 40)).toEqual([0, 2, 0, 1]);
    const xs = Array.from({ length: 12 }, (_, i) => (i * 37) % 100);
    const r = pinRows(xs, 30);
    xs.forEach((x, i) => xs.forEach((y, j) => i < j && r[i] === r[j] && expect(Math.abs(x - y)).toBeGreaterThanOrEqual(30)));
  });
});

describe('Ziffernwalzen und Bewegung', () => {
  it('drehen immer in Zählrichtung und enden auf der neuen Ziffer', () => {
    const up = rollCells('95', '104', true);
    expect(up.map((c) => c.c).join('')).toBe('104');
    expect(up).toEqual([{ c: '1', from: 0, to: 1 }, { c: '0', from: 9, to: 10 }, { c: '4', from: 5, to: 14 }]);
    const down = rollCells('104', '95', false);
    expect(down).toEqual([{ c: '9', from: 10, to: 9 }, { c: '5', from: 14, to: 5 }].map((c, i) => (i ? { c: '5', from: 14, to: 5 } : c)));
    for (const c of [...up, ...down]) expect(c.to! % 10).toBe(Number(c.c));
  });
  it('Vorzeichen, Punkt und Prozent rollen nicht mit', () => {
    expect(rollCells('+12', '−3 %', false).filter((c) => c.to === undefined).map((c) => c.c)).toEqual(['−', ' ', '%']);
    expect(rollCells('', '1.250', true).map((c) => c.c).join('')).toBe('1.250');
  });
  it('Zeitkurve und Umrechnen auf eine andere Punktzahl', () => {
    expect([easeOut(0), easeOut(1)]).toEqual([0, 1]);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    expect(resample([0, 10], 3)).toEqual([0, 5, 10]);
    expect(resample([4, 8, 12], 3)).toEqual([4, 8, 12]);
    expect(resample([7], 2)).toEqual([7, 7]);
  });
});

describe('Siegerehrung', () => {
  const build = (pr: Prepared, id: string) => {
    const g = [...pr.wizard, ...pr.canasta].find((e) => e.g.id === id)!.g;
    const b = computeAnalytics(pr, profileFilters(), 5, NOW);
    return buildCeremony(buildReportCard(g, pr), pr, groupAchievements(pr, b, b.extras), b.records);
  };
  it('Reihenfolge: andere von hinten, Sieger zuletzt; Elo vorher und nachher', () => {
    for (const { g } of [...prep.wizard.slice(-3), ...prep.canasta.slice(-3)]) {
      const c = build(prep, g.id);
      expect(c.rows.map((r) => r.place)).toEqual([...c.rows.map((r) => r.place)].sort((a, b) => a - b));
      expect(c.winners.length).toBeGreaterThan(0);
      expect(c.winners.every((r) => r.place === 1)).toBe(true);
      expect(c.others.map((r) => r.place)).toEqual([...c.others.map((r) => r.place)].sort((a, b) => b - a));
      expect(c.winners.length + c.others.length).toBe(c.rows.length);
      const per = prep.eloCombo.perGame.get(g.id)!;
      for (const r of c.rows) {
        const es = r.playerIds.map((id) => per.get(id)!);
        expect(r.elo!.before).toBeCloseTo(es.reduce((a, e) => a + e.before, 0) / es.length, 9);
        expect(r.elo!.after).toBeCloseTo(es.reduce((a, e) => a + e.after, 0) / es.length, 9);
      }
      expect(new Set(c.highlights.map((h) => h.key)).size).toBe(c.highlights.length);
    }
  });
  it('geteilter Sieg: beide stehen oben', () => {
    const g = wizGame(['a', 'b', 'c'], [{ bids: [0, 0, 1], tricks: [0, 0, 1] }, { bids: [1, 1, 0], tricks: [1, 1, 0] }, { bids: [0, 0, 0], tricks: [0, 0, 3] }], {}, 'g1', 1000);
    const c = build(prepare({ players: [P('a'), P('b'), P('c')], sessions: [], games: [g], settings: DEFAULT_SETTINGS }), 'g1');
    expect(c.winners.flatMap((w) => w.playerIds).sort()).toEqual(['a', 'b']);
    expect(c.others.map((w) => w.playerIds)).toEqual([['c']]);
  });
  it('Liga-Wechsel zählen erst ab der zweiten Partie', () => {
    const gs = [1, 2, 3].map((i) => wizGame(['a', 'b', 'c'], R3, {}, `g${i}`, i * 86_400_000));
    const pr = prepare({ players: [P('a'), P('b'), P('c')], sessions: [], games: gs, settings: DEFAULT_SETTINGS });
    expect(leagueMoves(pr, 'g1')).toEqual([]);
    const all = gs.flatMap((g) => leagueMoves(pr, g.id));
    const per = (id: string) => gs.slice(1).filter((g) => leagueTier(pr.eloCombo.perGame.get(g.id)!.get(id)!.before) !== leagueTier(pr.eloCombo.perGame.get(g.id)!.get(id)!.after)).length;
    expect(all.length).toBe(per('a') + per('b') + per('c'));
    for (const m of all) expect(m.up).toBe(leagueTier(m.after) > LEAGUES.indexOf(m.from));
    expect(leagueMoves(pr, 'unbekannt')).toEqual([]);
  });
});

describe('Partien in Listen', () => {
  const ps = new Map(['a', 'b', 'c', 'd'].map((x) => [x, P(x, x.toUpperCase())]));
  it('Reihenfolge und Führung, auch bei Gleichstand und ohne Runden', () => {
    const g = wizGame(['a', 'b', 'c'], R3);
    expect(gameOrder(g).map((x) => x.ids[0])).toEqual(['a', 'b', 'c']);
    expect(leaderText(g, ps)).toMatchObject({ label: 'A', ids: ['a'], score: 120 });
    // A und B je 50 Punkte, C verfehlt die zweite Ansage
    expect(leaderText(wizGame(['a', 'b', 'c'], [{ bids: [0, 0, 1], tricks: [0, 0, 1] }, { bids: [1, 1, 1], tricks: [1, 1, 0] }]), ps)).toMatchObject({ label: 'A & B', ids: ['a', 'b'], score: 50 });
    const empty = { ...g, rounds: [] } as WizardGame;
    expect([gameOrder(empty), leaderText(empty, ps)]).toEqual([[], null]);
  });
  it('Canasta-Teams bleiben zusammen', () => {
    const e = prep.canasta.find((x) => x.g.config.mode === 'teams')!;
    const o = gameOrder(e.g as CanastaGame);
    expect(o).toHaveLength(2);
    expect(o[0]!.score).toBeGreaterThanOrEqual(o[1]!.score);
    expect(o.flatMap((x) => x.ids).sort()).toEqual([...e.g.seats].sort());
  });
  it('Rennbahn endet am Ziel; ohne Ziel bleibt vorn immer Luft', () => {
    expect(trackEnd(5000, [6200, 100])).toBe(5000);
    expect(trackEnd(null, [])).toBe(5000);
    expect(trackEnd(null, [4000, 300])).toBe(5000);
    expect(trackEnd(null, [7000, 300])).toBe(9000);
    for (let t = 0; t < 20_000; t += 370) expect(trackEnd(null, [t])).toBeGreaterThan(t);
  });
});

describe('Tiefe und Flugbahnen', () => {
  it('Rennbahn: weiter hinten ist kleiner und höher, am Start liegt alles in Originalgröße', () => {
    const p0 = project(0, 80);
    expect([p0.x, p0.f]).toEqual([80, 1]);
    expect(p0.y).toBeCloseTo(0, 9);
    let last = p0;
    for (let d = 20; d <= 480; d += 20) {
      const p = project(d, 80);
      expect(p.f).toBeLessThan(last.f);
      expect(p.y).toBeLessThan(last.y);
      expect(p.x).toBeCloseTo(80 * p.f, 9);
      expect(project(d, -80).x).toBeCloseTo(-p.x, 9);
      last = p;
    }
    // doppelt so groß gezeichnet ist dasselbe Bild, nur doppelt so groß
    const [a, b] = [project(200, 50, 1), project(400, 100, 2)];
    expect([b.x, b.y, b.f]).toEqual([expect.closeTo(2 * a.x, 9), expect.closeTo(2 * a.y, 9), expect.closeTo(a.f, 9)]);
  });
  it('Wurf beginnt beim Start in Startgröße, steigt unterwegs und landet genau am Ziel', () => {
    const k = arc(-120, 200, { spin: -540, size: 0.5 });
    const num = (i: number) => String(k[i]!.transform).match(/-?[\d.]+/g)!.map((x) => Number(x) + 0);
    expect(num(0)).toEqual([-120, 200, -540, 0.5]);
    expect(num(k.length - 1)).toEqual([0, 0, 0, 1]);
    const mid = num((k.length - 1) / 2);
    expect(mid[1]!).toBeLessThan(100);
    expect(mid[3]!).toBeGreaterThan(0.75);
    expect(k.map((f) => f.offset)).toEqual(k.map((_, i) => i / (k.length - 1)));
  });
});

describe('Feuerwerk', () => {
  it('jede Bombe bleibt in ihrer Größe und hat so viele Funken wie bestellt', () => {
    for (const kind of ['peony', 'ring', 'willow', 'heart', 'spade', 'diamond', 'club', 'star'] as ShellKind[]) {
      const pts = shell(kind, 84, rng(4));
      expect(pts).toHaveLength(84);
      expect(pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x, y) <= 1.0001)).toBe(true);
      // rund um die Mitte verteilt, nicht alle auf einer Seite
      expect(pts.some(([x]) => x < -0.1) && pts.some(([x]) => x > 0.1)).toBe(true);
    }
    expect(outline('M0 0L10 10', 5)).toBeNull(); // ohne Browser gibt es keinen Umriss, dann wird es eine Kugel
  });
  it('Ablauf: beginnt sofort, endet rechtzeitig, bleibt im Bild und ist für gleiche Eingaben gleich', () => {
    for (const [w, h] of [[390, 844], [844, 390], [1180, 820]] as const) {
      const p = program(w, h, 4, 9, 23);
      expect(program(w, h, 4, 9, 23)).toEqual(p);
      expect(p[0]!.t).toBe(0);
      expect(p.map((l) => l.t)).toEqual(p.map((l) => l.t).sort((a, b) => a - b));
      expect(p.at(-1)!.t).toBeLessThan(9);
      expect(p.every((l) => l.x >= 0 && l.x <= w && l.y > 0 && l.y < h * 0.4 && l.c >= 0 && l.c < 4)).toBe(true);
      expect(new Set(p.map((l) => l.kind)).size).toBeGreaterThanOrEqual(6);
    }
    expect(program(390, 844, 0, 9).every((l) => l.c === 0)).toBe(true);
  });
});

describe('Konfetti', () => {
  it('ist für gleiche Eingaben gleich, bunt und startet außerhalb der Bildmitte', () => {
    for (const kind of ['cannons', 'rain'] as const) {
      const a = makeBits(390, 844, ['#f00', '#0f0'], kind, 3);
      expect(makeBits(390, 844, ['#f00', '#0f0'], kind, 3)).toEqual(a);
      expect(new Set(a.map((b) => b.c)).size).toBe(2);
      expect(a.every((b) => [b.x, b.y, b.vx, b.vy, b.s, b.wait].every(Number.isFinite))).toBe(true);
      expect(a.length).toBeLessThan(makeBits(1200, 844, ['#f00'], kind).length);
      expect(a.every((b) => b.y < 0 || b.x < 0 || b.x > 390)).toBe(true);
    }
    expect(makeBits(390, 844, [], 'rain')[0]!.c).toBe('#f7cf62');
  });
});

describe('Hintergrund auf langsamen Geräten', () => {
  it('springt gleich auf die Stufe, die wieder flüssig läuft, und steht am Ende still', () => {
    expect([45, 70, 150, 400].map((ms) => coarser(0, ms))).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3].map((level) => coarser(level, 45))).toEqual([1, 2, 3, 4]);
    for (const level of [0, 1, 2, 3]) for (const ms of [34, 60, 110, 260]) expect(coarser(level, ms)).toBeGreaterThan(level);
  });
});

describe('Tischdesign und Siegerehrung im Speicher', () => {
  beforeEach(() => importSnapshot({ players: [], sessions: [], games: [], settings: DEFAULT_SETTINGS }, 'replace'));
  it('unbekannte Designs fallen auf den Standard zurück', () => {
    for (const t of THEMES) expect(themeOf(t.id)).toBe(t.id);
    for (const t of [undefined, null, 'pink', 3]) expect(themeOf(t)).toBe('mitternacht');
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(THEMES.length);
  });
  const cfg = { rounds: 1, noEvenBids: false, blindFirstRound: false, trackTrump: false, firstDealer: 0 };
  const play = (id: string) => updateGame<WizardGame>(id, (g) => ({ ...g, rounds: [{ bids: [1, 0, 0], tricks: [1, 0, 0], trump: null }] }));
  it('live beendet: Ehrung startet von selbst und gibt danach die Report-Card frei', () => {
    const g = createWizardGame(['a', 'b', 'c'], cfg, null);
    play(g.id);
    finishGame(g.id);
    expect([getState().reportFor, getState().celebrate]).toEqual([g.id, { id: g.id, auto: true }]);
    showCeremony(null);
    expect([getState().reportFor, getState().celebrate]).toEqual([g.id, null]);
    showReport(null);
    showCeremony(g.id);
    expect(getState().celebrate).toEqual({ id: g.id, auto: false });
    showReport(g.id);
    expect(getState().celebrate).toBeNull();
  });
  it('nachgetragen: keine Ehrung, nur die Report-Card', () => {
    const g = createWizardGame(['a', 'b', 'c'], cfg, null, { playedAt: NOW - 86_400_000, fromSheet: true });
    play(g.id);
    finishGame(g.id);
    expect([getState().reportFor, getState().celebrate]).toEqual([g.id, null]);
  });
});

describe('Umdrehen der Karten', () => {
  /** Zeitpunkt (0 … 1), zu dem eine Kurve den Anteil y zum ersten Mal erreicht */
  const linear = (pts: number[], y: number) => {
    const i = pts.findIndex((p) => p >= y);
    return (i - 1 + (y - pts[i - 1]!) / (pts[i]! - pts[i - 1]!)) / (pts.length - 1);
  };
  const bezier = (x1: number, y1: number, x2: number, y2: number, y: number) => {
    const at = (a: number, b: number, t: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 60; k++) at(y1, y2, (lo + hi) / 2) < y ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
    return at(x1, x2, lo);
  };
  const nums = (re: RegExp) => re.exec(css)![1]!.split(',').map(Number);
  const halves = [...css.matchAll(/--snap-half: ([\d.]+);/g)].map((m) => Number(m[1]));

  it('Vorder- und Rückseite wechseln genau, wenn die Karte hochkant steht (halbe Umdrehung)', () => {
    const [x1, y1, x2, y2] = nums(/--ease-snap: cubic-bezier\(([^)]+)\)/) as [number, number, number, number];
    expect(halves).toHaveLength(2);
    expect(halves[0]).toBeCloseTo(bezier(x1, y1, x2, y2, 0.5), 2);
    expect(halves[1]).toBeCloseTo(linear(nums(/--ease-snap: linear\(([^)]+)\)/), 0.5), 2);
  });

  it('große Drehung: anderthalb Umdrehungen, drei Wechsel', () => {
    const [x1, y1, x2, y2] = nums(/\.flip-grand\.flip-up \.flip-in \{[^}]*cubic-bezier\(([^)]+)\)/) as [number, number, number, number];
    const at = [1 / 6, 1 / 2, 5 / 6].map((y) => 100 * bezier(x1, y1, x2, y2, y));
    const keys = (name: string) => [...new RegExp(`@keyframes ${name} \\{(.*)\\}\n`).exec(css)![1]!.matchAll(/([\d.%, ]+)\{ visibility: (\w+)/g)].flatMap((m) => m[1]!.split(',').map((p) => [parseFloat(p), m[2]!] as const)).sort((a, b) => a[0] - b[0]);
    for (const [name, first] of [['flip-front', 'hidden'], ['flip-rear', 'visible']] as const) {
      const k = keys(name);
      expect(k.map(([p]) => p)).toEqual([0, expect.closeTo(at[0]!, 1), expect.closeTo(at[1]!, 1), expect.closeTo(at[2]!, 1), 100]);
      // hinten – vorne – hinten – vorne, und so bleibt es
      expect(k.map(([, v]) => v === first)).toEqual([true, false, true, false, false]);
    }
  });
});

describe('Pfeile an scrollbaren Zeilen', () => {
  const px = (re: RegExp) => Number(re.exec(css)![1]);

  it('Kategorien: Namen sind schon ganz ausgeblendet, wo der Pfeil beginnt, und die Tap-Fläche ist groß genug', () => {
    const area = px(/\.cats-more \{ position: absolute;[^}]*?\bwidth: (\d+)px/);
    const dot = px(/\.cats-more > i \{[^}]*?\bwidth: (\d+)px/);
    expect(area).toBeGreaterThanOrEqual(44);
    for (const [side, gone, full] of [['l', 'l0', 'fl'], ['r', 'r0', 'fr']] as const) {
      const rules = [...css.matchAll(new RegExp(`\\.cats\\[data-${side}\\] \\{ --${gone}: (\\d+)px; --${full}: (\\d+)px; \\}`, 'g'))];
      expect(rules).toHaveLength(2);
      const [, zero, solid] = rules[1]!.map(Number) as [number, number, number];
      expect(zero).toBeGreaterThanOrEqual((area + dot) / 2);
      expect(solid).toBeGreaterThan(zero);
    }
  });

  it('Tabellen: Die Kopfzeile endet vor dem Pfeil (36 px vom Rand)', () => {
    expect(px(/--hm: linear-gradient\(to left, transparent (\d+)px/)).toBeGreaterThanOrEqual(36);
  });
});

describe('Zahlenformat', () => {
  it('wiederverwendete Formate liefern dasselbe wie toLocaleString', () => {
    for (const x of [0, 7, -3, 0.049, 12.345, -1234.5, 98765.4321, 1e6])
      for (const d of [0, 1, 2]) {
        const o = { minimumFractionDigits: d, maximumFractionDigits: d };
        expect(deFormat(d).format(x)).toBe(x.toLocaleString('de-DE', o));
        expect(deNum(x, d)).toBe(x.toLocaleString('de-DE', o).replace('-', '−'));
        expect(deFormat(d, 0).format(x)).toBe(x.toLocaleString('de-DE', { maximumFractionDigits: d }));
      }
  });
});
