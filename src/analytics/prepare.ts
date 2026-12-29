import type { CanastaGame, DataSnapshot, Game, GameSession, Player, WizardGame } from '../domain/types';
import { deriveCanasta, type CanastaDerived } from '../engine/canasta';
import { computeClassicElo, computeRatings, eloParams, type ClassicEloResult, type EloInput, type EloParams, type EloResult } from '../engine/elo';
import { cardsInRound, deriveWizard, type WizardDerived } from '../engine/wizard';
import {
  buildCanastaDiffSd,
  buildCanastaPaceModel,
  buildWizardDiffModel,
  buildWizardVarModel,
  canastaPairLuck,
  wizardPairLuck,
  wpaFromSeries,
  type CanastaPaceModel,
  type SqAcc,
  type WizardDiffModel,
  type WizardVarModel,
} from '../engine/wpa';
import { buildWizardWpModel, wizardLiveWinProb, wizardWinProbSeries, type WizardObs, type WizardWpModel } from '../engine/wpWizard';
import { buildCanastaWpModel, canastaWinProbSeries, type CanastaWpModel } from '../engine/wpCanasta';

/** Zeitpunkt der Partie: Ende, sonst das eingetragene Datum (Nachtrag), sonst die letzte Eingabe */
export const gameTime = (g: Game): number => g.finishedAt ?? g.playedAt ?? g.updatedAt ?? g.createdAt;

const wizCache = new WeakMap<WizardGame, WizardDerived>();
const canCache = new WeakMap<CanastaGame, CanastaDerived>();

export function derivedWizard(g: WizardGame): WizardDerived {
  let d = wizCache.get(g);
  if (!d) {
    d = deriveWizard(g);
    wizCache.set(g, d);
  }
  return d;
}

export function derivedCanasta(g: CanastaGame): CanastaDerived {
  let d = canCache.get(g);
  if (!d) {
    d = deriveCanasta(g);
    canCache.set(g, d);
  }
  return d;
}

/** Effektive Rundenzahl für das WP-Modell (vorzeitig beendet → gespielte Runden). */
export const wizardEffectiveRounds = (g: WizardGame): number =>
  g.status === 'finished' ? g.rounds.length : Math.max(g.config.rounds, g.rounds.length);

export interface WizEntry {
  g: WizardGame;
  d: WizardDerived;
  t: number;
  R: number;
}
export interface CanEntry {
  g: CanastaGame;
  d: CanastaDerived;
  t: number;
}

export interface Prepared {
  players: Map<string, Player>;
  playerList: Player[];
  sessions: Map<string, GameSession>;
  wizard: WizEntry[];
  canasta: CanEntry[];
  /** Elo 3.0 (mit Unsicherheit) je Spiel */
  eloWizard: EloResult;
  eloCanasta: EloResult;
  /** Combo-Elo: eine gemeinsame Wertung über alle Partien beider Spiele */
  eloCombo: EloResult;
  /** Klassisches Elo mit fester Lernrate K – Vergleichsbasis für die Prognosegüte */
  eloClassic: { wizard: ClassicEloResult; canasta: ClassicEloResult; combo: ClassicEloResult };
  eloParams: EloParams;
  /** Streuungsmodelle (Rundenpunkte bzw. Handpunkte je Partei) */
  wizModel: WizardVarModel;
  canModel: CanastaPaceModel;
  /** Elo 3.0: Glücks-Streuung des Vorsprungs zweier Parteien – Wizard je k, Canasta je Hand */
  wizDiff: WizardDiffModel;
  canDiffSd: number;
  /** σ_Paar einer Partie (Glücks-Streuung des Vorsprungs, Punkte) */
  pairLuckWizard(d: WizardDerived): number;
  pairLuckCanasta(d: CanastaDerived): number;
  /** Siegwahrscheinlichkeit 2.0: exakte Rundenverteilung (Wizard) bzw. nachgespieltes Spielende (Canasta) */
  wizWp: WizardWpModel;
  canWp: CanastaWpModel;
  eloStart: number;
  wpWizard(e: WizEntry): number[][];
  wpaWizard(e: WizEntry): number[][];
  wpCanasta(e: CanEntry): number[][];
  wpaCanasta(e: CanEntry): number[][];
  nameOf(id: string): string;
}

