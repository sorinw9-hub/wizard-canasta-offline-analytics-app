/**
 * Spielphasen einer Wizard-Partie: Early-, Mid- und Lategame.
 *
 * Einteilung = Drittel der GEPLANTEN Runden (eine vorzeitig beendete Partie behält ihre Einteilung).
 * Vergleichbar werden die Phasen erst relativ zum Tisch: Spät gibt es mehr Karten, also mehr Punkte für alle.
 * Deshalb steht neben den Ø Punkten immer der Vorsprung (eigene Punkte − Ø der Gegner in derselben Runde).
 * Alles pure functions auf abgeleiteten Partien.
 */
import type { WizardGame } from '../domain/types';
import { competitionPlaces, mean, normCdf, pct, safeDiv, stdDev, sum, wilson, winShares, type Interval } from '../engine/stats';
import type { WizardDerived } from '../engine/wizard';
import { wizardPairLuck, type WizardDiffModel } from '../engine/wpa';
import type { Prepared, WizEntry } from './prepare';

export type GamePhase = 'early' | 'mid' | 'late';
export const GAME_PHASES: readonly GamePhase[] = ['early', 'mid', 'late'];
export const PHASE_NAME: Record<GamePhase, string> = { early: 'Earlygame', mid: 'Midgame', late: 'Lategame' };
export const PHASE_SHORT: Record<GamePhase, string> = { early: 'Early', mid: 'Mid', late: 'Late' };

/** Unter drei geplanten Runden gibt es keine sinnvollen Phasen. */
export const PHASE_MIN_ROUNDS = 3;
/** Ab so vielen Runden in einer Phase darf jemand als „stärkster Spieler der Phase“ genannt werden. */
export const PHASE_LEADER_MIN = 10;
/** Unter diesem Abstand (Score-Punkte) gilt jemand als konstant. */
export const PHASE_STEADY_GAP = 6;
/** Die stärkste von drei Phasen wird ausgewählt → einseitige 5-%-Schwelle mit Bonferroni-Korrektur (Φ⁻¹(1 − 0,05/3)). */
export const PHASE_Z = 2.128;

/** Geplante Rundenzahl (nie kleiner als die gespielte). */
export const plannedRounds = (g: Pick<WizardGame, 'config' | 'rounds'>): number => Math.max(g.config.rounds, g.rounds.length);

/** Phase der Runde r (0-basiert) bei R geplanten Runden: ⌊3 · (r + ½) / R⌋ → 20 Runden: 1–7 · 8–13 · 14–20. */
export const gamePhaseOf = (r: number, R: number): GamePhase => GAME_PHASES[Math.min(2, Math.max(0, Math.floor((3 * (r + 0.5)) / Math.max(1, R))))]!;

export interface PhaseRange {
  phase: GamePhase;
  /** erste und letzte Runde (1-basiert, inklusive) */
  from: number;
  to: number;
}

export function phaseRanges(R: number): PhaseRange[] {
  if (R < PHASE_MIN_ROUNDS) return [];
  const out: PhaseRange[] = [];
  for (let r = 0; r < R; r++) {
    const phase = gamePhaseOf(r, R);
    const last = out[out.length - 1];
    if (last && last.phase === phase) last.to = r + 1;
    else out.push({ phase, from: r + 1, to: r + 1 });
  }
  return out;
}

/* ------------------------------------------------------- Eine Partie */

export interface GamePhaseResult extends PhaseRange {
  /** gespielte Runden dieser Phase */
  rounds: number;
  /** alle Runden der Phase sind gespielt */
  complete: boolean;
  /** Σ Punkte je Sitz in dieser Phase */
  points: number[];
  hits: number[];
  /** Vorsprung je Sitz: eigene Punkte − Ø der Gegner (Σ über alle Sitze = 0) */
  lead: number[];
  /** Phasensieg (geteilt: anteilig) */
  shares: number[];
  /** Platz im GESAMTstand nach der letzten gespielten Runde der Phase (1-1-3) */
  placeAfter: number[];
}

