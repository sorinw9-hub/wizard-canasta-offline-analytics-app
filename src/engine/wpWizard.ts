/**
 * Wizard-Siegwahrscheinlichkeit 2.0 – exakte, diskrete Rundenverteilung statt Normalverteilung.
 *
 * Je Spieler und Runde (k Karten, n Spieler):
 *   Treffer        (Wahrscheinlichkeit h):  20 + 10·b   mit b ~ P(b | Treffer)
 *   Fehlschlag     (1 − h):                 −10·m       mit m ~ P(m | Fehlschlag), 1 ≤ m ≤ k
 * Alle Teile lernt das Modell aus euren Runden (Empirical Bayes, gedämpft zu einem Prior).
 * Endstand = aktueller Stand + Summe der Restrunden (exakte Faltung, Punkte bleiben begrenzt);
 * Siegchance exakt mit geteiltem Sieg bei Gleichstand. Bekannte Ansagen der laufenden Runde fließen ein.
 * Tagesform: je Spieler und Partie eine unbekannte Verschiebung f ~ N(0, τ²) der Trefferquote (Logit).
 * Sie macht die Restrunden eines Spielers miteinander korreliert und verbreitert die Restverteilung –
 * kaum in der letzten Runde, deutlich bei vielen offenen Runden. τ misst das Modell aus euren Partien:
 * wie stark die tatsächlichen Restpunkte stärker streuen, als unabhängige Runden es erklären.
 */
import { clamp, winShares } from './stats';
import { convolve, distMoments, mixDists, pointDist, trimDist, winSharesFromDists, type Dist } from './wpCore';

/** Gittereinheit: alle Wizard-Punkte sind Vielfache von 10 */
export const WIZ_UNIT = 10;

/** Prior der Trefferquote bei k Karten und n Spielern */
export const hitPrior = (k: number, n: number): number => clamp(0.3 + 0.5 * Math.exp(-(k - 1) / 5.5) + 0.025 * (n - 4), 0.05, 0.95);

/** Natürliche Streuung der Stiche eines Spielers: √(k · 1/n · (1 − 1/n)) */
export const trickSd = (k: number, n: number): number => Math.sqrt(Math.max(0, k * (1 / n) * (1 - 1 / n)));

/** Prior der mittleren Fehlergröße (in Stichen) */
export const missMeanPrior = (k: number, n: number): number => 1 + 0.5 * Math.max(0, trickSd(k, n) - 0.7);

/** Abschlag (Logit) für ungewöhnliche Ansagen: weit über/unter k/n trifft seltener */
export function bidPenalty(b: number, k: number, n: number): number {
  const z = (b - k / n) / Math.max(0.3, trickSd(k, n));
  return 0.5 * Math.max(0, Math.abs(z) - 1.5) ** 2;
}

/** Stärke der Prior-Dämpfung (Pseudo-Beobachtungen) */
export const WIZ_PRIOR = { hitK: 20, hitCell: 40, bid: 12, miss: 12 } as const;

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export interface WizardObs {
  k: number;
  n: number;
  bid: number;
  tricks: number;
  /** Partie + Spieler: nur für die Tagesform-Schätzung (Runden einer Spieler-Partie gehören zusammen) */
  gameId?: string;
  playerId?: string;
}

interface Cell {
  N: number;
  hits: number;
  bid: number[];
  miss: number[];
}

export interface WizardWpModel {
  readonly cells: ReadonlyMap<string, Cell>;
  readonly byK: ReadonlyMap<number, { N: number; hits: number }>;
  /** Tagesform-Streuung τ (Logit der Trefferquote), gedämpft zum Prior */
  readonly tau: number;
  /** τ allein aus euren Daten (vor Dämpfung) und Anzahl Spieler-Partien dahinter */
  readonly tauData: number;
  readonly formUnits: number;
  /** Anzahl ausgewerteter Spieler-Runden */
  readonly obs: number;
  readonly memo: Map<string, unknown>;
}

const cellKey = (k: number, n: number) => `${k}|${n}`;

function memo<T>(m: WizardWpModel, key: string, make: () => T): T {
  let v = m.memo.get(key) as T | undefined;
  if (v === undefined) {
    v = make();
    m.memo.set(key, v);
  }
  return v;
}