export const isCountable = (g: Game): boolean =>
  g.status === 'finished' && (g.type === 'wizard' ? g.rounds.length > 0 : g.hands.length > 0);

export function prepare(snap: Pick<DataSnapshot, 'players' | 'sessions' | 'games' | 'settings'>): Prepared {
  const players = new Map(snap.players.map((p) => [p.id, p]));
  const sessions = new Map(snap.sessions.map((s) => [s.id, s]));
  const finished = snap.games.filter(isCountable).sort((a, b) => gameTime(a) - gameTime(b) || a.id.localeCompare(b.id));
  const wizard: WizEntry[] = [];
  const canasta: CanEntry[] = [];
  for (const g of finished) {
    if (g.type === 'wizard') wizard.push({ g, d: derivedWizard(g), t: gameTime(g), R: wizardEffectiveRounds(g) });
    else canasta.push({ g, d: derivedCanasta(g), t: gameTime(g) });
  }

  // Varianzmodell Wizard: Rundenpunkte je k aus allen abgeschlossenen Runden aller Partien
  const byK = new Map<number, number[]>();
  const diffK = new Map<number, SqAcc>();
  for (const g of snap.games) {
    if (g.type !== 'wizard' || g.rounds.length === 0) continue;
    const d = derivedWizard(g);
    for (const rd of d.rounds) {
      const arr = byK.get(rd.k) ?? [];
      for (const p of rd.points) arr.push(p);
      byK.set(rd.k, arr);
      const acc = diffK.get(rd.k) ?? { sum: 0, n: 0 };
      for (let i = 0; i < rd.points.length; i++)
        for (let j = i + 1; j < rd.points.length; j++) {
          acc.sum += (rd.points[i]! - rd.points[j]!) ** 2;
          acc.n += 1;
        }
      diffK.set(rd.k, acc);
    }
  }
  const wizDiff = buildWizardDiffModel(diffK);
  const wizModel = buildWizardVarModel(byK);

  const handPts: number[] = [];
  const handsPerGame: number[] = [];
  const canDiff: SqAcc = { sum: 0, n: 0 };
  for (const e of canasta) {
    for (const h of e.d.hands) {
      for (const s of h.scores) handPts.push(s);
      for (let i = 0; i < h.scores.length; i++)
        for (let j = i + 1; j < h.scores.length; j++) {
          canDiff.sum += (h.scores[i]! - h.scores[j]!) ** 2;
          canDiff.n += 1;
        }
    }
    if (e.d.targetReached) handsPerGame.push(e.d.hands.length);
  }
  const canModel = buildCanastaPaceModel(handPts, handsPerGame);
  const canDiffSd = buildCanastaDiffSd(canDiff);

  // Siegwahrscheinlichkeit 2.0 – gelernt aus allen gespielten Runden bzw. Händen (auch laufender Partien)
  const wizObs: WizardObs[] = [];
  const canHands: number[][] = [];
  const openHands: number[] = [];
  for (const g of snap.games) {
    if (g.type === 'wizard') {
      if (!g.rounds.length) continue;
      const d = derivedWizard(g);
      for (const rd of d.rounds)
        for (let s = 0; s < d.n; s++)
          wizObs.push({ k: rd.k, n: d.n, bid: rd.bids[s] ?? 0, tricks: rd.tricks[s] ?? 0, gameId: g.id, playerId: g.seats[s] });
    } else {
      if (!g.hands.length) continue;
      const d = derivedCanasta(g);
      for (const h of d.hands) canHands.push(h.scores);
      if (g.config.target === null && g.status === 'finished') openHands.push(d.hands.length);
    }
  }
  const wizWp = buildWizardWpModel(wizObs);
  const canWp = buildCanastaWpModel(canHands, openHands);

  const K = snap.settings.eloK;
  const start = snap.settings.eloStart;
  // Elo 3.0: Glücks-Streuung σ_Paar des Vorsprungs je Partie – Wizard: √(Σ_Runden E[Δ²]_k), Canasta: σ_Hand,Paar · √Hände
  const pairLuckWizard = (d: WizardDerived) => wizardPairLuck(wizDiff, d.rounds.map((rd) => rd.k));
  const pairLuckCanasta = (d: CanastaDerived) => canastaPairLuck(canDiffSd, d.hands.length);
  const wizInputs: EloInput[] = wizard.map((e) => ({ gameId: e.g.id, t: e.t, sides: e.g.seats.map((p) => [p]), sideScores: e.d.totals, pairLuck: pairLuckWizard(e.d) }));
  const canInputs: EloInput[] = canasta.map((e) => ({ gameId: e.g.id, t: e.t, sides: e.g.config.sides, sideScores: e.d.totals, pairLuck: pairLuckCanasta(e.d) }));
  const comboInputs = [...wizInputs, ...canInputs];
  const params = eloParams(K, start, snap.settings.eloBoost !== false);

  const wpW = new Map<string, number[][]>();
  const wpC = new Map<string, number[][]>();
  const wpaW = new Map<string, number[][]>();
  const wpaC = new Map<string, number[][]>();

  const prep: Prepared = {
    players,
    playerList: snap.players,
    sessions,
    wizard,
    canasta,
    eloWizard: computeRatings(wizInputs, params),
    eloCanasta: computeRatings(canInputs, params),
    eloCombo: computeRatings(comboInputs, params),
    eloClassic: {
      wizard: computeClassicElo(wizInputs, K, start),
      canasta: computeClassicElo(canInputs, K, start),
      combo: computeClassicElo(comboInputs, K, start),
    },
    eloParams: params,
    wizModel,
    canModel,
    wizDiff,
    canDiffSd,
    pairLuckWizard,
    pairLuckCanasta,
    wizWp,
    canWp,
    eloStart: start,
    wpWizard(e) {
      let wp = wpW.get(e.g.id);
      if (!wp) {
        wp = wizardWinProbSeries(wizWp, e.d.series, e.R);
        wpW.set(e.g.id, wp);
      }
      return wp;
    },
    wpaWizard(e) {
      let w = wpaW.get(e.g.id);
      if (!w) {
        w = wpaFromSeries(prep.wpWizard(e));
        wpaW.set(e.g.id, w);
      }
      return w;
    },
    wpCanasta(e) {
      let wp = wpC.get(e.g.id);
      if (!wp) {
        wp = canastaWinProbSeries(canWp, e.d.series, e.g.config.target, e.g.status === 'finished');
        wpC.set(e.g.id, wp);
      }
      return wp;
    },
    wpaCanasta(e) {
      let w = wpaC.get(e.g.id);
      if (!w) {
        w = wpaFromSeries(prep.wpCanasta(e));
        wpaC.set(e.g.id, w);
      }
      return w;
    },
    nameOf: (id) => players.get(id)?.name ?? '?',
  };
  return prep;
}

