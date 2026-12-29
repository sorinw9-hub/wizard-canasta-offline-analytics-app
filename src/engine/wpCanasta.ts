/**
 * Canasta-Siegwahrscheinlichkeit 2.0 – das Spielende wird nachgespielt statt geschätzt.
 *
 * Hand-Modell: gemeinsame Verteilung der Handpunkte aller Parteien. Grundlage sind eure Hände
 * (geglättet, Parteien vertauschbar), gemischt mit einem Prior mit realistisch breiten Rändern:
 *   ausmachende Partei  100 + Gamma(2,6; 470)   ≈ 1320 ± 760
 *   andere Partei       −450 + Gamma(3,4; 320)  ≈  640 ± 590
 * (Joker-Canasta 1000, alle Roten Dreien 800 usw. machen Hände mit 2000+ Unterschied möglich:
 *  im Prior ≈ 8 % aller Hände.)
 * Regeln: Die Partie endet nach der Hand, in der eine Partei das Ziel erreicht; der höchste Stand
 * gewinnt (Gleichstand geteilt). Wer kurz vor dem Ziel steht, beendet die Partie also meist mit der
 * nächsten Hand – der Rückstand muss in genau dieser Hand aufgeholt werden.
 * 2 Parteien mit Ziel: exakte Rekursion über alle Spielstände (dynamische Programmierung).
 * 2 Parteien Open End: exakte Faltung der Hand-Differenzen über die Ø Resthände.
 * 3+ Parteien: reproduzierbare Simulation (gleicher Stand ⇒ gleiche Zahl).
 */
import { maxOf, rng, winShares } from './stats';
import { convolve, hashSeed, trimDist, type Dist } from './wpCore';

/** Raster der ersten Hand (exakt ausgewertet) und der Rekursion */
const FINE = 100;
const COARSE = 200;
const H_MIN = -1500;
const H_MAX = 6000;
const NF = (H_MAX - H_MIN) / FINE + 1;
const C_MIN = -1600;
const NC = (H_MAX - C_MIN) / COARSE + 1;
/** tiefster Spielstand der Rekursion (darunter wird geklemmt) */
const G_LOW = -2000;
/** Glättung eurer Hände (Kernbreite in Punkten) */
const BANDWIDTH = 150;
/** Prior-Gewicht in Händen: nach 15 eigenen Händen zählen eure Daten zur Hälfte */
export const CAN_PRIOR_HANDS = 15;
export const CAN_PRIOR = { out: { shift: 100, shape: 2.6, scale: 470 }, other: { shift: -450, shape: 3.4, scale: 320 } } as const;
/** Simulationen für 3+ Parteien: aktueller Stand bzw. ältere Punkte des Verlaufs */
export const CAN_SIMS = 2000;
export const CAN_SIMS_HISTORY = 1000;

export interface CanastaWpModel {
  /** feines Raster (100er-Schritte): Hand-Paare (x, y) mit Wahrscheinlichkeit p, 2 Parteien */
  fx: Int32Array;
  fy: Int32Array;
  fp: Float64Array;
  /** grobes Raster (200er-Schritte) für die Rekursion */
  cx: Int32Array;
  cy: Int32Array;
  cp: Float64Array;
  /** Hand-Vektoren je Parteienzahl für Simulationen */
  pool: ReadonlyMap<number, readonly (readonly number[])[]>;
  /** Anzahl eigener Hände mit 2 Parteien im Modell */
  hands2: number;
  /** Ø Hände einer Open-End-Partie */
  openHands: number;
  /** Kennzahlen des Hand-Modells (für Erklärung und Tests) */
  stats: { meanSide: number; sdSide: number; sdDiff: number; pSwing1500: number; pSwing2000: number };
  priorOut: Float64Array;
  priorOther: Float64Array;
  /** kumulierte Prior-Verteilungen (schnelles Ziehen per Binärsuche) */
  cdfOut: Float64Array;
  cdfOther: Float64Array;
  tables: Map<number, DpTable>;
  /** Open End, 2 Parteien: Verteilung der Summe von h Hand-Differenzen (100er-Raster) */
  diffSums: Map<number, Dist>;
}

interface DpTable {
  T: number;
  NG: number;
  g0: number;
  W: Float64Array;
}

