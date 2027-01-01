import { useSyncExternalStore } from 'react';
import {
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  type CanastaConfig,
  type CanastaGame,
  type DataSnapshot,
  type Game,
  type GameSession,
  type Player,
  type Settings,
  type WizardConfig,
  type WizardGame,
} from '../domain/types';
import { suggestInitials } from '../domain/initials';
import { generateDemo, uid } from '../engine/demo';
import { emptyDraft } from '../engine/wizard';
import { openCloudPersistence, type CloudEvents, type RemoteChange } from './cloudDb';
import { openPersistence, requestPersistentStorage, type Persistence } from './db';
import { inArtifact, waitForRuntime } from './runtime';
import { resumeGame } from './transitions';

export interface AppState extends DataSnapshot {
  loaded: boolean;
  /** Claude-Speicher antwortet langsam bzw. ließ sich nicht lesen */
  loadIssue: 'slow' | 'failed' | null;
  persistence: Persistence['kind'] | null;
  saveError: string | null;
  /** Änderungen anderer Geräte kommen automatisch an (nur Claude-Speicher) */
  live: boolean;
  /** Spiel-ID, deren Report-Card angezeigt werden soll */
  reportFor: string | null;
  /** Spiel-ID, für die gerade die Siegerehrung läuft (danach folgt die Report-Card) */
  celebrate: { id: string; auto: boolean } | null;
  /** Schlüssel des Spielabends, dessen Rückblick gerade läuft */
  recap: string | null;
  /** Einmarsch vor einer neuen Partie; `out`: Die Bahnen öffnen sich schon, dahinter beginnt das Spiel */
  kickoff: { id: string; out: boolean } | null;
}

let state: AppState = {
  loaded: false,
  loadIssue: null,
  persistence: null,
  saveError: null,
  live: false,
  reportFor: null,
  celebrate: null,
  recap: null,
  kickoff: null,
  players: [],
  sessions: [],
  games: [],
  settings: { ...DEFAULT_SETTINGS },
};
let db: Persistence | null = null;
const listeners = new Set<() => void>();
const undoStacks = new Map<string, Game[]>();
const UNDO_LIMIT = 40;

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function persist(p: Promise<void> | undefined) {
  p?.then(
    () => state.saveError && set({ saveError: null }),
    (e: unknown) => set({ saveError: `Speicherfehler: ${e instanceof Error ? e.message : String(e)}` }),
  );
}

export const getState = () => state;
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

/* ------------------------------------------------------ Live-Abgleich */

export type SyncNote = { kind: 'conflict'; game: Game } | { kind: 'remote'; change: RemoteChange };
const syncListeners = new Set<(n: SyncNote) => void>();
/** Meldet übernommene Änderungen anderer Geräte (für Hinweise in der Oberfläche). */
export const onSync = (cb: (n: SyncNote) => void) => {
  syncListeners.add(cb);
  return () => void syncListeners.delete(cb);
};

/** Übernimmt Änderungen anderer Geräte in den Zustand. Schreibt nie zurück. */
export function applyRemote(c: RemoteChange) {
  const patch: Partial<AppState> = {};
  if (c.players) patch.players = c.players;
  if (c.sessions) patch.sessions = c.sessions;
  if (c.settings) patch.settings = c.settings;
  if (c.games.length || c.removed.length) {
    const inc = new Map(c.games.map((g) => [g.id, g]));
    const gone = new Set(c.removed);
    const known = new Set(state.games.map((g) => g.id));
    patch.games = [...state.games.filter((g) => !gone.has(g.id)).map((g) => inc.get(g.id) ?? g), ...c.games.filter((g) => !known.has(g.id))];
    // Rückgängig würde sonst den Stand vor der fremden Änderung zurückholen
    for (const id of [...inc.keys(), ...gone]) undoStacks.delete(id);
    if (state.reportFor && gone.has(state.reportFor)) patch.reportFor = null;
    if (state.celebrate && gone.has(state.celebrate.id)) patch.celebrate = null;
  }
  set(patch);
}

