/** Record: Canasta Siege–Niederlagen, Wizard Duelle je Mitspieler und Plätze je Spielerzahl, samt Anzeige im Profil. */
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeAnalytics } from '../src/analytics';
import { DEFAULT_FILTERS } from '../src/analytics/filters';
import { playerProfile, profileFilters } from '../src/analytics/playerProfile';
import { prepare } from '../src/analytics/prepare';
import { playerRecords, recordRate, recordSort, recordText, tableName, teamRecord } from '../src/analytics/records';
import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS, type CanastaGame, type Game } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { sum } from '../src/engine/stats';
import { wizGame } from '../src/selftest/unit';
import { importSnapshot } from '../src/store/store';
import { PlaceSlots, RecordRow } from '../src/ui/components/Record';
import { PlayerProfile } from '../src/ui/screens/PlayerProfile';
import { Players } from '../src/ui/screens/Players';

const NOW = Date.UTC(2026, 11, 6, 18);
const demo = { ...generateDemo(20261206, NOW), settings: DEFAULT_SETTINGS };
const prep = prepare(demo);
const cross = computeAnalytics(prep, { ...DEFAULT_FILTERS, type: 'cross' }, 4, NOW);
const records = playerRecords(cross.set);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

/** Eine Runde, null angesagt: 20 Punkte ohne Stich, danach je Stich 10 weniger */
const wiz = (id: string, t: number, tricks: Record<string, number>) => wizGame(Object.keys(tricks), [{ bids: Object.keys(tricks).map(() => 0), tricks: Object.values(tricks) }], { rounds: 1 }, id, t);
const can = (id: string, t: number, sides: string[][], points: number[]): CanastaGame => ({
  id, type: 'canasta', schema: 1, createdAt: t, updatedAt: t, finishedAt: t, status: 'finished', sessionId: null, seats: sides.flat(),
  config: { mode: sides.some((s) => s.length > 1) ? 'teams' : 'single', sides, target: 5000, bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, firstDealer: 0 },
  hands: [{ isDetailed: false, detail: null, quick: points }],
});
const of = (games: Game[]) => prepare({ players: [], sessions: [], games, settings: DEFAULT_SETTINGS });

describe('Wizard: jede Partie ist ein Duell gegen jeden Mitspieler', () => {
  it('Platz und Spielerzahl ergeben zusammen den Record', () => {
    for (let n = 3; n <= 6; n++)
      for (let place = 1; place <= n; place++) {
        const others = Array.from({ length: n - 1 }, (_, i) => i).map((i) => [`p${i}`, i < place - 1 ? i : i + 1] as const);
        const r = playerRecords(of([wiz('g', 1, { a: place - 1, ...Object.fromEntries(others) })])).get('a')!.wizard!;
        expect(recordText(r)).toBe(`${n - place}–${place - 1}`);
        expect(r.tables).toHaveLength(1);
        expect(r.tables[0]!.places.indexOf(1)).toBe(place - 1);
        expect(r.results).toEqual([{ gameId: 'g', t: 1, place, n }]);
      }
  });

  it('mehrere Tische: kleine zuerst, Gleichstand an dritter Stelle und in der Quote halb', () => {
    const r = playerRecords(of([wiz('g1', 1, { a: 0, b: 1, c: 2, d: 3, e: 4 }), wiz('g2', 2, { a: 1, b: 0, c: 1 }), wiz('g3', 3, { b: 0, a: 2, c: 1 })])).get('a')!.wizard!;
    expect(r.tables.map((t) => [tableName(t.n), t.games, t.places, recordText(t)])).toEqual([
      ['zu dritt', 2, [0, 1, 1], '0–3–1'],
      ['zu fünft', 1, [1, 0, 0, 0, 0], '4–0'],
    ]);
    expect(recordText(r)).toBe('4–3–1');
    expect(recordRate(r)).toBeCloseTo((4.5 / 8) * 100, 9);
    expect(r.results.map((x) => x.place)).toEqual([1, 2, 3]);
  });

  it('im Demo-Datensatz ist jedes gewonnene Duell woanders ein verlorenes', () => {
    const all = [...records.values()].map((r) => r.wizard!);
    expect(sum(all.map((r) => r.w))).toBe(sum(all.map((r) => r.l)));
    expect(sum(all.map((r) => r.w + r.l + r.t))).toBe(sum(prep.wizard.map((e) => e.g.seats.length * (e.g.seats.length - 1))));
  });
});

