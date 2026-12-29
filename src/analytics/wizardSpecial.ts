/**
 * Sonderkarten im Wizard: Wolke und Bombe.
 *
 * Bombe: Ihren Stich gewinnt niemand, also fehlt am Rundenende genau ein Stich (Σ Stiche = k − 1). Sie muss nicht
 * eigens notiert werden und ist deshalb auch in alten Partien sichtbar.
 * Wolke: Wer ihren Stich gewinnt, ändert die eigene Ansage um 1. Bekannt ist sie nur, wenn sie eingetragen wurde.
 *
 * Bomben kommen spät öfter vor (mehr Karten im Spiel), und spät wird ohnehin seltener getroffen. Der Vergleich
 * „mit gegen ohne Bombe“ läuft deshalb innerhalb derselben Spielphase (Mantel-Haenszel-gewichtet).
 */
import { pct, safeDiv, sum } from '../engine/stats';
import { wizardScore } from '../engine/wizard';
import type { WizEntry } from './prepare';
import { GAME_PHASES, gamePhaseOf, plannedRounds, type GamePhase } from './wizardPhases';

export interface HitCount {
  n: number;
  hits: number;
}

export interface BombEffect {
  with: HitCount;
  without: HitCount;
  /** Trefferquote mit − ohne Bombe in Prozentpunkten, nur innerhalb derselben Phase verglichen; null = kein Vergleich möglich */
  delta: number | null;
  /** 95-%-Zufallsspanne von `delta` (±) */
  band: number;
}

export type CloudEffect = 'saved' | 'spoiled' | 'none';

export interface CloudEvent {
  gameId: string;
  t: number;
  /** Runde (0-basiert) und Karten */
  r: number;
  k: number;
  playerId: string;
  delta: number;
  said: number;
  bid: number;
  tricks: number;
  /** saved = Treffer nur dank Wolke, spoiled = Treffer nur wegen der Wolke verpasst */
  effect: CloudEffect;
  /** Punkte mit Wolke − Punkte ohne */
  points: number;
}

export interface CloudSummary {
  n: number;
  up: number;
  down: number;
  saved: number;
  spoiled: number;
  points: number;
}

export interface SpecialPlayer {
  playerId: string;
  bomb: BombEffect;
  cloud: CloudSummary;
}

export interface SpecialStats {
  rounds: number;
  bombs: number;
  byPhase: { phase: GamePhase; rounds: number; bombs: number; rate: number }[];
  bomb: BombEffect;
  cloud: CloudSummary;
  events: CloudEvent[];
  players: SpecialPlayer[];
  /** Runden, in denen mehr als ein Stich fehlt – das erklärt eine einzelne Bombe nicht */
  odd: { gameId: string; t: number; r: number; missing: number }[];
}

type Strata = Record<GamePhase, { with: HitCount; without: HitCount }>;
const strata = (): Strata => Object.fromEntries(GAME_PHASES.map((p) => [p, { with: { n: 0, hits: 0 }, without: { n: 0, hits: 0 } }])) as Strata;

/** Phasenbereinigte Differenz der Trefferquoten mit Zufallsspanne (je Gruppe +1 Treffer und +1 Fehlschlag wie bei `rateDiffBand`). */
export function bombEffect(s: Strata): BombEffect {
  const total = (k: 'with' | 'without'): HitCount => ({ n: sum(GAME_PHASES.map((p) => s[p][k].n)), hits: sum(GAME_PHASES.map((p) => s[p][k].hits)) });
  let W = 0;
  let d = 0;
  let v = 0;
  for (const p of GAME_PHASES) {
    const a = s[p].with;
    const b = s[p].without;
    if (!a.n || !b.n) continue;
    const w = (a.n * b.n) / (a.n + b.n);
    const pa = (a.hits + 1) / (a.n + 2);
    const pb = (b.hits + 1) / (b.n + 2);
    W += w;
    d += w * (a.hits / a.n - b.hits / b.n);
    v += w * w * ((pa * (1 - pa)) / a.n + (pb * (1 - pb)) / b.n);
  }
  return { with: total('with'), without: total('without'), delta: W > 0 ? (d / W) * 100 : null, band: W > 0 ? (1.96 * Math.sqrt(v) * 100) / W : 0 };
}

const summary = (ev: readonly CloudEvent[]): CloudSummary => ({
  n: ev.length,
  up: ev.filter((e) => e.delta > 0).length,
  down: ev.filter((e) => e.delta < 0).length,
  saved: ev.filter((e) => e.effect === 'saved').length,
  spoiled: ev.filter((e) => e.effect === 'spoiled').length,
  points: sum(ev.map((e) => e.points)),
});

export function wizardSpecial(entries: readonly WizEntry[]): SpecialStats {
  const table = strata();
  const by = new Map<string, Strata>();
  const phases = Object.fromEntries(GAME_PHASES.map((p) => [p, { rounds: 0, bombs: 0 }])) as Record<GamePhase, { rounds: number; bombs: number }>;
  const events: CloudEvent[] = [];
  const odd: SpecialStats['odd'] = [];
  let rounds = 0;
  let bombs = 0;
  for (const e of entries) {
    const R = plannedRounds(e.g);
    for (const rd of e.d.rounds) {
      const phase = gamePhaseOf(rd.r, R);
      const bomb = rd.noWinner > 0;
      rounds++;
      phases[phase].rounds++;
      if (bomb) {
        bombs++;
        phases[phase].bombs++;
      }
      if (rd.noWinner > 1) odd.push({ gameId: e.g.id, t: e.t, r: rd.r, missing: rd.noWinner });
      e.g.seats.forEach((pid, s) => {
        let st = by.get(pid);
        if (!st) by.set(pid, (st = strata()));
        for (const x of [table, st]) {
          const cell = x[phase][bomb ? 'with' : 'without'];
          cell.n++;
          if (rd.hits[s]) cell.hits++;
        }
        const c = rd.cloud?.[s] ?? 0;
        if (!c) return;
        const bid = rd.bids[s]!;
        const said = bid - c;
        const tricks = rd.tricks[s]!;
        events.push({
          gameId: e.g.id,
          t: e.t,
          r: rd.r,
          k: rd.k,
          playerId: pid,
          delta: c,
          said,
          bid,
          tricks,
          effect: tricks === bid ? 'saved' : tricks === said ? 'spoiled' : 'none',
          points: wizardScore(bid, tricks) - wizardScore(said, tricks),
        });
      });
    }
  }
  return {
    rounds,
    bombs,
    byPhase: GAME_PHASES.map((phase) => ({ phase, ...phases[phase], rate: pct(phases[phase].bombs, phases[phase].rounds) })),
    bomb: bombEffect(table),
    cloud: summary(events),
    events,
    players: [...by.entries()].map(([playerId, st]) => ({ playerId, bomb: bombEffect(st), cloud: summary(events.filter((e) => e.playerId === playerId)) })),
    odd,
  };
}

export const hitPct = (c: HitCount): number => safeDiv(c.hits * 100, c.n);