const gridF = (i: number) => H_MIN + i * FINE;

/** Diskretisierte (verschobene) Gamma-Dichte auf dem feinen Raster, normiert */
function gammaGrid(shift: number, shape: number, scale: number): Float64Array {
  const out = new Float64Array(NF);
  const logs: number[] = [];
  for (let i = 0; i < NF; i++) {
    const g = gridF(i) - shift;
    logs.push(g > 0 ? (shape - 1) * Math.log(g) - g / scale : -Infinity);
  }
  const mx = Math.max(...logs);
  let s = 0;
  for (let i = 0; i < NF; i++) {
    out[i] = Number.isFinite(logs[i]!) ? Math.exp(logs[i]! - mx) : 0;
    s += out[i]!;
  }
  for (let i = 0; i < NF; i++) out[i]! /= s;
  return out;
}

/** Gauß-Kern auf dem feinen Raster um x (normiert) */
function kernel(x: number): { i0: number; w: number[] } {
  const c = (Math.min(H_MAX, Math.max(H_MIN, x)) - H_MIN) / FINE;
  const span = Math.ceil((3 * BANDWIDTH) / FINE);
  const i0 = Math.max(0, Math.floor(c) - span);
  const i1 = Math.min(NF - 1, Math.ceil(c) + span);
  const w: number[] = [];
  let s = 0;
  for (let i = i0; i <= i1; i++) {
    const z = ((i - c) * FINE) / BANDWIDTH;
    const v = Math.exp(-0.5 * z * z);
    w.push(v);
    s += v;
  }
  return { i0, w: w.map((v) => v / s) };
}

/**
 * Modell aus allen gespielten Händen. `hands`: Handpunkte je Partei (beliebige Parteienzahl),
 * `openHandsPerGame`: Handanzahl beendeter Open-End-Partien.
 */