describe('Canasta: Siege–Niederlagen', () => {
  const games = [
    can('c1', 1, [['a', 'b'], ['c', 'd']], [5200, 3000]),
    can('c2', 2, [['a', 'c'], ['b', 'd']], [4000, 5100]),
    can('c3', 3, [['a'], ['b'], ['c']], [5000, 5000, 100]),
    can('c4', 4, [['a', 'b'], ['c', 'd']], [5400, 5300]),
  ];
  const p = of(games);
  const r = playerRecords(p);

  it('im Team zählt das Ergebnis der Partei, geteilter erster Platz ist ein Remis', () => {
    expect(recordText(r.get('a')!.canasta!)).toBe('2–1–1');
    expect(recordText(r.get('b')!.canasta!)).toBe('3–0–1');
    expect(recordText(r.get('c')!.canasta!)).toBe('0–4');
    expect(recordText(r.get('d')!.canasta!)).toBe('1–2');
    const a = r.get('a')!.canasta!;
    expect([recordText(a.single), recordText(a.team)]).toEqual(['0–0–1', '2–1']);
    expect(a.results.map((x) => x.res).join('')).toBe('wltw');
    expect(r.get('a')!.wizard).toBeNull();
  });

  it('Team-Record nur in genau dieser Besetzung, Reihenfolge egal', () => {
    expect(recordText(teamRecord(p.canasta, ['b', 'a'])!)).toBe('2–0');
    expect(recordText(teamRecord(p.canasta, ['d', 'c'])!)).toBe('0–2');
    expect(teamRecord(p.canasta, ['a', 'd'])).toBeNull();
  });

  it('passt zu den Siegen in den übrigen Auswertungen', () => {
    for (const x of cross.canasta.players) {
      const c = records.get(x.playerId)!.canasta!;
      expect(c.games).toBe(x.games);
      expect(c.w + c.t / 2).toBeCloseTo(x.wins, 9);
    }
  });
});

it('Sortieren: Siege minus Niederlagen, dann die Quote', () => {
  const t = (w: number, l: number, n = 0) => ({ w, l, t: n });
  const list = [t(0, 4), t(6, 2), t(16, 7), t(4, 0), t(2, 2), t(3, 3, 1)];
  expect([...list].sort((a, b) => recordSort(b) - recordSort(a)).map(recordText)).toEqual(['16–7', '4–0', '6–2', '2–2', '3–3–1', '0–4']);
  expect(recordSort(null)).toBe(-Infinity);
});

describe('Anzeige', () => {
  beforeEach(() => importSnapshot(demo, 'replace'));

  it('steht im Profil vor allen anderen Kennzahlen, mit einer Zeile je Spielerzahl', () => {
    for (const pl of demo.players) {
      const html = renderToString(<PlayerProfile id={pl.id} />);
      const { wizard, canasta } = records.get(pl.id)!;
      const seen = text(html);
      const at = seen.indexOf('Wizard-Record');
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(seen.indexOf('Karriere-Score'));
      expect(seen).toContain(`${wizard!.w} gewonnen, ${wizard!.l} verloren`);
      expect(seen).toContain(`${canasta!.w} gewonnen, ${canasta!.l} verloren`);
      for (const t of wizard!.tables) expect(seen).toContain(tableName(t.n));
      expect(playerProfile(prep, cross, cross.extras, pl.id, 5)!.record).toEqual(records.get(pl.id));
    }
  });

  it('ohne Partie in einem Spiel: 0–0 statt einer Lücke', () => {
    const r = playerRecords(of([can('c1', 1, [['a'], ['b']], [5000, 10])])).get('a')!;
    const seen = text(renderToString(<RecordRow r={r} />));
    expect(seen.replaceAll(' ', '')).toContain('0–0nochkeinePartie');
    expect(seen).not.toContain('Plätze nach Spielerzahl');
  });

  it('Plätze: so viele Felder wie Spieler, leere Felder ohne Zahl', () => {
    const html = renderToString(<PlaceSlots places={[3, 0, 1, 0]} />);
    expect(html).toContain('aria-label="Platz 1: 3-mal, Platz 2: 0-mal, Platz 3: 1-mal, Platz 4: 0-mal"');
    expect(text(html).trim()).toBe('3× 1×');
  });

  it('Spielerliste zeigt beide Records', () => {
    const seen = text(renderToString(<Players />));
    for (const r of records.values()) for (const t of [r.wizard!, r.canasta!]) expect(seen).toContain(`${t.w} gewonnen, ${t.l} verloren`);
  });

  it('Profil ohne Partien bleibt ohne Record', () => {
    importSnapshot({ ...demo, players: [...demo.players, { ...demo.players[0]!, id: 'neu', name: 'Neu', initials: 'NE' }] }, 'replace');
    const seen = text(renderToString(<PlayerProfile id="neu" />));
    expect(seen).toContain('Noch keine abgeschlossenen Partien');
    expect(seen).not.toContain('Wizard-Record');
    expect(computeAnalytics(prep, profileFilters(), 5, NOW).set.wizard.length).toBe(prep.wizard.length);
  });
});
