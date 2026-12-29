/**
 * Gemeinsamer Kern der Siegwahrscheinlichkeiten: diskrete Verteilungen auf einem Punkte-Gitter,
 * Faltung und exakte Sieganteile (Gleichstand = geteilter Sieg).
 */
import { winShares } from './stats';

/** Diskrete Verteilung auf einem ganzzahligen Gitter: P(X = lo + t) = p[t]. */
export interface Dist {
  lo: number;
  p: Float64Array;
}

const TAIL_EPS = 1e-15;

export const pointDist = (x: number): Dist => ({ lo: x, p: Float64Array.of(1) });

export const distMass = (d: Dist): number => d.p.reduce((a, b) => a + b, 0);

export const distMean = (d: Dist): number => {
  let m = 0;
  d.p.forEach((v, t) => (m += v * (d.lo + t)));
  return m / Math.max(1e-300, distMass(d));
};

export const distMin = (d: Dist): number => d.lo;
export const distMax = (d: Dist): number => d.lo + d.p.length - 1;

/** Vernachlässigbare Ränder (< 1e-15) abschneiden – hält die Faltungen klein. */
export function trimDist(d: Dist, eps = TAIL_EPS): Dist {
  let a = 0;
  let b = d.p.length - 1;
  while (a < b && d.p[a]! < eps) a++;
  while (b > a && d.p[b]! < eps) b--;
  if (a === 0 && b === d.p.length - 1) return d;
  return { lo: d.lo + a, p: d.p.slice(a, b + 1) };
}

/** Faltung zweier unabhängiger Verteilungen: X + Y. */
export function convolve(x: Dist, y: Dist): Dist {
  const out = new Float64Array(x.p.length + y.p.length - 1);
  for (let i = 0; i < x.p.length; i++) {
    const xi = x.p[i]!;
    if (xi === 0) continue;
    for (let j = 0; j < y.p.length; j++) out[i + j]! += xi * y.p[j]!;
  }
  return trimDist({ lo: x.lo + y.lo, p: out });
}

/** Mischung von Verteilungen: Σ w_q · d_q (Gewichte summieren sich zu 1). */
export function mixDists(parts: readonly { w: number; d: Dist }[]): Dist {
  if (parts.length === 1) return parts[0]!.d;
  let lo = Infinity;
  let hi = -Infinity;
  for (const { d } of parts) {
    lo = Math.min(lo, d.lo);
    hi = Math.max(hi, d.lo + d.p.length - 1);
  }
  const p = new Float64Array(hi - lo + 1);
  for (const { w, d } of parts) {
    if (!(w > 0)) continue;
    const off = d.lo - lo;
    for (let t = 0; t < d.p.length; t++) p[off + t]! += w * d.p[t]!;
  }
  return trimDist({ lo, p });
}

/** Mittelwert und Varianz einer Verteilung (in Gittereinheiten). */
export function distMoments(d: Dist): { mean: number; var: number } {
  let s = 0;
  let m1 = 0;
  let m2 = 0;
  d.p.forEach((v, t) => {
    const x = d.lo + t;
    s += v;
    m1 += v * x;
    m2 += v * x * x;
  });
  const mean = m1 / Math.max(1e-300, s);
  return { mean, var: Math.max(0, m2 / Math.max(1e-300, s) - mean * mean) };
}

// Gauß-Legendre mit 4 Stützstellen auf [0, 1]: exakt für Polynome bis Grad 7 (≤ 8 Spieler)
const GL_U = [0.0694318442029737, 0.330009478207572, 0.669990521792428, 0.930568155797026];
const GL_W = [0.173927422568727, 0.326072577431273, 0.326072577431273, 0.173927422568727];

/**
 * Exakte Sieganteile für unabhängige Endstände F_j = offset_j + X_j (X_j ~ dists[j]) auf einem gemeinsamen Gitter.
 *   P_i = Σ_x P(F_i = x) · E[ 1/(1 + T) · 1{alle anderen ≤ x} ],  T = Anzahl der anderen mit F_j = x
 * Mit 1/(1+T) = ∫₀¹ u^T du ergibt sich das Integral eines Polynoms in u (Grad ≤ n − 1),
 * das die Gauß-Legendre-Regel exakt auswertet. Σ_i P_i = 1 (bis auf abgeschnittene Ränder, danach normiert).
 */
export function winSharesFromDists(offsets: readonly number[], dists: readonly Dist[]): number[] {
  const n = dists.length;
  if (n === 0) return [];
  if (n === 1) return [1];
  if (dists.every((d) => d.p.length === 1)) return winShares(offsets.map((o, j) => o + dists[j]!.lo));
  let lo = Infinity;
  let hi = -Infinity;
  dists.forEach((d, j) => {
    lo = Math.min(lo, offsets[j]! + d.lo);
    hi = Math.max(hi, offsets[j]! + d.lo + d.p.length - 1);
  });
  const L = hi - lo + 1;
  const P: Float64Array[] = [];
  const below: Float64Array[] = [];
  for (let j = 0; j < n; j++) {
    const d = dists[j]!;
    const pj = new Float64Array(L);
    const base = offsets[j]! + d.lo - lo;
    for (let t = 0; t < d.p.length; t++) pj[base + t] = d.p[t]!;
    const bj = new Float64Array(L);
    let c = 0;
    for (let x = 0; x < L; x++) {
      bj[x] = c;
      c += pj[x]!;
    }
    P.push(pj);
    below.push(bj);
  }
  // Ab hier kann überhaupt erst jemand gewinnen: alle anderen müssen ≤ x sein
  const mins = dists.map((d, j) => offsets[j]! + d.lo - lo).sort((a, b) => a - b);
  const xStart = mins[n - 2] ?? 0;
  const res = new Array<number>(n).fill(0);
  const pre = new Float64Array(n + 1);
  const suf = new Float64Array(n + 1);
  for (let x = xStart; x < L; x++) {
    let any = false;
    for (let j = 0; j < n; j++)
      if (P[j]![x]! > 0) {
        any = true;
        break;
      }
    if (!any) continue;
    for (let q = 0; q < GL_U.length; q++) {
      const u = GL_U[q]!;
      pre[0] = 1;
      for (let j = 0; j < n; j++) pre[j + 1] = pre[j]! * (below[j]![x]! + u * P[j]![x]!);
      suf[n] = 1;
      for (let j = n - 1; j >= 0; j--) suf[j] = suf[j + 1]! * (below[j]![x]! + u * P[j]![x]!);
      const w = GL_W[q]!;
      for (let i = 0; i < n; i++) {
        const pi = P[i]![x]!;
        if (pi > 0) res[i]! += w * pi * pre[i]! * suf[i + 1]!;
      }
    }
  }
  const tot = res.reduce((a, b) => a + b, 0);
  if (!(tot > 0) || !Number.isFinite(tot)) return winShares(offsets.map((o, j) => o + distMean(dists[j]!)));
  return res.map((v) => Math.min(1, Math.max(0, v / tot)));
}

/** FNV-1a-Hash → Seed für reproduzierbare Simulationen (gleicher Spielstand ⇒ gleiche Zahl). */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