/** Zerlegt eine Partie in ihre Phasen; leere Phasen (noch nicht erreicht) sind mit rounds = 0 enthalten. */
export function gamePhases(d: WizardDerived, planned: number): GamePhaseResult[] {
  const R = Math.max(planned, d.rounds.length);
  return phaseRanges(R).map((range) => {
    const rds = d.rounds.slice(range.from - 1, range.to);
    const points = new Array<number>(d.n).fill(0);
    const hits = new Array<number>(d.n).fill(0);
    for (const rd of rds)
      for (let s = 0; s < d.n; s++) {
        points[s]! += rd.points[s] ?? 0;
        if (rd.hits[s]) hits[s]!++;
      }
    const total = sum(points);
    const last = rds[rds.length - 1];
    return {
      ...range,
      rounds: rds.length,
      complete: rds.length === range.to - range.from + 1,
      points,
      hits,
      lead: points.map((p) => (d.n > 1 ? p - (total - p) / (d.n - 1) : 0)),
      shares: rds.length ? winShares(points) : new Array<number>(d.n).fill(0),
      placeAfter: last ? competitionPlaces(last.cumulative) : new Array<number>(d.n).fill(1),
    };
  });
}

/**
 * Phasen-Score je Sitz (0–1): Ø über alle Gegner von Φ(Punkteabstand in der Phase ÷ Glücks-Streuung dieser Runden).
 * ½ = gleichauf; zählt auch, wie deutlich (wie beim Abstand in der Elo). Damit sind Early, Mid und Late direkt vergleichbar.
 */
export function phaseScores(res: GamePhaseResult, diff: WizardDiffModel): number[] {
  const n = res.points.length;
  if (n < 2) return res.points.map(() => 0.5);
  const ks = Array.from({ length: res.rounds }, (_, i) => res.from + i);
  const sd = wizardPairLuck(diff, ks);
  return res.points.map((p, i) => {
    let s = 0;
    for (let j = 0; j < n; j++) if (j !== i) s += normCdf((p - res.points[j]!) / sd);
    return s / (n - 1);
  });
}

/** Vollständig gespielte Partie in Phasen; null, wenn eine Phase fehlt (zu kurz oder vorzeitig beendet) */
export function completePhases(d: WizardDerived, planned: number): GamePhaseResult[] | null {
  const ph = gamePhases(d, planned);
  return ph.length === GAME_PHASES.length && ph.every((p) => p.complete) ? ph : null;
}

/** „Runden 14–20 · 5/7 getroffen“ */
export const phaseSub = (p: GamePhaseResult, seat: number): string => `${p.from === p.to ? `Runde ${p.from}` : `Runden ${p.from}–${p.to}`} · ${p.hits[seat] ?? 0}/${p.rounds} getroffen`;

/* ------------------------------------------------------ Je Spieler */

export interface PhaseStat {
  /** gespielte Runden in dieser Phase */
  rounds: number;
  /** Partien mit mindestens einer Runde in dieser Phase */
  games: number;
  hits: number;
  hitRate: number;
  hitCI: Interval;
  /** Ø Punkte pro Runde */
  avgPts: number;
  /** Ø Vorsprung pro Runde ggü. dem Ø der Gegner in derselben Runde */
  lead: number;
  /** Standardfehler des Vorsprungs (0 = unter 2 Runden) */
  leadSE: number;
  /** Ø Abweichung |Stiche − Ansage| und Tendenz (Stiche − Ansage) */
  mae: number;
  bias: number;
  /** Phasen-Score 0–100 (nur vollständige Phasen); 50 = Tisch-Niveau */
  score: number;
  /** vollständig gespielte Phasen */
  full: number;
  /** Phasensiege (geteilt: anteilig) und Quote in % der vollständigen Phasen */
  wins: number;
  winRate: number;
  /** Ø Veränderung der Siegchance in dieser Phase je Partie (Wahrscheinlichkeit, −1 … 1) */
  wpa: number;
  /** Ø Platz im Gesamtstand nach dieser Phase (nur vollständige Phasen) */
  place: number;
}