export function buildCanastaWpModel(
  hands: readonly (readonly number[])[],
  openHandsPerGame: readonly number[] = [],
  prior: { out: { shift: number; shape: number; scale: number }; other: { shift: number; shape: number; scale: number } } = CAN_PRIOR,
): CanastaWpModel {
  const priorOut = gammaGrid(prior.out.shift, prior.out.shape, prior.out.scale);
  const priorOther = gammaGrid(prior.other.shift, prior.other.shape, prior.other.scale);
  const J = new Float64Array(NF * NF);
  // Prior: eine der beiden Parteien macht aus (je ½)
  for (let i = 0; i < NF; i++) for (let j = 0; j < NF; j++) J[i * NF + j] = 0.5 * (priorOut[i]! * priorOther[j]! + priorOther[i]! * priorOut[j]!);
  const two = hands.filter((h) => h.length === 2 && h.every(Number.isFinite));
  const N = two.length;
  if (N) {
    const E = new Float64Array(NF * NF);
    const add = (x: number, y: number, wt: number) => {
      const kx = kernel(x);
      const ky = kernel(y);
      kx.w.forEach((a, di) => ky.w.forEach((b, dj) => (E[(kx.i0 + di) * NF + ky.i0 + dj]! += wt * a * b)));
    };
    for (const [x, y] of two) {
      // Parteien sind vertauschbar: jede Hand zählt in beiden Richtungen
      add(x!, y!, 0.5 / N);
      add(y!, x!, 0.5 / N);
    }
    const wE = N / (N + CAN_PRIOR_HANDS);
    for (let c = 0; c < J.length; c++) J[c] = wE * E[c]! + (1 - wE) * J[c]!;
  }
  // feine Liste
  const fx: number[] = [];
  const fy: number[] = [];
  const fp: number[] = [];
  let tot = 0;
  for (let c = 0; c < J.length; c++) tot += J[c]!;
  const C = new Float64Array(NC * NC);
  for (let i = 0; i < NF; i++)
    for (let j = 0; j < NF; j++) {
      const p = J[i * NF + j]! / tot;
      if (p < 1e-10) continue;
      fx.push(gridF(i));
      fy.push(gridF(j));
      fp.push(p);
      // aufs grobe Raster verteilen (lineare Gewichte ⇒ Mittelwert bleibt exakt)
      const px = (gridF(i) - C_MIN) / COARSE;
      const py = (gridF(j) - C_MIN) / COARSE;
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const ax = px - ix;
      const ay = py - iy;
      for (const [ddx, wx] of [
        [0, 1 - ax],
        [1, ax],
      ] as const)
        for (const [ddy, wy] of [
          [0, 1 - ay],
          [1, ay],
        ] as const) {
          const w = wx * wy;
          if (w > 0) C[Math.min(NC - 1, ix + ddx) * NC + Math.min(NC - 1, iy + ddy)]! += p * w;
        }
    }
  const cx: number[] = [];
  const cy: number[] = [];
  const cp: number[] = [];
  for (let i = 0; i < NC; i++)
    for (let j = 0; j < NC; j++) {
      const p = C[i * NC + j]!;
      if (p < 1e-11) continue;
      cx.push(C_MIN + i * COARSE);
      cy.push(C_MIN + j * COARSE);
      cp.push(p);
    }
  // Kennzahlen
  let m = 0;
  let m2 = 0;
  let d2 = 0;
  let sw15 = 0;
  let sw20 = 0;
  const fpS = fp.reduce((a, b) => a + b, 0);
  fp.forEach((p, c) => {
    const x = fx[c]!;
    const y = fy[c]!;
    m += (p * x) / fpS;
    m2 += (p * x * x) / fpS;
    d2 += (p * (x - y) * (x - y)) / fpS;
    if (Math.abs(x - y) > 1500) sw15 += p / fpS;
    if (Math.abs(x - y) > 2000) sw20 += p / fpS;
  });
  const pool = new Map<number, (readonly number[])[]>();
  for (const h of hands) {
    if (h.length < 2 || !h.every(Number.isFinite)) continue;
    const arr = pool.get(h.length) ?? [];
    arr.push(h);
    pool.set(h.length, arr);
  }
  const openHands = (openHandsPerGame.reduce((a, b) => a + b, 0) + 3 * 6) / (openHandsPerGame.length + 3);
  return {
    fx: Int32Array.from(fx),
    fy: Int32Array.from(fy),
    fp: Float64Array.from(fp, (p) => p / fpS),
    cx: Int32Array.from(cx),
    cy: Int32Array.from(cy),
    cp: Float64Array.from(cp),
    pool,
    hands2: N,
    openHands,
    stats: { meanSide: m, sdSide: Math.sqrt(Math.max(0, m2 - m * m)), sdDiff: Math.sqrt(d2), pSwing1500: sw15, pSwing2000: sw20 },
    priorOut,
    priorOther,
    cdfOut: cumulative(priorOut),
    cdfOther: cumulative(priorOther),
    tables: new Map(),
    diffSums: new Map(),
  };
}

export const emptyCanastaWpModel = (): CanastaWpModel => buildCanastaWpModel([]);

/**
 * Rekursion für 2 Parteien und Ziel T auf dem groben Raster g_i = T − 50 − 200·(NG − 1 − i):
 *   W(a, b) = Σ P(x, y) · [ max(a+x, b+y) ≥ T ? 1{a+x > b+y} (+½ bei Gleichstand) : W(a+x, b+y) ]
 * Gauß-Seidel in absteigender Summe a + b, bis sich nichts mehr ändert.
 */
function dpTable(m: CanastaWpModel, T: number): DpTable {
  const hit = m.tables.get(T);
  if (hit) return hit;
  const NG = Math.floor((T - 50 - G_LOW) / COARSE) + 1;
  const g0 = T - 50 - COARSE * (NG - 1);
  const W = new Float64Array(NG * NG);
  for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) W[i * NG + j] = i > j ? 0.75 : i < j ? 0.25 : 0.5;
  const dx = Array.from(m.cx, (x) => x / COARSE);
  const dy = Array.from(m.cy, (y) => y / COARSE);
  const cp = m.cp;
  const K = cp.length;
  const order: number[] = [];
  for (let s = 2 * (NG - 1); s >= 0; s--) for (let i = Math.min(NG - 1, s); i >= 0 && s - i < NG; i--) order.push(i * NG + (s - i));
  for (let sweep = 0; sweep < 60; sweep++) {
    let delta = 0;
    for (const idx of order) {
      const i = Math.floor(idx / NG);
      const j = idx - i * NG;
      let v = 0;
      for (let c = 0; c < K; c++) {
        const i2 = i + dx[c]!;
        const j2 = j + dy[c]!;
        if (i2 >= NG || j2 >= NG) v += cp[c]! * (i2 > j2 ? 1 : i2 === j2 ? 0.5 : 0);
        else v += cp[c]! * W[(i2 < 0 ? 0 : i2) * NG + (j2 < 0 ? 0 : j2)]!;
      }
      delta = Math.max(delta, Math.abs(v - W[idx]!));
      W[idx] = v;
    }
    if (delta < 1e-10) break;
  }
  const t: DpTable = { T, NG, g0, W };
  m.tables.set(T, t);
  return t;
}