const cloudEvents: CloudEvents = {
  remote(change) {
    applyRemote(change);
    for (const l of syncListeners) l({ kind: 'remote', change });
  },
  conflict(game) {
    applyRemote({ games: [game], removed: [] });
    for (const l of syncListeners) l({ kind: 'conflict', game });
  },
  sync: (live) => state.live !== live && set({ live }),
  trouble: (saveError) => state.saveError !== saveError && set({ saveError }),
  slow: () => !state.loaded && set({ loadIssue: 'slow' }),
};

/** Merkt sich auf diesem Gerät, dass Partien im Claude-Speicher liegen (best effort, localStorage kann gesperrt sein). */
const CLOUD_FLAG = 'stichwerk.cloud';
function usedCloud(): boolean {
  try {
    return localStorage.getItem(CLOUD_FLAG) === '1';
  } catch {
    return false;
  }
}
function rememberCloud() {
  try {
    localStorage.setItem(CLOUD_FLAG, '1');
  } catch {
    /* gesperrt */
  }
}

let starting = false;
export async function initStore(opts: { local?: boolean } = {}): Promise<void> {
  if (starting || state.loaded) return;
  starting = true;
  try {
    await openStore(!!opts.local);
  } finally {
    starting = false;
  }
}

async function openStore(local: boolean): Promise<void> {
  set({ loadIssue: null });
  // Im Claude-Artefakt-Viewer: privater Claude-Speicher je Person; sonst (Offline-Datei) IndexedDB
  const cloud = !local && (await waitForRuntime()) ? await openCloudPersistence(cloudEvents) : null;
  // „Gibt es hier nicht“ trotz früherer Nutzung heißt meist: abgemeldet oder gerade gestört – dann nicht kommentarlos leer starten
  if (cloud === 'failed' || (!cloud && !local && inArtifact() && usedCloud())) {
    set({ loadIssue: 'failed' });
    return;
  }
  if (cloud) {
    db = cloud.p;
    rememberCloud();
    set({ ...cloud.snap, loaded: true, loadIssue: null, persistence: 'cloud' });
    return;
  }
  db = await openPersistence();
  const snap = await db.loadAll();
  set({ ...snap, loaded: true, persistence: db.kind });
  const granted = await requestPersistentStorage();
  if (granted !== state.settings.persistGranted) updateSettings({ persistGranted: granted });
}

/* ------------------------------------------------------------ Spieler */

/** Validierte kategoriale Palette (Dark, Oberfläche #111827): Lightness-Band, Chroma, CVD ΔE ≥ 10, Kontrast ≥ 3:1. Reihenfolge = CVD-Sicherheit. */
export const PLAYER_COLORS = ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263'];
/** Zusätzliche, frei wählbare Farben (nicht Teil der validierten Reihenfolge) */
export const EXTRA_COLORS = ['#22D3EE', '#A3E635', '#F472B6', '#94A3B8'];

/** Erste Farbe der validierten Reihenfolge, die noch kein aktiver Spieler trägt (sonst die am seltensten vergebene). */
export function nextPlayerColor(players: readonly Player[]): string {
  const used = new Map<string, number>();
  for (const p of players) if (!p.archived) used.set(p.color.toUpperCase(), (used.get(p.color.toUpperCase()) ?? 0) + 1);
  let best = PLAYER_COLORS[0]!;
  let bestN = Infinity;
  for (const c of PLAYER_COLORS) {
    const k = used.get(c.toUpperCase()) ?? 0;
    if (k < bestN) {
      best = c;
      bestN = k;
    }
  }
  return best;
}

export function addPlayer(input: { name: string; initials?: string; color?: string; notes?: string }): Player {
  const p: Player = {
    id: uid(),
    name: input.name.trim(),
    initials: (input.initials?.trim() || suggestInitials(input.name, state.players.map((p) => p.initials))).slice(0, 3).toUpperCase(),
    color: input.color ?? nextPlayerColor(state.players),
    notes: input.notes?.trim() || undefined,
    createdAt: Date.now(),
  };
  set({ players: [...state.players, p] });
  persist(db?.put('players', p));
  return p;
}