export type PhaseKind = 'early' | 'mid' | 'late' | 'steady' | 'open';
export const PHASE_KIND_LABEL: Record<PhaseKind, string> = {
  early: 'Frühstarter',
  mid: 'Midgame-Typ',
  late: 'Finisher',
  steady: 'Konstant',
  open: 'Noch offen',
};

export interface PhaseProfile {
  kind: PhaseKind;
  best: GamePhase | null;
  worst: GamePhase | null;
  /** Phasen-Score der stärksten Phase − Ø der beiden anderen (Punkte auf der 0–100-Skala) */
  gap: number;
  /** Zufallsspanne: so groß wird der Abstand bei gleicher Stärke in 95 % der Fälle höchstens */
  band: number;
  /** Abstand größer als die Zufallsspanne */
  clear: boolean;
  /** Partien mit drei vollständigen Phasen */
  games: number;
}

export interface PlayerPhases {
  playerId: string;
  games: number;
  phase: Record<GamePhase, PhaseStat>;
  profile: PhaseProfile;
}

/* -------------------------------------------------------- Je Tisch */

export interface PhaseTableRow {
  phase: GamePhase;
  /** Runden × Tische in dieser Phase */
  rounds: number;
  /** Partien mit vollständiger Phase */
  games: number;
  avgPts: number;
  hitRate: number;
  /** So oft (in %) gewinnt der Phasensieger auch die Partie (geteilt: anteilig) */
  winnerWins: number;
  /** Zum Vergleich: Quote ohne Zusammenhang = Ø 1/n (in %) */
  chance: number;
  /** Anteil an der gesamten Bewegung der Siegchancen Σ|ΔWP| (in %) */
  swing: number;
}

export interface PhaseAnalytics {
  players: Map<string, PlayerPhases>;
  table: Record<GamePhase, PhaseTableRow>;
  /** ausgewertete Partien (ab 3 geplanten Runden) */
  games: number;
  /** vorkommende Einteilungen, z. B. 20 Runden → 1–7 · 8–13 · 14–20 */
  layouts: { rounds: number; games: number; ranges: PhaseRange[] }[];
}

interface Acc {
  rounds: number;
  games: number;
  hits: number;
  pts: number;
  leads: number[];
  abs: number;
  signed: number;
  scores: number[];
  shares: number;
  places: number[];
  wpa: number;
}
const newAcc = (): Acc => ({ rounds: 0, games: 0, hits: 0, pts: 0, leads: [], abs: 0, signed: 0, scores: [], shares: 0, places: [], wpa: 0 });

interface PlayerAcc {
  games: number;
  phase: Record<GamePhase, Acc>;
  /** Partien mit drei vollständigen Phasen: Scores (0–1) und Spielerzahl */
  full: { s: Record<GamePhase, number>; n: number }[];
}

/**
 * Streuung des Phasen-Scores bei reinem Glück mit n Spielern: Φ(z) ist gleichverteilt (Var 1/12), zwei Vergleiche
 * mit demselben Spieler korrelieren mit (6/π) · asin(¼) = 0,4826.
 */
export const luckScoreVar = (n: number): number => {
  const m = Math.max(1, n - 1);
  return (1 / 12) * (1 / m + ((m - 1) / m) * 0.48255);
};

/** Vorwissen über die Streuung: zählt wie so viele Partien. */
const NU0 = 5;

/**
 * Zufallsspanne des Abstands bei G Partien (Σ quadrierter Abweichungen ss, Glücks-Varianz je Partie prior).
 * Quantil mit t-Korrektur (Cornish-Fisher), weil die Streuung selbst nur aus wenigen Partien geschätzt ist.
 */
