/** Abend-Rückblick: Partien, Elo-Verlauf, Momente und Dauer eines Spielabends. */
import { beforeEach, describe, expect, it } from 'vitest';
import { computeAnalytics } from '../src/analytics';
import { DEFAULT_FILTERS } from '../src/analytics/filters';
import { prepare } from '../src/analytics/prepare';
import { buildRecap, type Recap } from '../src/analytics/recap';
import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS, SCHEMA_VERSION, type CanastaGame, type Game, type Player } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { generateFuzzData } from '../src/selftest/fuzz';
import { wizGame } from '../src/selftest/unit';
import { getState, importSnapshot, showRecap } from '../src/store/store';

const NOW = Date.UTC(2026, 11, 6, 20, 0);
/** beide Spiele, wie in der App */
const CROSS = { ...DEFAULT_FILTERS, type: 'cross' as const };
const P = (id: string): Player => ({ id, name: id, initials: id.toUpperCase(), color: '#338CED', createdAt: 1 });
const all = (snap: { players: Player[]; games: Game[]; sessions?: never[] }) => {
  const prep = prepare({ sessions: [], ...snap, settings: DEFAULT_SETTINGS });
  return { prep, nights: computeAnalytics(prep, CROSS, 5, NOW).extras.nights };
};
/** Canasta mit schnell eingetragenen Händen */
const canGame = (sides: string[][], hands: number[][], id: string, t: number): CanastaGame => ({
  id,
  type: 'canasta',
  schema: SCHEMA_VERSION,
  createdAt: t,
  updatedAt: t,
  finishedAt: t + 3_600_000,
  status: 'finished',
  sessionId: null,
  seats: sides.flat(),
  config: { mode: sides.some((s) => s.length > 1) ? 'teams' : 'single', sides, target: 5000, bonuses: { ...DEFAULT_CANASTA_BONUSES }, wildCanastas: false, firstDealer: 0 },
  hands: hands.map((quick) => ({ isDetailed: false, detail: null, quick })),
});
const round = (bids: number[], tricks: number[]) => ({ bids, tricks });

describe('Rückblick auf echte Bestände', () => {
  const sets = [
    ['Demo', { ...generateDemo(20261206, NOW), settings: DEFAULT_SETTINGS }],
    ['Fuzz', generateFuzzData(7, 60, 40)],
  ] as const;
  it.each(sets)('%s: Partien, Sieger, Elo und Momente passen zum Bestand', (_name, snap) => {
    const prep = prepare(snap);
    const nights = computeAnalytics(prep, CROSS, 5, NOW).extras.nights;
    const byId = new Map([...prep.wizard, ...prep.canasta].map((e) => [e.g.id, e]));
    let seen = 0;
    for (const night of nights) {
      const r = buildRecap(night, prep);
      if (night.games.length < 2) {
        expect(r).toBeNull();
        continue;
      }
      seen++;
      expect(r!.games.map((g) => g.gameId)).toEqual(night.games.map((g) => g.gameId));
      expect(r!.games.map((g) => g.t)).toEqual([...r!.games.map((g) => g.t)].sort((a, b) => a - b));
      for (const g of r!.games) {
        const e = byId.get(g.gameId)!;
        const sides = e.g.type === 'wizard' ? e.g.seats.map((id) => [id]) : e.g.config.sides;
        const max = Math.max(...e.d.totals);
        expect(g.score).toBe(max);
        expect([...g.winners].sort()).toEqual(sides.filter((_, i) => e.d.totals[i] === max).flat().sort());
        expect(g.margin).toBeGreaterThanOrEqual(0);
        // Gleichstand vorn genau dann, wenn der Abstand 0 ist
        expect(g.margin === 0).toBe(e.d.totals.filter((x) => x === max).length > 1);
      }
      // Elo: Start vor der ersten eigenen Partie, danach nach jeder Partie der Stand aus der Wertung
      expect(r!.moves.map((m) => m.playerId).sort()).toEqual(night.standings.map((s) => s.playerId).sort());
      expect(r!.moves.map((m) => m.delta)).toEqual([...r!.moves.map((m) => m.delta)].sort((a, b) => b - a));
      for (const m of r!.moves) {
        expect(m.path).toHaveLength(r!.games.length + 1);
        const own = r!.games.map((g) => prep.eloCombo.perGame.get(g.gameId)?.get(m.playerId));
        expect(m.path[0]).toBe(own.find((x) => x)!.before);
        own.forEach((x, i) => expect(m.path[i + 1]).toBe(x ? x.after : m.path[i]));
        expect(m.delta).toBe(m.path.at(-1)! - m.path[0]!);
      }
      expect(r!.moments.length).toBeLessThanOrEqual(4);
      expect(new Set(r!.moments.map((m) => m.key)).size).toBe(r!.moments.length);
      for (const m of r!.moments) {
        const e = byId.get(m.gameId)!;
        expect(night.games.some((g) => g.gameId === m.gameId)).toBe(true);
        expect(e.g.type).toBe(m.type);
        const table = e.g.type === 'wizard' ? e.g.seats : e.g.config.sides.flat();
        expect(m.playerIds.length).toBeGreaterThan(0);
        for (const id of m.playerIds) expect(table).toContain(id);
        expect(`${m.title}${m.value}${m.sub}`).not.toMatch(/NaN|undefined|Infinity/);
      }
      if (r!.minutes !== null) expect(r!.minutes >= 10 && r!.minutes <= 840).toBe(true);
    }
    expect(seen).toBeGreaterThan(3);
  });
});

