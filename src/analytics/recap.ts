/**
 * Abend-Rückblick: Partien, Combo-Elo über den Abend, beste Momente und Liga-Stand eines Spielabends.
 * Es wird nichts neu gewertet, nur zusammengestellt, was Partien, Elo und Spielabend-Liga schon wissen.
 */
import { longestRun } from '../engine/stats';
import { maxDeficit } from './canastaAnalytics';
import { NIGHT_MIN_GAMES, type GameNight } from './crossExtras';
import { count, deNum } from './format';
import type { CanEntry, Prepared, WizEntry } from './prepare';

export interface RecapGame {
  gameId: string;
  type: 'wizard' | 'canasta';
  t: number;
  /** alle auf Platz 1 */
  winners: string[];
  score: number;
  /** Vorsprung auf den Zweiten (0 = Gleichstand) */
  margin: number;
}

export interface RecapMove {
  playerId: string;
  /** Combo-Elo vor der ersten und nach jeder Partie des Abends */
  path: number[];
  delta: number;
}

export interface RecapMoment {
  key: 'comeback' | 'close' | 'swing' | 'hand' | 'round' | 'hits' | 'streak' | 'clear';
  type: 'wizard' | 'canasta';
  title: string;
  value: string;
  sub: string;
  playerIds: string[];
  /** zweite Partei bei der knappsten Partie; steht auch am Ende von `playerIds` */
  rival?: string[];
  gameId: string;
}

export interface Recap {
  night: GameNight;
  games: RecapGame[];
  /** größter Gewinn zuerst */
  moves: RecapMove[];
  moments: RecapMoment[];
  /** Dauer vom Start der ersten bis zum Ende der letzten Partie; null, wenn nachgetragen oder unplausibel */
  minutes: number | null;
}

interface Candidate extends RecapMoment {
  weight: number;
  value0: number;
}

/** Ab diesen Werten ist ein Abstand der Rede wert */
const NEAR = { wizard: 40, canasta: 600 };
const FAR = { wizard: 40, canasta: 700 };
const MAX_MOMENTS = 4;

/** Endstand je Partei, beste zuerst */
function result(e: WizEntry | CanEntry): { sides: string[][]; order: number[]; margin: number } {
  const sides = e.g.type === 'wizard' ? e.g.seats.map((id) => [id]) : e.g.config.sides;
  const order = sides.map((_, i) => i).sort((a, b) => e.d.totals[b]! - e.d.totals[a]!);
  return { sides, order, margin: e.d.totals[order[0]!]! - (e.d.totals[order[1]!] ?? e.d.totals[order[0]!]!) };
}

function candidates(prep: Prepared, wiz: readonly WizEntry[], can: readonly CanEntry[]): Candidate[] {
  const best = new Map<string, Candidate>();
  /** `value0` größer gewinnt; bei Gleichstand bleibt, was zuerst kam */
  const offer = (c: Candidate) => {
    const old = best.get(c.key);
    if (!old || c.value0 > old.value0) best.set(c.key, c);
  };
  for (const e of [...wiz, ...can]) {
    const type = e.g.type;
    const { sides, order, margin } = result(e);
    const base = { type, gameId: e.g.id };
    const top = sides[order[0]!]!;
    const second = sides[order[1]!]!;
    const gap = `${deNum(margin)} Punkte`;
    // Beide Spiele auf einer Skala: Vorsprung im Verhältnis zur üblichen Streuung
    if (margin <= NEAR[type]) offer({ ...base, key: 'close', title: 'Knappste Partie', value: margin ? gap : 'Gleichstand', sub: margin ? '' : 'zusammen auf Platz 1', playerIds: [...top, ...second], rival: second, weight: 80, value0: -margin / NEAR[type] });
    else offer({ ...base, key: 'clear', title: 'Klarster Sieg', value: gap, sub: 'Vorsprung im Ziel', playerIds: top, weight: 40, value0: margin / NEAR[type] });
    // Reihe beginnt vor der ersten Runde, Eintrag r + 1 steht also nach Runde r
    const wp = type === 'wizard' ? prep.wpWizard(e as WizEntry) : prep.wpCanasta(e as CanEntry);
    sides.forEach((ids, i) => {
      if (e.d.winShares[i]! > 0) {
        const def = maxDeficit(e.d.series, i);
        if (def >= FAR[type]) offer({ ...base, key: 'comeback', title: 'Größte Aufholjagd', value: `${deNum(def)} Punkte`, sub: 'Rückstand gedreht und gewonnen', playerIds: ids, weight: 90, value0: def / FAR[type] });
      }
      for (let r = 1; r < wp.length; r++) {
        const from = wp[r - 1]![i]! * 100;
        const to = wp[r]![i]! * 100;
        if (to - from >= 25) offer({ ...base, key: 'swing', title: 'Größter Umschwung', value: `${deNum(from)} → ${deNum(to)} %`, sub: `Siegchance in ${type === 'wizard' ? 'Runde' : 'Hand'} ${r}`, playerIds: ids, weight: 70, value0: to - from });
      }
    });
  }
  for (const e of wiz)
    e.g.seats.forEach((id, s) => {
      const base = { type: 'wizard' as const, gameId: e.g.id, playerIds: [id] };
      e.d.rounds.forEach((r, i) => {
        const p = r.points[s]!;
        if (p > 0) offer({ ...base, key: 'round', title: 'Beste Wizard-Runde', value: `+${deNum(p)}`, sub: `Runde ${i + 1}: ${e.g.rounds[i]!.bids[s]} angesagt und getroffen`, weight: 60, value0: p });
      });
      const hits = e.d.rounds.map((r) => r.hits[s]!);
      const n = hits.length;
      const k = hits.filter(Boolean).length;
      if (n >= 5 && k / n >= 0.7) offer({ ...base, key: 'hits', title: 'Sicherste Ansagen', value: `${k} von ${n}`, sub: 'Runden genau getroffen', weight: 55, value0: k / n + n / 1000 });
      const run = longestRun(hits);
      if (run >= 5) offer({ ...base, key: 'streak', title: 'Längste Trefferserie', value: count(run, 'Runde', 'Runden'), sub: 'am Stück getroffen', weight: 50, value0: run });
    });
  for (const e of can)
    e.g.config.sides.forEach((ids, i) =>
      e.d.hands.forEach((h, k) => {
        const v = h.scores[i]!;
        if (v > 0) offer({ type: 'canasta', gameId: e.g.id, playerIds: ids, key: 'hand', title: 'Beste Canasta-Hand', value: deNum(v), sub: `Punkte in Hand ${k + 1}`, weight: 65, value0: v });
      }),
    );
  return [...best.values()];
}