/** W(a, b) bilinear aus der Tabelle (beide Stände < T) */
function interp(t: DpTable, a: number, b: number): number {
  const pa = Math.min(t.NG - 1, Math.max(0, (a - t.g0) / COARSE));
  const pb = Math.min(t.NG - 1, Math.max(0, (b - t.g0) / COARSE));
  const i0 = Math.min(t.NG - 2, Math.floor(pa));
  const j0 = Math.min(t.NG - 2, Math.floor(pb));
  const fa = pa - i0;
  const fb = pb - j0;
  const W = t.W;
  const N = t.NG;
  return (
    (1 - fa) * (1 - fb) * W[i0 * N + j0]! + fa * (1 - fb) * W[(i0 + 1) * N + j0]! + (1 - fa) * fb * W[i0 * N + j0 + 1]! + fa * fb * W[(i0 + 1) * N + j0 + 1]!
  );
}

/** Exakt für 2 Parteien mit Ziel: nächste Hand auf dem feinen Raster, danach die Tabelle */
function twoSides(m: CanastaWpModel, a: number, b: number, T: number): number[] {
  const t = dpTable(m, T);
  let pa = 0;
  const { fx, fy, fp } = m;
  for (let c = 0; c < fp.length; c++) {
    const a2 = a + fx[c]!;
    const b2 = b + fy[c]!;
    if (a2 >= T || b2 >= T) pa += fp[c]! * (a2 > b2 ? 1 : a2 === b2 ? 0.5 : 0);
    else pa += fp[c]! * interp(t, a2, b2);
  }
  pa = Math.min(1, Math.max(0, pa));
  return [pa, 1 - pa];
}

function cumulative(pmf: Float64Array): Float64Array {
  const c = new Float64Array(pmf.length);
  let acc = 0;
  for (let i = 0; i < pmf.length; i++) c[i] = acc += pmf[i]!;
  for (let i = 0; i < c.length; i++) c[i]! /= acc || 1;
  return c;
}

/** Ziehen aus dem Prior-Raster per Binärsuche, gleichverteilt innerhalb der 100er-Zelle */
function sampleGrid(cdf: Float64Array, r: () => number): number {
  const u = r();
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! < u) lo = mid + 1;
    else hi = mid;
  }
  return gridF(lo) + (r() - 0.5) * FINE;
}

/** Eine Hand für S Parteien in `out` ziehen: eure Hände (Parteien zufällig vertauscht, geglättet) oder der Prior */
function sampleHand(m: CanastaWpModel, S: number, r: () => number, out: number[], idx: number[]): void {
  const pool = m.pool.get(S);
  if (pool && pool.length && r() < pool.length / (pool.length + CAN_PRIOR_HANDS)) {
    const v = pool[Math.floor(r() * pool.length)]!;
    for (let i = 0; i < S; i++) idx[i] = i;
    for (let i = S - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = idx[i]!;
      idx[i] = idx[j]!;
      idx[j] = t;
    }
    for (let i = 0; i < S; i++) out[i] = v[idx[i]!]! + (r() + r() + r() + r() - 2) * BANDWIDTH * Math.sqrt(3);
    return;
  }
  const o = Math.floor(r() * S);
  for (let i = 0; i < S; i++) out[i] = sampleGrid(i === o ? m.cdfOut : m.cdfOther, r);
}

