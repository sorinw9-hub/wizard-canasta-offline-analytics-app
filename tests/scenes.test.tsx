/** Bühnenbilder von 4.0: Einmarsch, Vitrine, 3D-Bilder, Duelle, Ranglisten mit Medaillen, Rekordtafeln und die Geometrie der Kategorien-Zeile. */
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computeAnalytics } from '../src/analytics';
import { DEFAULT_FILTERS } from '../src/analytics/filters';
import { playerProfile, type ProfileGame } from '../src/analytics/playerProfile';
import { prepare } from '../src/analytics/prepare';
import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS, type CanastaGame, type Game, type Player } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { wizGame } from '../src/selftest/unit';
import { createWizardGame, endKickoff, getState, importSnapshot, leaveKickoff, showKickoff } from '../src/store/store';
import { DuelStrip, H2HDetail } from '../src/ui/components/Duel';
import { PLAY, Plays } from '../src/ui/components/Plays';
import { cupLines, GAME_MARK, Solid } from '../src/ui/components/Solid';
import { CREST_PIC, CROWN_PIC, CUP_PIC, MEDAL_PIC } from '../src/ui/components/sprites';
import { Lineup } from '../src/ui/screens/Kickoff';
import { DataTable, type Column } from '../src/ui/screens/analytics/shared';
import { RecordPlaque } from '../src/ui/screens/analytics/RecordPlaque';
import { cupsOf, TrophyCard } from '../src/ui/screens/profile/Trophies';
import { shelfEdge, viewTop } from '../src/ui/shelf';

const BAD = /NaN|Infinity|undefined|\[object Object\]/;
const NOW = Date.UTC(2026, 11, 6, 18);
const demo = { ...generateDemo(20261206, NOW), settings: DEFAULT_SETTINGS };
const prep = prepare(demo);
const cross = computeAnalytics(prep, { ...DEFAULT_FILTERS, type: 'cross' }, 4, NOW);
const players = new Map(demo.players.map((p) => [p.id, p]));
const ids = demo.players.map((p) => p.id);
const name = (id: string) => players.get(id)!.name;
/** Sichtbarer Text ohne Auszeichnung */
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const hits = (html: string, re: RegExp) => (html.match(re) ?? []).length;

const canGame = (sides: string[][], firstDealer = 0): CanastaGame => ({
  id: 'c1', type: 'canasta', schema: 1, createdAt: 1, updatedAt: 1, finishedAt: null, status: 'active', sessionId: null,
  seats: sides[0]!.flatMap((_, k) => sides.map((s) => s[k]!)),
  config: { mode: sides[0]!.length > 1 ? 'teams' : 'single', sides, target: 5000, bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, firstDealer },
  hands: [],
});

beforeEach(() => importSnapshot(demo, 'replace'));

describe('Einmarsch vor der Partie', () => {
  const show = (g: Game, out = false) => {
    const html = renderToString(<Lineup game={g} out={out} />);
    expect(html).not.toMatch(BAD);
    return html;
  };

  it('Wizard zu dritt bis zu sechst: jede Person hat ihre Bahn, genau eine gibt zuerst', () => {
    for (let n = 3; n <= 6; n++) {
      const seats = ids.slice(0, n);
      const g = { ...wizGame(seats, [], { rounds: 60 / n, firstDealer: n - 1 }), status: 'active' as const };
      const html = show(g);
      expect(hits(html, /<section class="kick-band"/g)).toBe(n);
      for (const id of seats) expect(text(html)).toContain(name(id));
      expect(hits(text(html), /gibt zuerst/g)).toBe(1);
      // Der Geber steht in der Bahn seiner Person
      expect(text(html.split('<section class="kick-band"')[n]!)).toContain('gibt zuerst');
      expect(text(html)).toContain(`Wizard · ${60 / n} Runden`);
      expect(html).not.toContain('kick-vs');
      expect(html).toMatch(new RegExp(`aria-label="Wizard[^"]*${name(seats[0]!)}[^"]*${name(seats[n - 1]!)}`));
    }
  });

  it('Canasta: Einzel und Teams, „VS“ nur bei zwei Parteien', () => {
    for (const sides of [[[0], [1]], [[0], [1], [2]], [[0, 1], [2, 3]], [[0, 1, 2], [3, 4, 5]], [[0, 1], [2, 3], [4, 5]]]) {
      const s = sides.map((x) => x.map((i) => ids[i]!));
      const html = show(canGame(s));
      expect(hits(html, /<section class="kick-band"/g)).toBe(s.length);
      for (const id of s.flat()) expect(text(html)).toContain(name(id));
      expect(html.includes('kick-vs')).toBe(s.length === 2);
      expect(text(html)).toContain('Canasta · Ziel 5.000');
      // Im Team steht beim Geber der Name, sonst bliebe offen, wer von beiden gibt
      expect(text(html)).toContain(s[0]!.length > 1 ? `${name(s[0]![0]!)} gibt` : 'gibt zuerst');
    }
  });

  it('ohne gewertete Partie steht „erste Partie“ statt einer Zahl', () => {
    const fresh: Player = { ...demo.players[0]!, id: 'neu', name: 'Neu Dabei', initials: 'ND' };
    importSnapshot({ ...demo, players: [...demo.players, fresh] }, 'replace');
    const html = show({ ...wizGame(['neu', ids[0]!, ids[1]!], [], { rounds: 20 }), status: 'active' as const });
    expect(hits(text(html), /erste Partie/g)).toBe(1);
    expect(hits(text(html), /\d+–\d+(–\d+)? · Elo \d{4}/g)).toBe(2);
  });

  it('Ablauf: zeigen, einmal verabschieden, schließen; ein Import räumt auf', () => {
    const g = createWizardGame(ids.slice(0, 3), { rounds: 20, noEvenBids: false, blindFirstRound: false, trackTrump: false, firstDealer: 0 }, null);
    leaveKickoff();
    expect(getState().kickoff).toBeNull();
    showKickoff(g.id);
    expect(getState().kickoff).toEqual({ id: g.id, out: false });
    leaveKickoff();
    const left = getState().kickoff;
    expect(left).toEqual({ id: g.id, out: true });
    leaveKickoff();
    expect(getState().kickoff).toBe(left);
    endKickoff();
    expect(getState().kickoff).toBeNull();
    showKickoff(g.id);
    importSnapshot(demo, 'replace');
    expect(getState().kickoff).toBeNull();
  });
});

