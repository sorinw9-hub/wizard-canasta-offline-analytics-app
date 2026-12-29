import {
  DEFAULT_CANASTA_BONUSES,
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  type BackupFile,
  type DataSnapshot,
  type Game,
  type GameSession,
  type Player,
  type Settings,
} from '../domain/types';
import type { Prepared } from '../analytics/prepare';
import type { EloEntry } from './elo';
import { derivedCanasta, derivedWizard, gameTime } from '../analytics/prepare';
import { gamePhaseOf, gamePhases, PHASE_MIN_ROUNDS, plannedRounds } from '../analytics/wizardPhases';
import { placementScore } from './stats';

export function buildBackup(s: DataSnapshot, now = new Date()): BackupFile {
  return { app: 'stichwerk', schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), players: s.players, sessions: s.sessions, games: s.games, settings: s.settings };
}

export type ParseResult = { ok: true; data: DataSnapshot; stats: { players: number; games: number; sessions: number } } | { ok: false; error: string };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isIntArr = (x: unknown): x is number[] => Array.isArray(x) && x.every((v) => Number.isInteger(v));

function validPlayer(p: unknown): p is Player {
  return isObj(p) && isStr(p.id) && isStr(p.name) && isStr(p.initials) && isStr(p.color);
}
function validSession(s: unknown): s is GameSession {
  return isObj(s) && isStr(s.id) && isStr(s.name) && isStr(s.date);
}
function validGame(g: unknown): g is Game {
  if (!isObj(g) || !isStr(g.id) || !Array.isArray(g.seats) || !g.seats.every(isStr) || !isObj(g.config)) return false;
  if (!['active', 'paused', 'finished'].includes(g.status as string)) return false;
  if (g.type === 'wizard') {
    const c = g.config;
    if (!Number.isInteger(c.rounds) || typeof c.noEvenBids !== 'boolean' || !Array.isArray(g.rounds)) return false;
    const n = g.seats.length;
    const cloudOk = (c: unknown) => c === undefined || c === null || (isIntArr(c) && c.length === n && c.every((x) => x >= -1 && x <= 1));
    return (g.rounds as unknown[]).every((r) => isObj(r) && isIntArr(r.bids) && isIntArr(r.tricks) && r.bids.length === n && r.tricks.length === n && cloudOk(r.cloud));
  }
  if (g.type === 'canasta') {
    const c = g.config;
    if (!Array.isArray(c.sides) || !Array.isArray(g.hands)) return false;
    const S = (c.sides as unknown[]).length;
    return (g.hands as unknown[]).every(
      (h) =>
        isObj(h) &&
        typeof h.isDetailed === 'boolean' &&
        (h.isDetailed ? Array.isArray(h.detail) && h.detail.length === S : isIntArr(h.quick) && h.quick.length === S),
    );
  }
  return false;
}

/** Migration älterer Schemata → aktuelles Schema. (v1 ist das erste Schema; Hook für künftige Versionen.) */
export function migrateGame(g: Game): Game {
  const base = { ...g, schema: SCHEMA_VERSION, sessionId: g.sessionId ?? null, finishedAt: g.finishedAt ?? null, updatedAt: g.updatedAt ?? g.createdAt ?? Date.now() };
  if (base.type === 'wizard') return { ...base, draft: base.draft ?? null, rounds: base.rounds.map((r) => ({ ...r, trump: r.trump ?? null })) };
  return { ...base, config: { ...base.config, bonuses: { ...DEFAULT_CANASTA_BONUSES, ...base.config.bonuses }, wildCanastas: !!base.config.wildCanastas } };
}

export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Keine gültige JSON-Datei' };
  }
  if (!isObj(raw) || raw.app !== 'stichwerk') return { ok: false, error: 'Kein Stichwerk-Backup' };
  const v = Number(raw.schemaVersion);
  if (!Number.isInteger(v) || v < 1 || v > SCHEMA_VERSION) return { ok: false, error: `Nicht unterstützte Schema-Version ${String(raw.schemaVersion)}` };
  const players = Array.isArray(raw.players) ? raw.players : [];
  const sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
  const games = Array.isArray(raw.games) ? raw.games : [];
  const badP = players.filter((p) => !validPlayer(p)).length;
  const badG = games.filter((g) => !validGame(g)).length;
  const badS = sessions.filter((s) => !validSession(s)).length;
  if (badP || badG || badS) return { ok: false, error: `Ungültige Einträge: ${badP} Spieler, ${badG} Spiele, ${badS} Spielabende` };
  const pIds = new Set((players as Player[]).map((p) => p.id));
  const orphan = (games as Game[]).find((g) => g.seats.some((s) => !pIds.has(s)));
  if (orphan) return { ok: false, error: `Spiel ${orphan.id} referenziert unbekannte Spieler` };
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(isObj(raw.settings) ? (raw.settings as Partial<Settings>) : {}) };
  return {
    ok: true,
    data: { players: players as Player[], sessions: sessions as GameSession[], games: (games as Game[]).map(migrateGame), settings },
    stats: { players: players.length, games: games.length, sessions: sessions.length },
  };
}

