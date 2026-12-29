/**
 * Siegerehrung nach einer Partie: Reihenfolge, Combo-Elo vorher und nachher, Liga-Wechsel und was in dieser Partie neu dazukam.
 * Es wird nichts Neues gerechnet, nur zusammengestellt, was Report-Card, Elo und Erfolge schon wissen.
 */
import { leagueOf, leagueTier, type League } from './league';
import type { Achievement } from './playerProfile';
import type { Prepared } from './prepare';
import type { ReportCard } from './report';
import type { RecordItem } from './crossAnalytics';

export interface CeremonyRow {
  place: number;
  label: string;
  playerIds: string[];
  score: number;
  /** Combo-Elo vor und nach der Partie (Team: Durchschnitt) */
  elo: { before: number; after: number } | null;
}

export interface LeagueMove {
  playerId: string;
  from: League;
  to: League;
  up: boolean;
  after: number;
}

export type Highlight =
  | { kind: 'league'; key: string; playerIds: string[]; title: string; sub: string; move: LeagueMove }
  | { kind: 'record'; key: string; playerIds: string[]; title: string; sub: string }
  | { kind: 'achievement'; key: string; playerIds: string[]; title: string; sub: string; a: Achievement };

export interface Ceremony {
  gameId: string;
  /** beste Partei zuerst */
  rows: CeremonyRow[];
  winners: CeremonyRow[];
  /** alle anderen, in der Reihenfolge des Aufdeckens: letzter Platz zuerst */
  others: CeremonyRow[];
  highlights: Highlight[];
}

/** Liga-Wechsel durch diese Partie. Die erste Partie zählt nicht: Vorher gab es noch keine Einstufung. */
export function leagueMoves(prep: Pick<Prepared, 'eloCombo' | 'eloStart'>, gameId: string): LeagueMove[] {
  const out: LeagueMove[] = [];
  for (const [playerId, e] of prep.eloCombo.perGame.get(gameId) ?? []) {
    const a = leagueTier(e.before, prep.eloStart);
    const b = leagueTier(e.after, prep.eloStart);
    if (a !== b && e.n > 0) out.push({ playerId, from: leagueOf(e.before, prep.eloStart), to: leagueOf(e.after, prep.eloStart), up: b > a, after: e.after });
  }
  return out.sort((x, y) => Number(y.up) - Number(x.up) || y.after - x.after);
}

/** Rekorde, die in einer Ehrung nichts zu suchen haben (wer will schon für den höchsten Abzug auf die Bühne) */
const QUIET = new Set(['wiz-low', 'can-ded', 'elo-wiz', 'elo-can']);
/** Erst ab so vielen Partien des Spiels ist ein Rekord mehr als „die erste Partie“ */
const RECORD_MIN = 4;

export function buildCeremony(card: ReportCard, prep: Prepared, ach: ReadonlyMap<string, readonly Achievement[]>, records: readonly RecordItem[]): Ceremony {
  const combo = prep.eloCombo.perGame.get(card.gameId);
  const rows = card.standings.map<CeremonyRow>((s) => {
    const es = s.playerIds.map((id) => combo?.get(id)).filter((e) => e !== undefined);
    const avg = (f: (e: (typeof es)[number]) => number) => es.reduce((a, e) => a + f(e), 0) / es.length;
    return { place: s.place, label: s.label, playerIds: s.playerIds, score: s.score, elo: es.length ? { before: avg((e) => e.before), after: avg((e) => e.after) } : null };
  });
  const winners = rows.filter((r) => r.place === 1);
  const inGame = new Set(rows.flatMap((r) => r.playerIds));
  const name = (id: string) => prep.nameOf(id);
  const highlights: Highlight[] = [];
  for (const m of leagueMoves(prep, card.gameId).filter((m) => m.up && inGame.has(m.playerId)))
    highlights.push({ kind: 'league', key: `l-${m.playerId}`, playerIds: [m.playerId], title: `Aufstieg in ${m.to.name}`, sub: name(m.playerId), move: m });
  const enough = (card.type === 'wizard' ? prep.wizard : prep.canasta).length >= RECORD_MIN;
  for (const r of enough ? records : [])
    if (r.gameId === card.gameId && r.playerIds.every((id) => inGame.has(id)) && !QUIET.has(r.key))
      highlights.push({ kind: 'record', key: `r-${r.key}`, playerIds: r.playerIds, title: r.label, sub: `${r.playerIds.map(name).join(' & ')} · ${r.display}` });
  const fresh = [...ach]
    .flatMap(([pid, list]) => (inGame.has(pid) ? list.filter((a) => a.unlocked && a.gameId === card.gameId).map((a) => ({ pid, a })) : []))
    .sort((x, y) => x.a.rarity - y.a.rarity || x.a.title.localeCompare(y.a.title));
  const seen = new Map<string, Extract<Highlight, { kind: 'achievement' }>>();
  for (const { pid, a } of fresh) {
    const old = seen.get(a.key);
    if (old) {
      old.playerIds.push(pid);
      old.sub = old.playerIds.map(name).join(', ');
    } else seen.set(a.key, { kind: 'achievement', key: `a-${a.key}`, playerIds: [pid], title: a.title, sub: name(pid), a });
  }
  highlights.push(...seen.values());
  return { gameId: card.gameId, rows, winners, others: rows.filter((r) => r.place !== 1).reverse(), highlights };
}
