/** Partien verwalten: nachtragen, Datum ändern, weiterspielen, Runden wieder öffnen, Spielabende – und die Erkennung des Claude-Speichers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS, type CanastaGame, type WizardConfig, type WizardGame } from '../src/domain/types';
import { buildBackup, parseBackup } from '../src/engine/io';
import { deriveWizard } from '../src/engine/wizard';
import { wizGame } from '../src/selftest/unit';
import { inArtifact, probeCapability, within } from '../src/store/runtime';
import {
  addSession,
  canUndo,
  createCanastaGame,
  createWizardGame,
  deleteSession,
  finishGame,
  getGame,
  getState,
  importSnapshot,
  resumeFinished,
  setGameDate,
  undo,
  updateGame,
  updateSession,
} from '../src/store/store';
import { addHand, appendRound, canResume, commitRound, editRound, removeHand, reopenLastRound, resumeGame, setCloud, setTricks, toPhase } from '../src/store/transitions';

const CFG: WizardConfig = { rounds: 3, noEvenBids: true, blindFirstRound: false, trackTrump: false, firstDealer: 0 };
const SEATS = ['a', 'b', 'c'];
const R = [
  { bids: [1, 0, 0], tricks: [1, 0, 0], trump: null },
  { bids: [1, 0, 0], tricks: [2, 0, 0], trump: null },
  { bids: [1, 1, 0], tricks: [1, 1, 1], trump: null },
];
const PAST = Date.UTC(2026, 10, 3, 19, 0);
const ok = <T,>(x: T | { errors: string[] }): T => {
  if (x && typeof x === 'object' && 'errors' in x) throw new Error((x as { errors: string[] }).errors.join());
  return x as T;
};
const wiz = (id: string) => getGame(id) as WizardGame;

beforeEach(() => importSnapshot({ players: [], sessions: [], games: [], settings: DEFAULT_SETTINGS }, 'replace'));

describe('Partie nachtragen', () => {
  it('läuft mit dem Spielzeitpunkt weiter und zählt nach dem Ende ab diesem Datum', () => {
    const g = createWizardGame(SEATS, CFG, null, { playedAt: PAST, fromSheet: true });
    expect([g.playedAt, g.fromSheet, g.finishedAt]).toEqual([PAST, true, null]);
    for (const rd of R) updateGame<WizardGame>(g.id, (x) => ok(appendRound(x, rd)).game);
    finishGame(g.id);
    const done = wiz(g.id);
    expect([done.status, done.finishedAt, done.playedAt]).toEqual(['finished', PAST, undefined]);
    expect(getState().reportFor).toBe(g.id);
    expect(deriveWizard(done).totals).toEqual([30 - 10 + 30, 20 + 20 + 30, 20 + 20 - 10]);
  });

  it('ohne Datum zählt das echte Ende, das Datum bleibt änderbar', () => {
    const g = createCanastaGame(['a', 'b'], { mode: 'single', sides: [['a'], ['b']], target: 5000, bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, firstDealer: 0 }, null);
    expect('playedAt' in g).toBe(false);
    setGameDate(g.id, PAST);
    expect(getGame(g.id)!.playedAt).toBe(PAST);
    const t0 = Date.now();
    updateGame(g.id, ({ playedAt, ...x }) => (void playedAt, x) as CanastaGame);
    finishGame(g.id, true);
    expect(getGame(g.id)!.finishedAt).toBeGreaterThanOrEqual(t0);
    setGameDate(g.id, PAST);
    expect([getGame(g.id)!.finishedAt, getGame(g.id)!.playedAt]).toEqual([PAST, undefined]);
  });
});

describe('Weiterspielen und wieder öffnen', () => {
  const early: WizardGame = { ...wizGame(SEATS, R.slice(0, 2), { rounds: 3 }, 'w', PAST), endedEarly: true };
  const full: WizardGame = wizGame(SEATS, R, { rounds: 3 }, 'w', PAST);

  it('nur Partien, denen noch Runden fehlen', () => {
    expect([canResume(early), canResume(full), canResume({ ...early, status: 'active' })]).toEqual([true, false, false]);
    expect(resumeGame(full)).toBe(full);
    const g = resumeGame(early);
    expect([g.status, g.finishedAt, g.endedEarly, g.playedAt]).toEqual(['active', null, undefined, undefined]);
    expect(g.draft).toMatchObject({ phase: 'bid', bids: [null, null, null] });
  });

  it('korrigierte und nachgetragene Partien behalten ihr Datum', () => {
    expect(reopenLastRound(full).playedAt).toBe(PAST);
    expect(resumeGame({ ...early, fromSheet: true }).playedAt).toBe(PAST);
  });

  it('beendet → weiterspielen → beenden über den Speicher', () => {
    importSnapshot({ players: [], sessions: [], games: [early], settings: DEFAULT_SETTINGS }, 'replace');
    resumeFinished('w');
    expect(wiz('w').status).toBe('active');
    updateGame<WizardGame>('w', (x) => ok(appendRound(x, R[2]!)).game);
    finishGame('w');
    expect(wiz('w').finishedAt!).toBeGreaterThan(PAST);
    expect(wiz('w').endedEarly).toBeUndefined();
  });

  it('Canasta: läuft bis zum Punkteziel, Hand löschen öffnet die Partie mit altem Datum', () => {
    const hand = (x: number, y: number) => ({ isDetailed: false, detail: null, quick: [x, y] });
    const base = createCanastaGame(['a', 'b'], { mode: 'single', sides: [['a'], ['b']], target: 1000, bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, firstDealer: 0 }, null);
    const one = addHand(base, hand(400, 300));
    const two = addHand(one.game, hand(700, 100));
    expect([one.finished, two.finished]).toEqual([false, true]);
    const done: CanastaGame = { ...two.game, status: 'finished', finishedAt: PAST };
    expect(canResume(done)).toBe(false);
    const open = removeHand(done, 1);
    expect([open.status, open.playedAt, open.hands.length]).toEqual(['active', PAST, 1]);
    expect(canResume({ ...one.game, status: 'finished', finishedAt: PAST, endedEarly: true })).toBe(true);
  });

  it('Rückgängig nimmt auch das Spielende zurück', () => {
    const g = createWizardGame(SEATS, { ...CFG, rounds: 1 }, null);
    updateGame<WizardGame>(g.id, (x) => ok(appendRound(x, R[0]!)).game);
    finishGame(g.id);
    const n = getState().settings.finishedSinceExport;
    expect(canUndo(g.id)).toBe(true);
    undo(g.id);
    expect(wiz(g.id).status).toBe('active');
    expect(getState().settings.finishedSinceExport).toBe(n - 1);
  });
});

describe('Wolke in gespeicherten Runden', () => {
  it('Ansage → Wolke → Runde → wieder öffnen → Backup: nichts geht verloren', () => {
    const start = createWizardGame(SEATS, CFG, null);
    let g: WizardGame = { ...start, draft: { phase: 'bid', bids: [0, 0, 0], tricks: [null, null, null], trump: null } };
    g = setCloud(toPhase(g, 'tricks'), 1, 1);
    for (const [s, t] of [0, 1, 0].entries()) g = setTricks(g, s, t);
    const done = commitRound(g)!.game;
    expect(done.rounds[0]).toMatchObject({ bids: [0, 1, 0], tricks: [0, 1, 0], cloud: [0, 1, 0] });
    const again = reopenLastRound(done);
    expect(again.draft).toMatchObject({ phase: 'tricks', bids: [0, 1, 0], cloud: [0, 1, 0] });
    // Wolke zurücknehmen: die ursprüngliche Ansage gilt wieder, die Runde trägt kein Wolken-Feld mehr
    const without = commitRound(setCloud(again, 1, 0))!.game;
    expect(without.rounds[0]!.bids).toEqual([0, 0, 0]);
    expect('cloud' in without.rounds[0]!).toBe(false);
    const back = parseBackup(JSON.stringify(buildBackup({ players: SEATS.map((id) => ({ id, name: id, initials: id, color: '#338CED', createdAt: 1 })), sessions: [], games: [done], settings: DEFAULT_SETTINGS })));
    expect(back.ok && (back.data.games[0] as WizardGame).rounds).toEqual(done.rounds);
  });

  it('Korrektur prüft die Wolke: höchstens ±1, ursprüngliche Ansage zwischen 0 und k', () => {
    const g = wizGame(SEATS, R, { rounds: 3 }, 'w', PAST);
    const rd = (cloud: number[]) => ({ ...g.rounds[1]!, cloud });
    expect('game' in editRound(g, 1, rd([1, 0, 0]))).toBe(true);
    expect('errors' in editRound(g, 1, rd([2, 0, 0]))).toBe(true);
    expect('errors' in editRound(g, 1, rd([0, 1, 0]))).toBe(true); // 0 gewertet, −1 angesagt gibt es nicht
  });
});

describe('Spielabende', () => {
  it('umbenennen, Datum und Saison ändern; Löschen behält die Partien', () => {
    const s = addSession({ name: 'Spielabend 25.12.', date: '2026-12-25', season: '2026' });
    const g = createWizardGame(SEATS, CFG, s.id);
    updateSession(s.id, { name: '  Weihnachten ', date: '2026-12-26', season: ' ' });
    expect(getState().sessions).toEqual([{ ...s, name: 'Weihnachten', date: '2026-12-26', season: undefined }]);
    updateSession(s.id, { name: '  ', date: '2026-12-26' });
    expect(getState().sessions[0]!.name).toBe('2026-12-26');
    deleteSession(s.id);
    expect(getState().sessions).toEqual([]);
    expect(getGame(g.id)!.sessionId).toBeNull();
  });
});

describe('Claude-Speicher: „gibt es nicht“ und „antwortet nicht“ sind verschieden', () => {
  const claude = (use: (name: string) => Promise<unknown>) => vi.stubGlobal('window', { claude: { use } });
  afterEach(() => vi.unstubAllGlobals());

  it('null = nicht vorhanden, undefined = keine Antwort', async () => {
    expect(inArtifact()).toBe(false);
    expect(await probeCapability('db')).toBeNull();
    claude(async () => null);
    expect(await probeCapability('db')).toBeNull();
    claude(async () => ({ x: 1 }));
    expect(await probeCapability('db')).toEqual({ x: 1 });
    claude(() => new Promise(() => {}));
    expect(await probeCapability('db', 20)).toBeUndefined();
    claude(() => Promise.reject({ code: 'not_granted' }));
    expect(await probeCapability('db')).toBeNull();
    claude(() => Promise.reject({ code: 'unavailable' }));
    expect(await probeCapability('db')).toBeUndefined();
  });

  it('within gibt das Ergebnis weiter oder nach Ablauf undefined', async () => {
    expect(await within(Promise.resolve(5), 50)).toBe(5);
    expect(await within(new Promise<number>(() => {}), 10)).toBeUndefined();
    await expect(within(Promise.reject(new Error('x')), 50)).rejects.toThrow('x');
  });
});