export function phaseGapBand(ss: number, prior: number, G: number): number {
  if (G < 2) return 0;
  const nu = NU0 + G - 1;
  const se = Math.sqrt((NU0 * prior + ss) / nu / G);
  const nuEff = (nu * nu) / (G - 1);
  return (PHASE_Z + (PHASE_Z ** 3 + PHASE_Z) / (4 * nuEff)) * se;
}

function phaseProfile(phase: Record<GamePhase, PhaseStat>, full: PlayerAcc['full']): PhaseProfile {
  const G = full.length;
  if (G < 2) return { kind: 'open', best: null, worst: null, gap: 0, band: 0, clear: false, games: G };
  const avg = (p: GamePhase) => mean(full.map((x) => x.s[p]));
  const order = [...GAME_PHASES].sort((a, b) => avg(b) - avg(a) || phase[b].lead - phase[a].lead);
  const best = order[0]!;
  const worst = order[2]!;
  const others = GAME_PHASES.filter((p) => p !== best);
  const contrast = full.map((x) => x.s[best] - (x.s[others[0]!] + x.s[others[1]!]) / 2);
  const gap = mean(contrast);
  // Streuung je Partie: gemessen, mit der Glücks-Streuung als Vorwissen – ehrlich auch bei wenigen Partien
  const prior = mean(full.map((x) => 1.5 * luckScoreVar(x.n)));
  const band = phaseGapBand(sum(contrast.map((c) => (c - gap) ** 2)), prior, G);
  const clear = gap > band;
  return { kind: !clear && gap * 100 < PHASE_STEADY_GAP ? 'steady' : best, best, worst, gap: gap * 100, band: band * 100, clear, games: G };
}