/** Trefferquote bei (k, n), zweistufig gedämpft: Prior → alle Spielerzahlen bei k → genau (k, n) */
export function hitRate(m: WizardWpModel, k: number, n: number): number {
  return memo(m, `h|${k}|${n}`, () => {
    const pk = m.byK.get(k);
    const hk = ((pk?.hits ?? 0) + WIZ_PRIOR.hitK * hitPrior(k, n)) / ((pk?.N ?? 0) + WIZ_PRIOR.hitK);
    const c = m.cells.get(cellKey(k, n));
    return clamp(((c?.hits ?? 0) + WIZ_PRIOR.hitCell * hk) / ((c?.N ?? 0) + WIZ_PRIOR.hitCell), 0.02, 0.98);
  });
}

/** P(b | Treffer), b = 0 … k */
export function hitBidDist(m: WizardWpModel, k: number, n: number): Float64Array {
  return memo(m, `b|${k}|${n}`, () => {
    const prior = new Float64Array(k + 1);
    // Binomial(k, 1/n) – so verteilen sich Stiche auf n Spieler –, ungewöhnliche Ansagen gedämpft
    const q = 1 / n;
    let c = 1;
    for (let b = 0; b <= k; b++) {
      if (b > 0) c = (c * (k - b + 1)) / b;
      prior[b] = c * q ** b * (1 - q) ** (k - b) * Math.exp(-bidPenalty(b, k, n));
    }
    const ps = prior.reduce((a, x) => a + x, 0);
    const cell = m.cells.get(cellKey(k, n));
    const H = cell ? cell.bid.reduce((a, x) => a + x, 0) : 0;
    const out = new Float64Array(k + 1);
    for (let b = 0; b <= k; b++) out[b] = ((cell?.bid[b] ?? 0) + (WIZ_PRIOR.bid * prior[b]!) / ps) / (H + WIZ_PRIOR.bid);
    return out;
  });
}

/** P(m | Fehlschlag), Index m = 1 … k (Index 0 ungenutzt) */
export function missDist(m: WizardWpModel, k: number, n: number): Float64Array {
  return memo(m, `m|${k}|${n}`, () => {
    // Prior: geometrisch mit Mittelwert missMeanPrior, abgeschnitten bei k
    const mean = missMeanPrior(k, n);
    const rho = clamp(1 - 1 / mean, 0, 0.9);
    const prior = new Float64Array(k + 1);
    for (let x = 1; x <= k; x++) prior[x] = rho ** (x - 1);
    const ps = prior.reduce((a, x) => a + x, 0);
    const cell = m.cells.get(cellKey(k, n));
    const M = cell ? cell.miss.reduce((a, x) => a + x, 0) : 0;
    const out = new Float64Array(k + 1);
    for (let x = 1; x <= k; x++) out[x] = ((cell?.miss[x] ?? 0) + (WIZ_PRIOR.miss * prior[x]!) / ps) / (M + WIZ_PRIOR.miss);
    return out;
  });
}

const fKey = (f: number) => Math.round(f * 1e4);

/** Punkteverteilung einer Runde (Gitter 10 Punkte) bei unbekannter Ansage; f = Tagesform (Logit) */
export function roundDist(m: WizardWpModel, k: number, n: number, f = 0): Dist {
  return memo(m, `rd|${k}|${n}|${fKey(f)}`, () => {
    const h = sigmoid(logit(hitRate(m, k, n)) + f);
    const hb = hitBidDist(m, k, n);
    const md = missDist(m, k, n);
    // Index t ↔ Punkte 10·(t − k): Fehlschlag m → t = k − m, Treffer mit b → t = k + 2 + b
    const p = new Float64Array(2 * k + 3);
    for (let x = 1; x <= k; x++) p[k - x] = (1 - h) * md[x]!;
    for (let b = 0; b <= k; b++) p[k + 2 + b] = h * hb[b]!;
    return { lo: -k, p };
  });
}

/**
 * Punkteverteilung einer Runde bei BEKANNTER Ansage b:
 * Treffer 20 + 10b mit Trefferquote (inkl. Abschlag für ungewöhnliche Ansagen),
 * Fehlschläge mindestens so groß, wie die Ansage über das Übliche hinausgeht, höchstens max(b, k − b).
 */
