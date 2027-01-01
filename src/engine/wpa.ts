import { safeDiv, sum } from './stats';
import { CAN_PRIOR } from './wpCanasta';

/**
 * Streuungsmodelle für die Glücks-Streuung im Elo (σ_Paar) und WPA-Hilfen.
 * Die Siegwahrscheinlichkeit selbst rechnen wpWizard.ts (exakte Rundenverteilung) und
 * wpCanasta.ts (nachgespieltes Spielende). Die Startwerte hier passen zu deren Startmodellen:
 * Elo und Siegchance gehen ohne eigene Daten vom selben Kartenglück aus.
 */

export interface SqAcc {
  sum: number;
  n: number;
}

/* ------------------------------------------------------------- Wizard */

/**
 * Startwert: typischer Abstand zweier Spieler in einer Runde mit k Karten, √E[(p_i − p_j)²].
 * Über eine ganze Partie ergibt das rund 220 Punkte zu dritt, 160 zu viert und 125 zu fünft.
 */
export const wizardPriorDiffSd = (k: number): number => 18 + 2.7 * k;

/**
 * Streuung des VORSPRUNGS zweier Spieler je Runde mit k Karten: index k → E[(p_i − p_j)²]
 * über alle Spieler-Paare aller Runden mit k Karten, Bayes-geschrumpft zum Startwert (m0 Paare).
 * Direkt am Abstand gemessen: Die Rundenpunkte am selben Tisch hängen zusammen.
 */
export type WizardDiffModel = number[];

export function buildWizardDiffModel(diffSqByK: ReadonlyMap<number, SqAcc>, m0 = 30): WizardDiffModel {
  const model: number[] = [0];
  for (let k = 1; k <= 20; k++) {
    const a = diffSqByK.get(k);
    const prior = wizardPriorDiffSd(k) ** 2;
    model.push(safeDiv((a?.sum ?? 0) + m0 * prior, (a?.n ?? 0) + m0, prior));
  }
  return model;
}

/** σ_Paar einer Wizard-Partie: √(Σ_Runden E[(p_i − p_j)²]_k) */
export const wizardPairLuck = (model: WizardDiffModel, ks: readonly number[]): number =>
  Math.sqrt(Math.max(1, ks.reduce((v, k) => v + (model[k] ?? wizardPriorDiffSd(k) ** 2), 0)));

/* ------------------------------------------------------------ Canasta */

const gammaMean = (g: { shift: number; shape: number; scale: number }): number => g.shift + g.shape * g.scale;
const gammaVar = (g: { shape: number; scale: number }): number => g.shape * g.scale ** 2;

/** Startwert je Hand (≈ 1180 Punkte): eine Partei macht aus, die andere nicht – aus dem Startmodell der Siegchance */
export const CANASTA_PRIOR_DIFF_SD = Math.sqrt((gammaMean(CAN_PRIOR.out) - gammaMean(CAN_PRIOR.other)) ** 2 + gammaVar(CAN_PRIOR.out) + gammaVar(CAN_PRIOR.other));

/** Streuung des Vorsprungs zweier Parteien je Hand: √E[(s_t − s_u)²], geschrumpft zum Startwert (m0 Paare) */
export function buildCanastaDiffSd(acc: SqAcc, m0 = 30): number {
  const prior = CANASTA_PRIOR_DIFF_SD ** 2;
  return Math.sqrt(Math.max(1, safeDiv(acc.sum + m0 * prior, acc.n + m0, prior)));
}

/** σ_Paar einer Canasta-Partie: σ_Hand,Paar · √Hände */
export const canastaPairLuck = (diffSd: number, hands: number): number => Math.max(1, diffSd) * Math.sqrt(Math.max(1, hands));

/** So viele Hände dauert eine Partie bis 5000 ohne eigene Daten (Startmodell der Siegchance: 4,8) */
export const CANASTA_PRIOR_HANDS = 5;

/** Erwartete Hände bis 5000 aus euren Partien (auf 5000 umgerechnet), geschrumpft zum Startwert (m0 Partien) */
export const canastaHandsTo5000 = (handsTo5000: readonly number[], m0 = 3): number => (sum(handsTo5000) + m0 * CANASTA_PRIOR_HANDS) / (handsTo5000.length + m0);

/* ---------------------------------------------------------------- WPA */

/** wpa[p][i] = wp[p+1][i] − wp[p][i] (Runde/Hand p, 0-basiert) */
export function wpaFromSeries(wp: readonly (readonly number[])[]): number[][] {
  const out: number[][] = [];
  for (let p = 1; p < wp.length; p++) out.push(wp[p]!.map((x, i) => x - (wp[p - 1]![i] ?? 0)));
  return out;
}

/** Schlüsselrunde: max Σ|ΔWP|/2 */
export function keyRound(wpa: readonly (readonly number[])[]): { index: number; swing: number } {
  let best = { index: -1, swing: 0 };
  wpa.forEach((row, i) => {
    const sw = sum(row.map(Math.abs)) / 2;
    if (sw > best.swing) best = { index: i, swing: sw };
  });
  return best;
}