/** Simulation (3+ Parteien oder Open End), reproduzierbar über den Spielstand – exportiert für Gegenproben */
export function canastaWinProbSim(m: CanastaWpModel, scores: readonly number[], target: number | null, played: number, sims = CAN_SIMS): number[] {
  const S = scores.length;
  const r = rng(hashSeed(`${scores.join(',')}|${played}|${target ?? 'open'}`));
  const acc = new Array<number>(S).fill(0);
  const openRest = openRestHands(m, played);
  const sc = new Array<number>(S);
  const v = new Array<number>(S).fill(0);
  const idx = new Array<number>(S).fill(0);
  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < S; i++) sc[i] = scores[i]!;
    for (let h = 1; h <= 60; h++) {
      sampleHand(m, S, r, v, idx);
      let top = -Infinity;
      for (let i = 0; i < S; i++) {
        sc[i]! += v[i]!;
        if (sc[i]! > top) top = sc[i]!;
      }
      if (target !== null ? top >= target : h >= openRest) break;
    }
    let top = -Infinity;
    let cnt = 0;
    for (let i = 0; i < S; i++) {
      if (sc[i]! > top) {
        top = sc[i]!;
        cnt = 1;
      } else if (sc[i] === top) cnt++;
    }
    for (let i = 0; i < S; i++) if (sc[i] === top) acc[i]! += 1 / cnt;
  }
  return acc.map((x) => x / sims);
}

/** Open End: so viele Hände spielt ihr im Schnitt noch (mindestens 1) */
const openRestHands = (m: CanastaWpModel, played: number) => Math.max(1, Math.round(m.openHands - played));

/** Summe von h Hand-Differenzen (Partei 1 − Partei 2) auf dem 100er-Raster, exakt gefaltet */
function diffSum(m: CanastaWpModel, h: number): Dist {
  let d = m.diffSums.get(h);
  if (d) return d;
  if (h <= 1) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let c = 0; c < m.fp.length; c++) {
      const x = (m.fx[c]! - m.fy[c]!) / FINE;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    const p = new Float64Array(hi - lo + 1);
    for (let c = 0; c < m.fp.length; c++) p[(m.fx[c]! - m.fy[c]!) / FINE - lo]! += m.fp[c]!;
    d = trimDist({ lo, p });
  } else d = convolve(diffSum(m, h - 1), diffSum(m, 1));
  m.diffSums.set(h, d);
  return d;
}

/**
 * Open End mit 2 Parteien exakt: nach H Resthänden gewinnt, wer vorne liegt.
 * P(a − b + 100·D > 0), jede Rasterzelle gleichverteilt auf ±50 Punkte geglättet.
 */
function twoSidesOpen(m: CanastaWpModel, a: number, b: number, played: number): number[] {
  const D = diffSum(m, openRestHands(m, played));
  const gap = b - a;
  let pa = 0;
  D.p.forEach((p, t) => {
    const x = (D.lo + t) * FINE;
    pa += p * Math.min(1, Math.max(0, (x + FINE / 2 - gap) / FINE));
  });
  pa = Math.min(1, Math.max(0, pa));
  return [pa, 1 - pa];
}

/** Siegchance vom aktuellen Stand aus (Partie noch offen). */
export function canastaWinProb(m: CanastaWpModel, scores: readonly number[], target: number | null, played: number, sims = CAN_SIMS): number[] {
  const S = scores.length;
  if (S === 0) return [];
  if (S === 1) return [1];
  if (target !== null && maxOf(scores as number[]) >= target) return winShares(scores);
  if (S === 2) return target !== null ? twoSides(m, scores[0]!, scores[1]!, target) : twoSidesOpen(m, scores[0]!, scores[1]!, played);
  return canastaWinProbSim(m, scores, target, played, sims);
}

/** wp[h][partei] nach h Händen; `decided` = Partei beendet ⇒ letzter Stand steht fest. */
export function canastaWinProbSeries(
  m: CanastaWpModel,
  series: readonly (readonly number[])[],
  target: number | null,
  decided: boolean,
): number[][] {
  const H = (series[0]?.length ?? 1) - 1;
  const out: number[][] = [];
  for (let h = 0; h <= H; h++) {
    const scores = series.map((s) => s[h] ?? 0);
    out.push(h === H && decided ? winShares(scores) : canastaWinProb(m, scores, target, h, h === H ? CAN_SIMS : CAN_SIMS_HISTORY));
  }
  return out;
}