/** Live-WP-Verlauf für ein laufendes Spiel (nutzt das Modell aus dem Bestand). */
export function liveWizardWp(g: WizardGame, model: WizardWpModel): number[][] {
  const d = derivedWizard(g);
  return wizardWinProbSeries(model, d.series, wizardEffectiveRounds(g));
}

/**
 * Siegchance JETZT inkl. der schon bekannten Ansagen der laufenden Runde (Draft).
 * Ohne Ansagen = letzter Punkt des Verlaufs.
 */
export function liveWizardWpNow(g: WizardGame, model: WizardWpModel): { wp: number[]; withBids: number } {
  const d = derivedWizard(g);
  const R = wizardEffectiveRounds(g);
  const played = g.rounds.length;
  const bids = g.status === 'finished' || played >= R ? [] : (g.draft?.bids ?? []);
  const withBids = bids.filter((b) => b !== null && b !== undefined).length;
  return { wp: g.status === 'finished' ? [...d.winShares] : wizardLiveWinProb(model, d.totals, played, R, bids), withBids };
}

export function liveCanastaWp(g: CanastaGame, model: CanastaWpModel): number[][] {
  const d = derivedCanasta(g);
  return canastaWinProbSeries(model, d.series, g.config.target, g.status === 'finished');
}

export const kOfRound = cardsInRound;