/** Die stärksten Momente, möglichst von verschiedenen Personen und aus beiden Spielen */
function pickMoments(all: readonly Candidate[]): RecapMoment[] {
  const rest = [...all];
  const seen = new Map<string, number>();
  const types = new Map<string, number>();
  const out: RecapMoment[] = [];
  while (rest.length && out.length < MAX_MOMENTS) {
    const score = (c: Candidate) => c.weight - 14 * (seen.get(c.playerIds[0]!) ?? 0) - 8 * (types.get(c.type) ?? 0);
    rest.sort((a, b) => score(b) - score(a) || a.key.localeCompare(b.key));
    const { weight: _w, value0: _v, ...m } = rest.shift()!;
    out.push(m);
    for (const id of m.playerIds) seen.set(id, (seen.get(id) ?? 0) + 1);
    types.set(m.type, (types.get(m.type) ?? 0) + 1);
  }
  return out;
}

/** null, wenn der Abend weniger als zwei Partien hatte */
export function buildRecap(night: GameNight, prep: Prepared): Recap | null {
  if (night.games.length < NIGHT_MIN_GAMES) return null;
  const byId = new Map<string, WizEntry | CanEntry>([...prep.wizard, ...prep.canasta].map((e) => [e.g.id, e]));
  const entries = night.games.map((g) => byId.get(g.gameId)).filter((e) => e !== undefined);
  if (entries.length < NIGHT_MIN_GAMES) return null;
  const games = entries.map<RecapGame>((e) => {
    const { sides, order, margin } = result(e);
    const top = e.d.totals[order[0]!]!;
    return { gameId: e.g.id, type: e.g.type, t: e.t, winners: order.filter((i) => e.d.totals[i] === top).flatMap((i) => sides[i]!), score: top, margin };
  });
  const moves = night.standings
    .map<RecapMove>(({ playerId }) => {
      const es = entries.map((e) => prep.eloCombo.perGame.get(e.g.id)?.get(playerId));
      const from = es.find((x) => x !== undefined)?.before ?? prep.eloStart;
      const path = [from];
      for (const x of es) path.push(x ? x.after : path[path.length - 1]!);
      return { playerId, path, delta: path[path.length - 1]! - from };
    })
    .sort((a, b) => b.delta - a.delta || a.playerId.localeCompare(b.playerId));
  const first = entries[0]!.g;
  const last = entries[entries.length - 1]!.g;
  const live = entries.every((e) => e.g.playedAt === undefined && e.g.finishedAt);
  const span = live ? Math.round((last.finishedAt! - first.createdAt) / 60_000) : 0;
  return {
    night,
    games,
    moves,
    moments: pickMoments(
      candidates(
        prep,
        entries.filter((e): e is WizEntry => e.g.type === 'wizard'),
        entries.filter((e): e is CanEntry => e.g.type === 'canasta'),
      ),
    ),
    minutes: span >= 10 && span <= 14 * 60 ? span : null,
  };
}