/* --------------------------------------------------------------- CSV */

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (header: string[], rows: unknown[][]): string => [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n';

export const MATCH_HEADER = [
  'game_id', 'game_type', 'status', 'started_at', 'ended_at', 'session', 'season', 'n_players', 'mode', 'no_even_bids', 'target',
  'rounds_played', 'player_id', 'player_name', 'side', 'teammates', 'final_score', 'rank', 'placement_score', 'win_share',
  'elo_before', 'elo_after', 'elo_delta', 'elo_sigma', 'elo_learn_factor', 'combo_elo_before', 'combo_elo_after', 'combo_elo_delta', 'ended_early', 'is_demo',
  'points_early', 'points_mid', 'points_late',
];

export const ROUND_HEADER = [
  'game_id', 'game_type', 'round', 'player_id', 'player_name', 'side', 'cards', 'is_dealer', 'bid_position', 'bid', 'tricks', 'hit',
  'table_delta', 'trump', 'is_detailed', 'went_out', 'pure', 'mixed', 'wild', 'red_threes', 'melded', 'table_points', 'hand_points',
  'points', 'cumulative', 'phase', 'cloud', 'no_winner_tricks', 'estimated',
];

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Elo-Spalten: Spiel-Elo vorher/nachher/Δ, σ nach der Partie, Lernfaktor der Einspielphase, Combo-Elo vorher/nachher/Δ (2 Nachkommastellen) */
const eloCells = (e: EloEntry | undefined, x: EloEntry | undefined): unknown[] => [
  e ? r2(e.before) : '',
  e ? r2(e.after) : '',
  e ? r2(e.delta) : '',
  e ? r2(e.rdAfter) : '',
  e ? r2(e.parts.lambda) : '',
  x ? r2(x.before) : '',
  x ? r2(x.after) : '',
  x ? r2(x.delta) : '',
];

export function exportCsv(games: readonly Game[], prep: Prepared): { matches: string; rounds: string } {
  const mRows: unknown[][] = [];
  const rRows: unknown[][] = [];
  const iso = (t: number | null) => (t ? new Date(t).toISOString() : '');
  const sorted = [...games].sort((a, b) => gameTime(a) - gameTime(b));
  for (const g of sorted) {
    const sess = g.sessionId ? prep.sessions.get(g.sessionId) : undefined;
    // Nachgetragene Partien wurden später angelegt als gespielt: dann gibt es keinen echten Beginn
    const started = g.finishedAt !== null && g.createdAt > g.finishedAt ? null : g.createdAt;
    const common = [g.id, g.type, g.status, iso(started), iso(g.finishedAt), sess?.name ?? '', sess?.season ?? '', g.seats.length];
    if (g.type === 'wizard') {
      const d = derivedWizard(g);
      const elo = prep.eloWizard.perGame.get(g.id);
      const combo = prep.eloCombo.perGame.get(g.id);
      const planned = plannedRounds(g);
      const phases = gamePhases(d, planned);
      const phasePts = (s: number) => [0, 1, 2].map((i) => (phases[i]?.rounds ? phases[i]!.points[s]! : ''));
      g.seats.forEach((pid, s) => {
        const e = elo?.get(pid);
        const x = combo?.get(pid);
        mRows.push([...common, 'single', g.config.noEvenBids, '', d.rounds.length, pid, prep.nameOf(pid), s, '', d.totals[s], d.ranks[s], d.placement[s], d.winShares[s], ...eloCells(e, x), !!g.endedEarly, !!g.isDemo, ...phasePts(s)]);
      });
      d.rounds.forEach((rd) =>
        g.seats.forEach((pid, s) =>
          rRows.push([g.id, 'wizard', rd.r + 1, pid, prep.nameOf(pid), s, rd.k, s === rd.dealer, rd.positions[s], rd.bids[s], rd.tricks[s], rd.hits[s], rd.tableDelta, rd.trump ?? '', '', '', '', '', '', '', '', '', '', rd.points[s], rd.cumulative[s], planned >= PHASE_MIN_ROUNDS ? gamePhaseOf(rd.r, planned) : '', rd.cloud ? rd.cloud[s] : '', rd.noWinner, rd.estimated]),
        ),
      );
    } else {
      const d = derivedCanasta(g);
      const elo = prep.eloCanasta.perGame.get(g.id);
      const combo = prep.eloCombo.perGame.get(g.id);
      const S = g.config.sides.length;
      g.config.sides.forEach((side, si) =>
        side.forEach((pid) => {
          const e = elo?.get(pid);
          const x = combo?.get(pid);
          mRows.push([...common, g.config.mode, '', g.config.target ?? 'open', d.hands.length, pid, prep.nameOf(pid), si, side.filter((x) => x !== pid).map(prep.nameOf).join(' & '), d.totals[si], d.ranks[si], placementScore(d.ranks[si]!, S), d.winShares[si], ...eloCells(e, x), !!g.endedEarly, !!g.isDemo, '', '', '']);
        }),
      );
      d.hands.forEach((h) =>
        g.config.sides.forEach((side, si) => {
          const det = h.detail?.[si];
          side.forEach((pid) =>
            rRows.push([g.id, 'canasta', h.h + 1, pid, prep.nameOf(pid), si, '', '', '', '', '', '', '', '', h.isDetailed, det?.out ?? '', det?.pure ?? '', det?.mixed ?? '', det?.wild ?? '', det?.redThrees ?? '', det?.melded ?? '', det?.table ?? '', det?.hand ?? '', h.scores[si], h.after[si], '', '', '', '']),
          );
        }),
      );
    }
  }
  return { matches: toCsv(MATCH_HEADER, mRows), rounds: toCsv(ROUND_HEADER, rRows) };
}