export function roundDistWithBid(m: WizardWpModel, k: number, n: number, f: number, bid: number): Dist {
  const b = clamp(Math.round(bid), 0, k);
  return memo(m, `rb|${k}|${n}|${fKey(f)}|${b}`, () => {
    const h = sigmoid(logit(hitRate(m, k, n)) + f - bidPenalty(b, k, n));
    const md = missDist(m, k, n);
    const mMax = Math.max(b, k - b);
    const mMin = clamp(Math.round(Math.abs(b - k / n) - 1.5 * trickSd(k, n)), 1, Math.max(1, mMax));
    const w = new Float64Array(k + 1);
    let ws = 0;
    for (let x = mMin; x <= mMax; x++) {
      w[x] = md[x - mMin + 1] ?? 0;
      ws += w[x]!;
    }
    const p = new Float64Array(2 * k + 3);
    if (ws > 0) for (let x = mMin; x <= mMax; x++) p[k - x] = ((1 - h) * w[x]!) / ws;
    p[k + 2 + b] = ws > 0 ? h : 1;
    return trimDist({ lo: -k, p });
  });
}

// Gauß-Hermite (7 Knoten) für f ~ N(0, τ²): f_q = √2·τ·x_q, Gewicht ω_q/√π
const GH_X = [-2.651961356835233, -1.673551628767471, -0.816287882858965, 0, 0.816287882858965, 1.673551628767471, 2.651961356835233];
const GH_W = [0.000971781245099519, 0.054515582819127, 0.425607252610128, 0.810264617556807, 0.425607252610128, 0.054515582819127, 0.000971781245099519];

/** Stützstellen der Tagesform (bei τ ≈ 0 nur f = 0) */
export function formNodes(m: WizardWpModel): { f: number; w: number }[] {
  if (!(m.tau > 1e-3)) return [{ f: 0, w: 1 }];
  return GH_X.map((x, i) => ({ f: Math.SQRT2 * m.tau * x, w: GH_W[i]! / Math.sqrt(Math.PI) }));
}

/** Restverteilungen D[p] = Summe der Runden p+1 … R (p = 0 … R) bei fester Tagesform f */
export function remainingDists(m: WizardWpModel, n: number, R: number, f = 0): Dist[] {
  return memo(m, `rem|${n}|${R}|${fKey(f)}`, () => {
    const out: Dist[] = new Array(R + 1);
    out[R] = pointDist(0);
    for (let p = R - 1; p >= 0; p--) out[p] = convolve(roundDist(m, p + 1, n, f), out[p + 1]!);
    return out;
  });
}

/** Restverteilungen mit unbekannter Tagesform: Mischung über f ~ N(0, τ²) */
export function remainingMixed(m: WizardWpModel, n: number, R: number): Dist[] {
  return memo(m, `remx|${n}|${R}`, () => {
    const nodes = formNodes(m);
    const per = nodes.map((q) => remainingDists(m, n, R, q.f));
    return Array.from({ length: R + 1 }, (_, p) => mixDists(nodes.map((q, i) => ({ w: q.w, d: per[i]![p]! }))));
  });
}

/** Erwartungswert (μ), Varianz (σ²) und Form-Empfindlichkeit g = dμ/df einer Runde – in Gittereinheiten */
function roundStats(m: WizardWpModel, k: number, n: number): { mu: number; v: number; g: number } {
  return memo(m, `rs|${k}|${n}`, () => {
    const d0 = distMoments(roundDist(m, k, n, 0));
    const up = distMoments(roundDist(m, k, n, 0.05)).mean;
    const dn = distMoments(roundDist(m, k, n, -0.05)).mean;
    return { mu: d0.mean, v: d0.var, g: (up - dn) / 0.1 };
  });
}

/** Prior der Tagesform: τ₀ und wie viele Spieler-Partien er wiegt */
export const FORM_PRIOR = { tau: 0.3, units: 40, max: 0.8 } as const;

