import { mean, safeDiv, sum, variance } from './stats';

/**
 * Streuungsmodelle für die Glücks-Streuung im Elo (σ_Spiel, Elo 3.0: σ_Paar) und WPA-Hilfen.
 * Die Siegwahrscheinlichkeit selbst rechnen wpWizard.ts (exakte Rundenverteilung) und
 * wpCanasta.ts (nachgespieltes Spielende).
 */

/* ------------------------------------------------------------- Wizard */

/** Prior-Standardabweichung der Rundenpunkte bei k Karten. */
export const wizardPriorSd = (k: number): number => 12 + 7 * k;

/** Varianzmodell: index k (1..20) → σ_k². Empirisch, Bayes-geschrumpft zum Prior (m0 = 30 Beobachtungen). */
export type WizardVarModel = number[];

export function buildWizardVarModel(pointsByK: ReadonlyMap<number, number[]>, m0 = 30): WizardVarModel {
  const model: number[] = [0];
  for (let k = 1; k <= 20; k++) {
    const xs = pointsByK.get(k) ?? [];
    const prior = wizardPriorSd(k) ** 2;
    const emp = xs.length >= 2 ? variance(xs) : prior;
    model.push(safeDiv(xs.length * emp + m0 * prior, xs.length + m0, prior));
  }
  return model;
}

/**
 * Elo 3.0 – Streuung des VORSPRUNGS zweier Spieler je Runde mit k Karten: index k → E[(p_i − p_j)²]
 * über alle Spieler-Paare aller Runden mit k Karten, Bayes-geschrumpft zum Prior 2σ_k² (m0 Paare).
 * Direkt gemessen statt 2σ² angenommen: Die Rundenpunkte am selben Tisch hängen zusammen.
 */
export type WizardDiffModel = number[];

export interface SqAcc {
  sum: number;
  n: number;
}

export function buildWizardDiffModel(diffSqByK: ReadonlyMap<number, SqAcc>, m0 = 30): WizardDiffModel {
  const model: number[] = [0];
  for (let k = 1; k <= 20; k++) {
    const a = diffSqByK.get(k);
    const prior = 2 * wizardPriorSd(k) ** 2;
    const n = a?.n ?? 0;
    model.push(safeDiv((a?.sum ?? 0) + m0 * prior, n + m0, prior));
  }
  return model;
}

/** σ_Paar einer Wizard-Partie: √(Σ_Runden E[(p_i − p_j)²]_k) */
export const wizardPairLuck = (model: WizardDiffModel, ks: readonly number[]): number =>
  Math.sqrt(Math.max(1, ks.reduce((v, k) => v + (model[k] ?? 2 * wizardPriorSd(k) ** 2), 0)));

/* ------------------------------------------------------------ Canasta */

/** Elo 3.0 – Streuung des Vorsprungs zweier Parteien je Hand: √E[(s_t − s_u)²], geschrumpft zum Prior √2 · 450 */
export function buildCanastaDiffSd(acc: SqAcc, m0 = 30): number {
  const prior = 2 * 450 ** 2;
  return Math.sqrt(Math.max(1, safeDiv(acc.sum + m0 * prior, acc.n + m0, prior)));
}

/** σ_Paar einer Canasta-Partie: σ_Hand,Paar · √Hände */
export const canastaPairLuck = (diffSd: number, hands: number): number => Math.max(1, diffSd) * Math.sqrt(Math.max(1, hands));

export interface CanastaPaceModel {
  mu: number;
  sd: number;
  avgHands: number;
}

export function buildCanastaPaceModel(handScores: readonly number[], handsPerGame: readonly number[], m0 = 30): CanastaPaceModel {
  const muPrior = 600;
  const varPrior = 450 ** 2;
  const n = handScores.length;
  const mu = safeDiv(n * mean(handScores, muPrior) + m0 * muPrior, n + m0, muPrior);
  const v = safeDiv(n * (n >= 2 ? variance(handScores) : varPrior) + m0 * varPrior, n + m0, varPrior);
  const avgHands = handsPerGame.length ? mean(handsPerGame as number[], 8) : 8;
  return { mu: Math.max(50, mu), sd: Math.sqrt(Math.max(1, v)), avgHands: Math.max(1, avgHands) };
}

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