export function updatePlayer(id: string, patch: Partial<Omit<Player, 'id'>>) {
  const players = state.players.map((p) => (p.id === id ? { ...p, ...patch } : p));
  set({ players });
  const p = players.find((x) => x.id === id);
  if (p) persist(db?.put('players', p));
}

/** Löscht Spieler ohne Partien; Spieler mit Partien werden archiviert. */
export function deletePlayer(id: string): 'deleted' | 'archived' {
  if (state.games.some((g) => g.seats.includes(id))) {
    updatePlayer(id, { archived: true });
    return 'archived';
  }
  set({ players: state.players.filter((p) => p.id !== id) });
  persist(db?.remove('players', id));
  return 'deleted';
}

/* ------------------------------------------------------- Spielabende */

export function addSession(input: { name: string; date: string; season?: string }): GameSession {
  const s: GameSession = { id: uid(), name: input.name.trim() || input.date, date: input.date, season: input.season?.trim() || undefined, createdAt: Date.now() };
  set({ sessions: [...state.sessions, s] });
  persist(db?.put('sessions', s));
  return s;
}

export function updateSession(id: string, patch: { name: string; date: string; season?: string }) {
  const sessions = state.sessions.map((s) => (s.id === id ? { ...s, name: patch.name.trim() || patch.date, date: patch.date, season: patch.season?.trim() || undefined } : s));
  set({ sessions });
  const s = sessions.find((x) => x.id === id);
  if (s) persist(db?.put('sessions', s));
}
export function deleteSession(id: string) {
  const affected = state.games.filter((g) => g.sessionId === id).map((g) => ({ ...g, sessionId: null }));
  const games = state.games.map((g) => (g.sessionId === id ? { ...g, sessionId: null } : g));
  set({ sessions: state.sessions.filter((s) => s.id !== id), games });
  persist(db?.bulk([{ store: 'sessions', del: id }, ...affected.map((g) => ({ store: 'games' as const, put: g }))]));
}

/* -------------------------------------------------------------- Spiele */

function putGame(g: Game) {
  set({ games: state.games.some((x) => x.id === g.id) ? state.games.map((x) => (x.id === g.id ? g : x)) : [...state.games, g] });
  persist(db?.put('games', g));
}

/** Nachtrag: wann wirklich gespielt wurde, bei Wizard auf Wunsch mit Eingabe vom Zettel */
export interface BackfillOptions {
  playedAt?: number;
  fromSheet?: boolean;
}

export function createWizardGame(seats: string[], config: WizardConfig, sessionId: string | null, back: BackfillOptions = {}): WizardGame {
  const now = Date.now();
  const g: WizardGame = {
    id: uid(),
    type: 'wizard',
    schema: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
    status: 'active',
    sessionId,
    seats,
    config,
    rounds: [],
    draft: emptyDraft(seats.length),
    ...(back.playedAt !== undefined ? { playedAt: back.playedAt } : {}),
    ...(back.fromSheet ? { fromSheet: true } : {}),
  };
  putGame(g);
  return g;
}

export function createCanastaGame(seats: string[], config: CanastaConfig, sessionId: string | null, back: BackfillOptions = {}): CanastaGame {
  const now = Date.now();
  const g: CanastaGame = {
    id: uid(),
    type: 'canasta',
    schema: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
    status: 'active',
    sessionId,
    seats,
    config,
    hands: [],
    ...(back.playedAt !== undefined ? { playedAt: back.playedAt } : {}),
  };
  putGame(g);
  return g;
}

export const getGame = (id: string) => state.games.find((g) => g.id === id);

/** Aktualisiert ein Spiel (mit Undo-Snapshot). */
export function updateGame<T extends Game>(id: string, fn: (g: T) => T, opts: { undo?: boolean } = { undo: true }): T | null {
  const prev = getGame(id) as T | undefined;
  if (!prev) return null;
  const next = fn(prev);
  if (next === prev) return prev;
  if (opts.undo !== false) {
    const st = undoStacks.get(id) ?? [];
    st.push(prev);
    if (st.length > UNDO_LIMIT) st.shift();
    undoStacks.set(id, st);
  }
  putGame(next);
  return next;
}

export const canUndo = (id: string) => (undoStacks.get(id)?.length ?? 0) > 0;