describe('Momente eines Abends', () => {
  const T0 = Date.UTC(2026, 11, 5, 19, 0);
  const wiz = (id: string, t: number, rounds: ReturnType<typeof round>[]) => ({ ...wizGame(['a', 'b', 'c'], rounds, { rounds: rounds.length }, id, t), createdAt: t, finishedAt: t + 3_600_000 });
  const only = (games: Game[]): Recap | null => {
    const { prep, nights } = all({ players: ['a', 'b', 'c'].map(P), games });
    expect(nights).toHaveLength(1);
    return buildRecap(nights[0]!, prep);
  };

  it('eine Partie allein ergibt keinen Rückblick', () => {
    expect(only([wiz('w1', T0, [round([1, 0, 0], [1, 0, 0])])])).toBeNull();
  });

  it('knappste Partie nennt beide Seiten, Gleichstand heißt Gleichstand', () => {
    // w1: a 30, b 20, c 20 → Abstand 10; w2: a und b 30 → Gleichstand
    const r = only([wiz('w1', T0, [round([1, 0, 0], [1, 0, 0])]), wiz('w2', T0 + 4_000_000, [round([1, 0, 0], [1, 0, 0]), round([0, 1, 1], [0, 1, 1])])])!;
    const close = r.moments.find((m) => m.key === 'close')!;
    expect(close.gameId).toBe('w2');
    expect(close.value).toBe('Gleichstand');
    expect(close.playerIds).toHaveLength(2);
    expect(close.rival).toEqual(close.playerIds.slice(1));
    expect(r.games.map((g) => [g.winners.length, g.margin])).toEqual([
      [1, 10],
      [3, 0],
    ]);
  });

  it('Aufholjagd: nur wer gewinnt, zählt; der Rückstand steht als Wert da', () => {
    // b liegt nach Runde 1 um 80 zurück, trifft dann und gewinnt
    const r = only([
      wiz('w1', T0, [round([5, 5, 0], [5, 0, 0]), round([4, 5, 0], [0, 5, 0]), round([4, 5, 0], [0, 5, 0])]),
      wiz('w2', T0 + 4_000_000, [round([1, 0, 0], [1, 0, 0])]),
    ])!;
    const back = r.moments.find((m) => m.key === 'comeback')!;
    // a: 70, −40, −40 = −10 · b: −50, 70, 70 = 90 · c: 60 → größter Rückstand 120
    expect(back).toMatchObject({ gameId: 'w1', playerIds: ['b'], value: '120 Punkte' });
    // beste Runde: 5 angesagt und getroffen
    expect(r.moments.find((m) => m.key === 'round')).toMatchObject({ value: '+70' });
  });

  it('Dauer: vom ersten Start bis zum letzten Ende, bei Nachgetragenem keine', () => {
    const a = wiz('w1', T0, [round([1, 0, 0], [1, 0, 0])]);
    const b = wiz('w2', T0 + 4_000_000, [round([1, 0, 0], [1, 0, 0])]);
    expect(only([a, b])!.minutes).toBe(Math.round((4_000_000 + 3_600_000) / 60_000));
    expect(only([a, { ...b, playedAt: T0 + 4_000_000 }])!.minutes).toBeNull();
  });

  it('Canasta-Team: Moment nennt das ganze Team', () => {
    const teams = [
      ['a', 'b'],
      ['c', 'd'],
    ];
    const games = [canGame(teams, [[3000, 200], [2500, 100]], 'c1', T0), canGame(teams, [[2600, 2400], [2600, 2500]], 'c2', T0 + 4_000_000)];
    const { prep, nights } = all({ players: ['a', 'b', 'c', 'd'].map(P), games });
    const r = buildRecap(nights[0]!, prep)!;
    expect(r.games.map((g) => [g.winners, g.score, g.margin])).toEqual([
      [['a', 'b'], 5500, 5200],
      [['a', 'b'], 5200, 300],
    ]);
    expect(r.moments.find((m) => m.key === 'clear')).toMatchObject({ gameId: 'c1', playerIds: ['a', 'b'], value: '5.200 Punkte' });
    expect(r.moments.find((m) => m.key === 'close')).toMatchObject({ gameId: 'c2', playerIds: ['a', 'b', 'c', 'd'], rival: ['c', 'd'] });
    expect(r.moments.find((m) => m.key === 'hand')).toMatchObject({ gameId: 'c1', value: '3.000' });
  });
});

describe('Rückblick im Speicher', () => {
  beforeEach(() => importSnapshot({ players: [], sessions: [], games: [], settings: DEFAULT_SETTINGS }, 'replace'));
  it('öffnen, schließen, Import räumt auf', () => {
    showRecap('2026-12-05');
    expect(getState().recap).toBe('2026-12-05');
    showRecap(null);
    expect(getState().recap).toBeNull();
    showRecap('2026-12-05');
    importSnapshot({ players: [], sessions: [], games: [], settings: DEFAULT_SETTINGS }, 'replace');
    expect(getState().recap).toBeNull();
  });
});
