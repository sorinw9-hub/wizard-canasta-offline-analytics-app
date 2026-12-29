/** Reine, NaN-sichere Statistik-Primitive. Keine Funktion liefert NaN/Infinity. */

export const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Division mit Fallback bei Nenner 0 oder nicht-endlichem Ergebnis. */
export function safeDiv(a: number, b: number, fallback = 0): number {
  if (!isNum(a) || !isNum(b) || b === 0) return fallback;
  const r = a / b;
  return Number.isFinite(r) ? r : fallback;
}

export const clamp = (x: number, lo: number, hi: number): number =>
  !isNum(x) ? lo : x < lo ? lo : x > hi ? hi : x;

export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function mean(xs: readonly number[], fallback = 0): number {
  return xs.length === 0 ? fallback : safeDiv(sum(xs), xs.length, fallback);
}

/** Stichproben-Standardabweichung (n−1). n < 2 → 0. */
export function stdDev(xs: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const m = mean(xs);
  let ss = 0;
  for (const x of xs) ss += (x - m) * (x - m);
  const v = ss / (n - 1);
  return v > 0 && Number.isFinite(v) ? Math.sqrt(v) : 0;
}

export function variance(xs: readonly number[]): number {
  const s = stdDev(xs);
  return s * s;
}

/** Quantil mit linearer Interpolation (R Typ 7). Leere Liste → fallback. */
export function quantile(xs: readonly number[], q: number, fallback = 0): number {
  if (xs.length === 0) return fallback;
  const s = [...xs].sort((a, b) => a - b);
  const pos = clamp(q, 0, 1) * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = s[lo] ?? fallback;
  const b = s[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

export const median = (xs: readonly number[], fallback = 0) => quantile(xs, 0.5, fallback);
export const iqr = (xs: readonly number[]) => (xs.length === 0 ? 0 : quantile(xs, 0.75) - quantile(xs, 0.25));

export function minOf(xs: readonly number[], fallback = 0): number {
  if (xs.length === 0) return fallback;
  let m = Infinity;
  for (const x of xs) if (x < m) m = x;
  return Number.isFinite(m) ? m : fallback;
}

export function maxOf(xs: readonly number[], fallback = 0): number {
  if (xs.length === 0) return fallback;
  let m = -Infinity;
  for (const x of xs) if (x > m) m = x;
  return Number.isFinite(m) ? m : fallback;
}

export interface Interval {
  lo: number;
  hi: number;
}

/** Wilson-Score-Intervall (z = 1.96) in Prozent. Erlaubt fraktionale Erfolge (geteilte Siege). */
export function wilson(successes: number, n: number, z = 1.96): Interval {
  if (!isNum(n) || n <= 0) return { lo: 0, hi: 100 };
  const p = clamp(safeDiv(successes, n), 0, 1);
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt(Math.max(0, (p * (1 - p)) / n + z2 / (4 * n * n)))) / denom;
  return { lo: clamp((center - half) * 100, 0, 100), hi: clamp((center + half) * 100, 0, 100) };
}

/**
 * 95-%-Zufallsspanne (±) einer Quoten-Differenz in Prozentpunkten: So groß wird sie bei gleicher Trefferchance in rund
 * 19 von 20 Fällen höchstens. Je Gruppe werden ein Erfolg und ein Misserfolg dazugedacht (p̃ = (x+1)/(n+2)), sonst wäre
 * die Spanne bei 0 oder 100 % null. Geteilt wird durch das echte n: Mit n + 2 gäbe es bei kleinen Stichproben zwei- bis
 * dreimal so viele Fehlalarme wie gewollt. Quoten in % (0–100).
 */
export function rateDiffBand(rate1: number, n1: number, rate2: number, n2: number): number {
  const v = (rate: number, n: number) => {
    const p = ((rate / 100) * n + 1) / (n + 2);
    return (p * (1 - p)) / Math.max(1, n);
  };
  return 1.96 * Math.sqrt(v(rate1, n1) + v(rate2, n2)) * 100;
}

/** Eine Schicht (z. B. gleiche Kartenzahl): Treffer und Versuche der beobachteten Gruppe a und der Vergleichsgruppe b */
export interface Stratum {
  a: { n: number; hits: number };
  b: { n: number; hits: number };
}

export interface StandardizedDiff {
  /** Beobachtungen aus a, für die es in ihrer Schicht einen Vergleich gibt */
  n: number;
  /** Trefferquote von a in diesen Schichten und die der Vergleichsgruppe, gewichtet wie a (beide in %) */
  rate: number;
  ref: number;
  /** rate − ref in Prozentpunkten und die 95-%-Zufallsspanne (±) dazu */
  delta: number;
  band: number;
}

/** Trefferquote einer Gruppe gegen die Vergleichsgruppe unter gleichen Bedingungen; null, wenn keine Schicht beide enthält. */
export function standardizedDiff(strata: readonly Stratum[]): StandardizedDiff | null {
  const ok = strata.filter((s) => s.a.n > 0 && s.b.n > 0);
  const n = sum(ok.map((s) => s.a.n));
  if (!n) return null;
  const hits = sum(ok.map((s) => s.a.hits));
  let ref = 0;
  const pa = (hits + 1) / (n + 2);
  let v = (pa * (1 - pa)) / n;
  for (const { a, b } of ok) {
    const w = a.n / n;
    const pb = (b.hits + 1) / (b.n + 2);
    ref += (w * b.hits) / b.n;
    v += (w * w * pb * (1 - pb)) / b.n;
  }
  const rate = hits / n;
  return { n, rate: rate * 100, ref: ref * 100, delta: (rate - ref) * 100, band: 1.96 * Math.sqrt(v) * 100 };
}

/** Empirical-Bayes-Shrinkage: (n·raw + m·μ) / (n + m). */
export function shrink(raw: number, n: number, globalMean: number, m: number): number {
  return safeDiv(n * raw + m * globalMean, n + m, globalMean);
}

/** Prozentwert sicher in [0, 100]. */
export const pct = (a: number, b: number): number => clamp(safeDiv(a, b) * 100, 0, 100);

/* ---------------------------------------------------- Normalverteilung */

const SQRT2PI = Math.sqrt(2 * Math.PI);
export const normPdf = (z: number): number => Math.exp(-0.5 * z * z) / SQRT2PI;

/** Φ(z) über erfc-Approximation (W. J. Cody / Numerical Recipes, |ε| < 1.2e-7). */
export function normCdf(z: number): number {
  if (!isNum(z)) return z === Infinity ? 1 : 0;
  const t = 1 / (1 + 0.5 * Math.abs(z / Math.SQRT2));
  const x = Math.abs(z / Math.SQRT2);
  const y =
    t *
    Math.exp(
      -x * x -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  const erfc = z >= 0 ? y : 2 - y;
  return clamp(1 - 0.5 * erfc, 0, 1);
}

/** Φ⁻¹(p) – Quantil der Standardnormalverteilung (P. J. Acklam, relativer Fehler < 1,2e-9). */
export function normInv(p: number): number {
  if (!(p > 0)) return -Infinity;
  if (!(p < 1)) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p > 1 - lo) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/* ------------------------------------------------------ Ränge mit Ties */

/**
 * Ränge (1 = bester) für höhere-ist-besser Scores; Gleichstände erhalten den Durchschnittsrang.
 * [10, 30, 30, 5] → [3, 1.5, 1.5, 4]
 */
/** Wettkampf-Platz für die Anzeige (Scores 9-7-7-3 → 1-2-2-4): 1 + Anzahl strikt besserer Scores. Analytics nutzen averageRanks. */
export function competitionPlaces(scores: readonly number[]): number[] {
  return scores.map((s) => 1 + scores.filter((x) => x > s).length);
}

export function averageRanks(scores: readonly number[]): number[] {
  const idx = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  const ranks = new Array<number>(scores.length).fill(0);
  let pos = 0;
  while (pos < idx.length) {
    let end = pos;
    while (end + 1 < idx.length && idx[end + 1]!.s === idx[pos]!.s) end++;
    const avg = (pos + 1 + end + 1) / 2;
    for (let q = pos; q <= end; q++) ranks[idx[q]!.i] = avg;
    pos = end + 1;
  }
  return ranks;
}

/** Sieganteile: m geteilte Erste erhalten je 1/m. Σ = 1 (bei n ≥ 1). */
export function winShares(scores: readonly number[]): number[] {
  if (scores.length === 0) return [];
  const best = maxOf(scores);
  const m = scores.filter((s) => s === best).length;
  return scores.map((s) => (s === best ? 1 / m : 0));
}

/** Normalisierter Platzierungs-Score in [0, 100]. */
export function placementScore(rank: number, n: number): number {
  if (n <= 1) return 100;
  return clamp(((n - rank) / (n - 1)) * 100, 0, 100);
}

export function isPodium(rank: number, n: number): boolean {
  return rank <= (n <= 3 ? Math.max(1, n - 1) : 3);
}

/** Längste Serie von true-Werten. */
export function longestRun(xs: readonly boolean[]): number {
  let best = 0;
  let cur = 0;
  for (const x of xs) {
    cur = x ? cur + 1 : 0;
    if (cur > best) best = cur;
  }
  return best;
}

/** Aktuelle Serie am Ende. */
export function trailingRun(xs: readonly boolean[]): number {
  let c = 0;
  for (let i = xs.length - 1; i >= 0 && xs[i]; i--) c++;
  return c;
}

/** Perzentil-Rang (0–100) eines Wertes innerhalb einer Gruppe (mid-rank). */
export function percentileRank(value: number, group: readonly number[]): number {
  if (group.length <= 1) return 50;
  let below = 0;
  let equal = 0;
  for (const g of group) {
    if (g < value) below++;
    else if (g === value) equal++;
  }
  return clamp(safeDiv(below + Math.max(0, equal - 1) / 2, group.length - 1) * 100, 0, 100);
}

/** Deterministischer PRNG (Mulberry32) für Demo & Fuzz. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gauß-Zufallszahl (Box-Muller) aus uniformem PRNG. */
export function gauss(r: () => number): number {
  const u = Math.max(1e-12, r());
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