export function undo(id: string): boolean {
  const st = undoStacks.get(id);
  const prev = st?.pop();
  if (!prev) return false;
  const cur = getGame(id);
  // Wenn das Rückgängigmachen ein Spielende zurücknimmt, Export-Zähler korrigieren
  if (cur?.status === 'finished' && prev.status !== 'finished') {
    updateSettings({ finishedSinceExport: Math.max(0, state.settings.finishedSinceExport - 1) });
  }
  // Neuer Zeitstempel: Auch Rückgängig ist eine Änderung, die andere Geräte übernehmen sollen
  putGame({ ...prev, updatedAt: Date.now() });
  return true;
}

export function finishGame(id: string, endedEarly = false) {
  const g = getGame(id);
  if (!g || g.status === 'finished') return;
  updateGame(id, (x) => {
    const { playedAt, ...rest } = x;
    return { ...rest, status: 'finished', finishedAt: playedAt ?? Date.now(), updatedAt: Date.now(), endedEarly: endedEarly || undefined, ...(x.type === 'wizard' ? { draft: null } : {}) } as Game;
  });
  updateSettings({ finishedSinceExport: state.settings.finishedSinceExport + 1 });
  // Nachgetragene Partien (vom Zettel oder mit altem Datum) gehen direkt zum Report
  set({ reportFor: id, celebrate: g.playedAt === undefined && !(g.type === 'wizard' && g.fromSheet) ? { id, auto: true } : null });
}

/** Ändert, wann eine Partie gespielt wurde. Verlauf, Spielabende und die Reihenfolge der Elo-Berechnung richten sich danach. */
export function setGameDate(id: string, t: number) {
  updateGame(id, (g) => (g.status === 'finished' ? { ...g, finishedAt: t, updatedAt: Date.now() } : { ...g, playedAt: t, updatedAt: Date.now() }));
}

/** Stirnrunde (Runde 1 verdeckt) nachträglich an- oder ausschalten. Ändert nur die Auswertung von Runde 1, nicht Punkte oder Elo. */
export function setStirnrunde(ids: readonly string[], on: boolean) {
  for (const id of ids)
    updateGame(id, (g) => (g.type !== 'wizard' || g.config.blindFirstRound === on ? g : { ...g, config: { ...g.config, blindFirstRound: on }, updatedAt: Date.now() }), { undo: false });
}

/** Vorzeitig beendete Partie weiterspielen (der Report verschwindet, die Partie zählt erst nach dem nächsten Ende wieder) */
export function resumeFinished(id: string) {
  updateGame(id, (g) => resumeGame(g));
}

export function setGameStatus(id: string, status: 'active' | 'paused') {
  updateGame(id, (g) => ({ ...g, status, updatedAt: Date.now() }), { undo: false });
}

export function deleteGame(id: string) {
  undoStacks.delete(id);
  set({ games: state.games.filter((g) => g.id !== id), reportFor: state.reportFor === id ? null : state.reportFor, celebrate: state.celebrate?.id === id ? null : state.celebrate });
  persist(db?.remove('games', id));
}

export const showReport = (id: string | null) => set({ reportFor: id, celebrate: null });
/** Siegerehrung starten (noch einmal ansehen) oder beenden */
export const showCeremony = (id: string | null) => set({ celebrate: id === null ? null : { id, auto: false } });

/** Rückblick auf einen Spielabend starten oder schließen */
export const showRecap = (key: string | null) => set({ recap: key });

/** Einmarsch der Spieler vor einer neuen Partie */
export const showKickoff = (id: string) => set({ kickoff: { id, out: false } });
export const leaveKickoff = () => {
  if (state.kickoff && !state.kickoff.out) set({ kickoff: { ...state.kickoff, out: true } });
};
export const endKickoff = () => {
  if (state.kickoff) set({ kickoff: null });
};

/* ------------------------------------------------------- Einstellungen */

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  set({ settings });
  persist(db?.putSettings(settings));
}

export function markExported() {
  updateSettings({ lastExportAt: Date.now(), finishedSinceExport: 0, backupSnooze: undefined });
}