describe('Vitrine und 3D-Bilder', () => {
  const pg = (place: number, sides: number, t: number): ProfileGame => ({ gameId: `g${t}`, type: 'wizard', t, place, sides, score: 0, best: 0, win: 0, placement: 0, eloBefore: null, eloAfter: null, eloDelta: null, comboAfter: null, comboDelta: null, nightKey: null, partners: [], opponents: [], wpa: 0, detail: '' });

  it('Pokale: Gold für Siege, Silber und Bronze nur, wenn dahinter noch jemand lag; neueste zuerst', () => {
    const cups = cupsOf([pg(1, 2, 1), pg(2, 2, 2), pg(2, 3, 3), pg(3, 3, 4), pg(3, 4, 5), pg(4, 5, 6)]);
    expect(cups.map((c) => [c.g.t, c.metal])).toEqual([[5, 'bronze'], [3, 'silber'], [1, 'gold']]);
    expect(cupsOf([pg(2, 2, 1)])).toEqual([]);
  });

  it('Vitrine: so viele Goldpokale wie Siege, ohne Podestplatz keine Karte', () => {
    let seen = 0;
    for (const p of demo.players) {
      const prof = playerProfile(prep, cross, cross.extras, p.id, 4);
      if (!prof) continue;
      const cups = cupsOf(prof.games);
      const html = renderToString(<TrophyCard player={p} games={prof.games} players={players} />);
      expect(html).not.toMatch(BAD);
      if (!cups.length) {
        expect(html).toBe('');
        continue;
      }
      seen++;
      expect(cups.filter((c) => c.metal === 'gold').length).toBe(prof.games.filter((g) => g.place === 1).length);
      expect(hits(html, /aria-label="Pokal ansehen: Platz [123], /g)).toBeGreaterThan(0);
      expect(html).toContain('data-jump="Vitrine"');
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('Gravur: höchstens zwei Zeilen, kein Name geht verloren', () => {
    expect(cupLines(['Ada'])).toEqual(['Ada']);
    expect(cupLines(['Ada', 'Ben'])).toEqual(['Ada &', 'Ben']);
    expect(cupLines(['Ada', 'Ben', 'Cleo'])).toEqual(['Ada, Ben', '& Cleo']);
  });

  it('jedes Metall und jede Liga hat ein eigenes Bild, und jeder Körper zeigt es sofort', () => {
    const pics = [CROWN_PIC, ...Object.values(CREST_PIC), ...Object.values(MEDAL_PIC), ...Object.values(CUP_PIC)];
    expect(pics.length).toBe(14);
    expect(new Set(pics).size).toBe(14);
    for (const p of pics) expect(p).toMatch(/\.webp|^data:image\/webp/);
    for (const [spec, pic] of [
      [{ kind: 'cup', metal: 'gold', lines: ['Ada'], small: '', mark: GAME_MARK.wizard }, CUP_PIC.gold],
      [{ kind: 'crest', league: 'platin' }, CREST_PIC.platin],
      [{ kind: 'crown' }, CROWN_PIC],
    ] as const) {
      const html = renderToString(<Solid spec={spec as never} size={200} label="Körper" />);
      expect(html).toContain(`src="${pic}"`);
      expect(html).toContain('role="img" aria-label="Körper"');
    }
    expect(GAME_MARK.wizard.shapes.length).toBeGreaterThan(0);
    expect(GAME_MARK.canasta.shapes.length).toBeGreaterThan(0);
  });
});

describe('Duelle', () => {
  const cells = [...cross.h2h.values()].filter((c) => c.n > 0);

  it('Streifen nennen Paarung und Bilanz auch zum Vorlesen, die Naht rückt zur unterlegenen Seite', () => {
    expect(cells.length).toBeGreaterThan(4);
    for (const c of cells) {
      const html = renderToString(<DuelStrip cell={c} players={players} onClick={() => {}} />);
      expect(html).not.toMatch(BAD);
      expect(html).toContain(`aria-label="Duell ${name(c.a)} gegen ${name(c.b)}: ${c.w} zu ${c.l}${c.t ? `, ${c.t} Remis` : ''}"`);
      const at = Number(/--at:([\d.]+)%/.exec(html)![1]);
      expect(at).toBeGreaterThanOrEqual(37);
      expect(at).toBeLessThanOrEqual(63);
      expect(Math.sign(Math.round((at - 50) * 10))).toBe(Math.sign(c.w - c.l));
    }
  });

  it('Vergleich: jede gemeinsame Partie steht in der Liste', () => {
    for (const c of cells.slice(0, 24)) {
      const html = renderToString(<H2HDetail cell={c} players={players} openGame={() => {}} />);
      expect(html).not.toMatch(BAD);
      expect(hits(html, />(Sieg|Remis|Niederlage)<\/span><span class="ml-auto/g)).toBe(c.games.length);
      expect(text(html)).toContain(`${c.w}–${c.l}${c.t ? `–${c.t}` : ''}`);
    }
  });
});

describe('Ranglisten mit Medaillen', () => {
  interface Row {
    id: string;
    v: number;
  }
  const rows: Row[] = [{ id: 'a', v: 3 }, { id: 'b', v: 9 }, { id: 'c', v: 9 }, { id: 'd', v: 1 }, { id: 'e', v: 0 }];
  const table = (over: Partial<Column<Row>>, dir: 'asc' | 'desc') => {
    const columns: Column<Row>[] = [
      { key: 'name', label: 'Name', align: 'left', render: (r) => r.id },
      { key: 'v', label: 'Wert', render: (r) => r.v, sort: (r) => r.v, ...over },
    ];
    const html = renderToString(<DataTable rows={rows} columns={columns} rowKey={(r) => r.id} defaultSort={{ key: 'v', dir }} rank={() => '#123456'} />);
    return [...html.matchAll(/<tr data-flip="(\w)"(?: data-top="(\d)")?/g)].map((m) => `${m[1]}${m[2] ?? ''}`).join(' ');
  };

  it('Gleichstand teilt sich den Platz, auch aufsteigend sortiert behält jede Zeile ihre Medaille', () => {
    expect(table({}, 'desc')).toBe('b1 c1 a3 d e');
    expect(table({}, 'asc')).toBe('e d a3 b1 c1');
  });

  it('wo klein gut ist, gewinnt der kleinste Wert; ohne Wertung gibt es keine Medaillen', () => {
    expect(table({ best: 'low' }, 'asc')).toBe('e1 d2 a3 b c');
    expect(table({ best: 'none' }, 'desc')).toBe('b c a d e');
  });
});

describe('Rekordtafeln und Auswahl', () => {
  it('jede Tafel zeigt Wert, Bezeichnung und alle Beteiligten', () => {
    expect(cross.records.length).toBeGreaterThan(5);
    for (const r of cross.records) {
      const html = renderToString(<RecordPlaque r={r} players={players} onClick={() => {}} />);
      expect(html).not.toMatch(BAD);
      expect(text(html)).toContain(r.label);
      expect(text(html)).toContain(r.playerIds.map(name).join(' & '));
      expect(text(html).replace(/\s/g, '')).toContain(r.display.replace(/\s/g, ''));
    }
  });

  it('Spielwahl: genau eine Antwort ist gewählt, die Pille trägt deren Farbe', () => {
    const html = renderToString(<Plays options={[PLAY.wizard, PLAY.canasta]} value="canasta" onChange={() => {}} />);
    expect(hits(html, /role="radio"/g)).toBe(2);
    expect(html).toMatch(/aria-checked="true"[^>]*>.*?Canasta/);
    expect(hits(html, /aria-checked="true"/g)).toBe(1);
    expect(html).toContain(`--c:${PLAY.canasta.color}`);
  });
});

describe('Kategorien-Zeile', () => {
  const style = (v: Record<string, string>) => vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (k: string) => v[k] ?? '' }));
  const box = { getBoundingClientRect: () => ({ top: 60 }) } as unknown as HTMLElement;

  it('Unterkante = Seitenkopf + feste Zeilen, der wegfaltende Teil zählt nicht mit', () => {
    style({ '--shelf': '96px', '--fold': '48px' });
    expect(shelfEdge(box)).toBe(108);
    style({});
    expect(shelfEdge(box)).toBe(60);
    vi.unstubAllGlobals();
  });

  it('Funken beginnen erst unter der Zeile, außerhalb einer Seite ist das ganze Fenster frei', () => {
    style({ '--shelf': '50px' });
    expect(viewTop({ closest: () => box } as unknown as Element)).toBe(110);
    expect(viewTop({ closest: () => null } as unknown as Element)).toBe(0);
    vi.unstubAllGlobals();
  });
});