/** Modell aus allen gespielten Runden (Ansage, Stiche; Partie/Spieler für die Tagesform) */
export function buildWizardWpModel(obs: readonly WizardObs[]): WizardWpModel {
  const cells = new Map<string, Cell>();
  const byK = new Map<number, { N: number; hits: number }>();
  for (const o of obs) {
    if (!(o.k >= 1) || !(o.n >= 2)) continue;
    const key = cellKey(o.k, o.n);
    let c = cells.get(key);
    if (!c) {
      c = { N: 0, hits: 0, bid: new Array(o.k + 1).fill(0), miss: new Array(o.k + 1).fill(0) };
      cells.set(key, c);
    }
    const kk = byK.get(o.k) ?? { N: 0, hits: 0 };
    c.N++;
    kk.N++;
    const b = clamp(Math.round(o.bid), 0, o.k);
    const t = clamp(Math.round(o.tricks), 0, o.k);
    if (b === t) {
      c.hits++;
      kk.hits++;
      c.bid[b]!++;
    } else c.miss[Math.abs(t - b)]!++;
    byK.set(o.k, kk);
  }
  const base: WizardWpModel = { cells, byK, tau: 0, tauData: 0, formUnits: 0, obs: obs.length, memo: new Map() };
  // Tagesform per Momentenmethode an allen Schnittpunkten p einer Spieler-Partie:
  //   Restsumme U_p = Σ_{r>p} (x_r − μ_r),  V_p = Σ σ_r²,  G_p = Σ g_r   ⇒   E[U_p²] ≈ V_p + τ²·G_p²
  //   τ̂² = Σ (U_p² − V_p) / Σ G_p²
  const units = new Map<string, { k: number; x: number }[]>();
  for (const o of obs) {
    if (!o.gameId || !(o.k >= 1) || !(o.n >= 2)) continue;
    const key = `${o.gameId}|${o.playerId ?? ''}|${o.n}`;
    const b = clamp(Math.round(o.bid), 0, o.k);
    const t = clamp(Math.round(o.tricks), 0, o.k);
    const x = b === t ? 2 + b : -Math.abs(t - b);
    const arr = units.get(key) ?? [];
    arr.push({ k: o.k, x });
    units.set(key, arr);
  }
  let num = 0;
  let den = 0;
  let nUnits = 0;
  for (const [key, arr] of units) {
    if (arr.length < 3) continue;
    const n = Number(key.slice(key.lastIndexOf('|') + 1));
    arr.sort((a, b) => a.k - b.k);
    let U = 0;
    let V = 0;
    let G = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      const st = roundStats(base, arr[i]!.k, n);
      U += arr[i]!.x - st.mu;
      V += st.v;
      G += st.g;
      num += U * U - V;
      den += G * G;
    }
    nUnits++;
  }
  const tauData = den > 0 ? Math.sqrt(clamp(num / den, 0, FORM_PRIOR.max ** 2)) : 0;
  const wData = nUnits / (nUnits + FORM_PRIOR.units);
  const tau = Math.sqrt(wData * tauData ** 2 + (1 - wData) * FORM_PRIOR.tau ** 2);
  return { cells, byK, tau, tauData, formUnits: nUnits, obs: obs.length, memo: new Map() };
}

export const emptyWizardWpModel = (): WizardWpModel => buildWizardWpModel([]);

const toUnits = (score: number) => Math.round(score / WIZ_UNIT);

/**
 * Siegchance-Verlauf: wp[p][sitz] nach p gespielten Runden (p = 0 … gespielt), series[sitz][p] = Stand.
 * R = Gesamtrundenzahl (bei vorzeitigem Ende = gespielte Runden ⇒ letzter Wert steht fest).
 */
export function wizardWinProbSeries(m: WizardWpModel, series: readonly (readonly number[])[], R: number): number[][] {
  const n = series.length;
  if (!n) return [];
  const P = (series[0]?.length ?? 1) - 1;
  const RR = Math.max(R, P);
  const rem = remainingMixed(m, n, RR);
  const out: number[][] = [];
  for (let p = 0; p <= P; p++) {
    const scores = series.map((s) => s[p] ?? 0);
    out.push(
      p >= RR
        ? winShares(scores)
        : winSharesFromDists(
            scores.map(toUnits),
            scores.map(() => rem[p]!),
          ),
    );
  }
  return out;
}

/**
 * Siegchance JETZT: nach `played` Runden, mit den bereits bekannten Ansagen der laufenden Runde
 * (null = noch nicht angesagt).
 */
export function wizardLiveWinProb(
  m: WizardWpModel,
  totals: readonly number[],
  played: number,
  R: number,
  bids: readonly (number | null | undefined)[] = [],
): number[] {
  const n = totals.length;
  if (!n) return [];
  if (played >= R) return winShares(totals);
  const k = played + 1;
  const nodes = formNodes(m);
  const dists = totals.map((_, j) => {
    const b = bids[j];
    return mixDists(
      nodes.map((q) => {
        const rest = remainingDists(m, n, R, q.f)[played + 1]!;
        const now = b === null || b === undefined ? roundDist(m, k, n, q.f) : roundDistWithBid(m, k, n, q.f, b);
        return { w: q.w, d: convolve(now, rest) };
      }),
    );
  });
  return winSharesFromDists(totals.map(toUnits), dists);
}

/** Erwartete Punkte einer Runde für einen Durchschnittsspieler (für Erklärungen/Tests) */
export function expectedRoundPoints(m: WizardWpModel, k: number, n: number): number {
  return distMoments(roundDist(m, k, n, 0)).mean * WIZ_UNIT;
}