/* ---------------------------------------------------------------- Demo */

export function setDemo(active: boolean) {
  if (active) {
    removeDemoData();
    const d = generateDemo(20261206, Date.now());
    set({ players: [...state.players, ...d.players], sessions: [...state.sessions, ...d.sessions], games: [...state.games, ...d.games] });
    persist(
      db?.bulk([
        ...d.players.map((p) => ({ store: 'players' as const, put: p })),
        ...d.sessions.map((s) => ({ store: 'sessions' as const, put: s })),
        ...d.games.map((g) => ({ store: 'games' as const, put: g })),
      ]),
    );
  } else removeDemoData();
  updateSettings({ demoActive: active });
}

/**
 * Entfernt alle Demo-Daten rückstandslos. Demo-Spieler, die in echten Partien verwendet wurden,
 * bleiben erhalten und werden zu echten Spielern (keine verwaisten Referenzen).
 */
export function removeDemoData() {
  const games = state.games.filter((g) => !g.isDemo);
  const used = new Set(games.flatMap((g) => g.seats));
  const keepPlayers = state.players.filter((p) => !p.isDemo || used.has(p.id)).map((p) => (p.isDemo ? { ...p, isDemo: undefined } : p));
  const keptSessionIds = new Set(games.map((g) => g.sessionId));
  const sessions = state.sessions.filter((s) => !s.isDemo || keptSessionIds.has(s.id)).map((s) => (s.isDemo ? { ...s, isDemo: undefined } : s));
  const delGames = state.games.filter((g) => g.isDemo).map((g) => g.id);
  const delPlayers = state.players.filter((p) => p.isDemo && !used.has(p.id)).map((p) => p.id);
  const delSessions = state.sessions.filter((s) => s.isDemo && !keptSessionIds.has(s.id)).map((s) => s.id);
  const before = new Set<Player>(state.players);
  const converted = keepPlayers.filter((p) => !before.has(p));
  for (const id of delGames) undoStacks.delete(id);
  set({ games, players: keepPlayers, sessions });
  persist(
    db?.bulk([
      ...delGames.map((id) => ({ store: 'games' as const, del: id })),
      ...delPlayers.map((id) => ({ store: 'players' as const, del: id })),
      ...delSessions.map((id) => ({ store: 'sessions' as const, del: id })),
      ...converted.map((p) => ({ store: 'players' as const, put: p })),
      ...sessions.map((s) => ({ store: 'sessions' as const, put: s })),
    ]),
  );
}

/* -------------------------------------------------------------- Import */

export function importSnapshot(data: DataSnapshot, mode: 'replace' | 'merge') {
  undoStacks.clear();
  if (mode === 'replace') {
    const settings = { ...data.settings, persistGranted: state.settings.persistGranted, finishedSinceExport: 0, lastExportAt: Date.now(), backupSnooze: undefined };
    set({ players: data.players, sessions: data.sessions, games: data.games, settings, reportFor: null, celebrate: null, recap: null, kickoff: null });
    persist(db?.replaceAll({ ...data, settings }));
    return;
  }
  const byId = <T extends { id: string }>(cur: T[], inc: T[]) => {
    const m = new Map(cur.map((x) => [x.id, x]));
    for (const x of inc) m.set(x.id, x);
    return [...m.values()];
  };
  const players = byId(state.players, data.players);
  const sessions = byId(state.sessions, data.sessions);
  const games = byId(state.games, data.games);
  set({ players, sessions, games });
  persist(
    db?.bulk([
      ...data.players.map((p) => ({ store: 'players' as const, put: p })),
      ...data.sessions.map((s) => ({ store: 'sessions' as const, put: s })),
      ...data.games.map((g) => ({ store: 'games' as const, put: g })),
    ]),
  );
}

export function wipeAll() {
  undoStacks.clear();
  const settings = { ...DEFAULT_SETTINGS, persistGranted: state.settings.persistGranted };
  set({ players: [], sessions: [], games: [], settings, reportFor: null, celebrate: null, recap: null, kickoff: null });
  persist(db?.replaceAll({ players: [], sessions: [], games: [], settings }));
}