export function wizardPhases(prep: Pick<Prepared, 'wizDiff' | 'wpaWizard'>, entries: readonly WizEntry[]): PhaseAnalytics {
  const accs = new Map<string, PlayerAcc>();
  const get = (id: string) => {
    let a = accs.get(id);
    if (!a) {
      a = { games: 0, phase: { early: newAcc(), mid: newAcc(), late: newAcc() }, full: [] };
      accs.set(id, a);
    }
    return a;
  };
  const table = Object.fromEntries(
    GAME_PHASES.map((p) => [p, { rounds: 0, games: 0, pts: 0, seatRounds: 0, hits: 0, both: 0, chance: 0, swing: 0 }]),
  ) as Record<GamePhase, { rounds: number; games: number; pts: number; seatRounds: number; hits: number; both: number; chance: number; swing: number }>;
  const layouts = new Map<number, number>();
  let games = 0;

  for (const e of entries) {
    const { g, d } = e;
    const planned = plannedRounds(g);
    if (planned < PHASE_MIN_ROUNDS || !d.rounds.length) continue;
    games++;
    layouts.set(planned, (layouts.get(planned) ?? 0) + 1);
    const wpa = prep.wpaWizard(e);
    const phases = gamePhases(d, planned);
    const scores = phases.map((p) => (p.complete ? phaseScores(p, prep.wizDiff) : null));
    const allFull = phases.every((p) => p.complete);

    phases.forEach((p, pi) => {
      if (!p.rounds) return;
      const t = table[p.phase];
      t.rounds += p.rounds;
      t.seatRounds += p.rounds * d.n;
      t.pts += sum(p.points);
      t.hits += sum(p.hits);
      for (let r = p.from - 1; r < p.from - 1 + p.rounds; r++) t.swing += sum((wpa[r] ?? []).map(Math.abs));
      if (p.complete) {
        t.games++;
        t.both += sum(p.shares.map((x, s) => x * (d.winShares[s] ?? 0)));
        t.chance += 1 / d.n;
      }
      g.seats.forEach((pid, s) => {
        const a = get(pid).phase[p.phase];
        a.games++;
        a.rounds += p.rounds;
        a.hits += p.hits[s]!;
        a.pts += p.points[s]!;
        for (let r = p.from - 1; r < p.from - 1 + p.rounds; r++) {
          const rd = d.rounds[r]!;
          const own = rd.points[s] ?? 0;
          a.leads.push(d.n > 1 ? own - (sum(rd.points) - own) / (d.n - 1) : 0);
          const miss = (rd.tricks[s] ?? 0) - (rd.bids[s] ?? 0);
          a.abs += Math.abs(miss);
          a.signed += miss;
          a.wpa += wpa[r]?.[s] ?? 0;
        }
        const sc = scores[pi];
        if (sc) {
          a.scores.push(sc[s]!);
          a.shares += p.shares[s]!;
          a.places.push(p.placeAfter[s]!);
        }
      });
    });
    g.seats.forEach((pid, s) => {
      const a = get(pid);
      a.games++;
      if (allFull) a.full.push({ n: d.n, s: { early: scores[0]![s]!, mid: scores[1]![s]!, late: scores[2]![s]! } });
    });
  }

  const players = new Map<string, PlayerPhases>();
  for (const [pid, a] of accs) {
    const phase = Object.fromEntries(
      GAME_PHASES.map((p): [GamePhase, PhaseStat] => {
        const x = a.phase[p];
        return [
          p,
          {
            rounds: x.rounds,
            games: x.games,
            hits: x.hits,
            hitRate: pct(x.hits, x.rounds),
            hitCI: wilson(x.hits, x.rounds),
            avgPts: safeDiv(x.pts, x.rounds),
            lead: mean(x.leads),
            leadSE: x.leads.length >= 2 ? stdDev(x.leads) / Math.sqrt(x.leads.length) : 0,
            mae: safeDiv(x.abs, x.rounds),
            bias: safeDiv(x.signed, x.rounds),
            score: mean(x.scores, 0.5) * 100,
            full: x.scores.length,
            wins: x.shares,
            winRate: pct(x.shares, x.scores.length),
            wpa: safeDiv(x.wpa, a.games),
            place: mean(x.places),
          },
        ];
      }),
    ) as Record<GamePhase, PhaseStat>;
    players.set(pid, { playerId: pid, games: a.games, phase, profile: phaseProfile(phase, a.full) });
  }

  const swingAll = sum(GAME_PHASES.map((p) => table[p].swing));
  return {
    players,
    games,
    table: Object.fromEntries(
      GAME_PHASES.map((p): [GamePhase, PhaseTableRow] => {
        const t = table[p];
        return [
          p,
          {
            phase: p,
            rounds: t.rounds,
            games: t.games,
            avgPts: safeDiv(t.pts, t.seatRounds),
            hitRate: pct(t.hits, t.seatRounds),
            winnerWins: pct(t.both, t.games),
            chance: pct(t.chance, t.games),
            swing: pct(t.swing, swingAll),
          },
        ];
      }),
    ) as Record<GamePhase, PhaseTableRow>,
    layouts: [...layouts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([rounds, n]) => ({ rounds, games: n, ranges: phaseRanges(rounds) })),
  };
}

/** Stärkster Spieler einer Phase nach Vorsprung pro Runde – ab PHASE_LEADER_MIN Runden, sonst (zu wenig Daten) unter allen. */
export function phaseLeader(rows: readonly PlayerPhases[], phase: GamePhase): PlayerPhases | null {
  const played = rows.filter((r) => r.phase[phase].rounds > 0);
  const solid = played.filter((r) => r.phase[phase].rounds >= PHASE_LEADER_MIN);
  const pool = solid.length >= 2 ? solid : played;
  return pool.reduce<PlayerPhases | null>((best, r) => (!best || r.phase[phase].lead > best.phase[phase].lead ? r : best), null);
}

/** „1–7 · 8–13 · 14–20“ */
export const rangesText = (ranges: readonly PhaseRange[]): string => ranges.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`)).join(' · ');
