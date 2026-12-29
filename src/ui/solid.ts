/**
 * Kleiner 3D-Zeichner für Pokal, Krone, Medaillen und Liga-Wappen: Drehkörper, Rohre und geschliffene Steine, beleuchtet von einem
 * gerechneten Fotostudio (Lichtwannen, Boden, zwei farbige Seitenlichter). Metall spiegelt das Studio, Kristall bricht es wirklich:
 * Jeder Lichtstrahl läuft bis zu viermal durch den Stein. Gravuren kommen als Höhenbild von einer Leinwand.
 *
 * Ein unsichtbares Studio für alles: Es zeichnet einen Körper und kopiert ihn sofort in die Leinwand, die in der Seite steht. `turntable` dreht
 * ihn dort, folgt dem Finger und ruht, wenn niemand hinsieht. Kleine Krone, Medaillen und Wappen sind mit demselben Zeichner vorgerenderte
 * Bilder (`src/assets/3d`, siehe `sprites.ts`); sie stehen auch dann da, wenn es keine brauchbare Grafikkarte gibt.
 */
import type { League } from '../analytics/league';

export type Metal = 'gold' | 'silber' | 'bronze' | 'aus';
export type SolidSpec =
  | { kind: 'cup'; metal: Metal; lines?: readonly string[]; small?: string; mark?: Glyph }
  | { kind: 'medal'; metal: Metal; mark?: Glyph; back?: readonly string[] }
  | { kind: 'crown' }
  | { kind: 'crest'; league: League['id'] };

/** Zeichen als Formen (aus einem Icon gelesen), gezeichnet auf 24 × 24 */
export interface Glyph {
  key: string;
  shapes: readonly { type: string; props: Record<string, unknown> }[];
}

type V3 = [number, number, number];

/* ------------------------------------------------------------- Körper */

/** Werkstoffe im Schattierer */
const METAL = 0;
const STONE = 1;
const RUBY = 2;
const AQUA = 3;
const TRIM = 4;
const CRYSTAL = 5;
const VELVET = 6;

const STRIDE = 10; // Ort 3, Normale 3, Bildlage 2, Werkstoff 1, Tiefe 1
class Mesh {
  v: number[] = [];
  i: number[] = [];
  get n() {
    return this.v.length / STRIDE;
  }
  put(p: V3, n: V3, uv: [number, number] = [-1, -1], mat = METAL, ao = 1): number {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], mat, ao);
    return this.n - 1;
  }
  quad(a: number, b: number, c: number, d: number) {
    this.i.push(a, b, c, a, c, d);
  }
  /** anderen Körper verkleinert, gedreht (um z) und verschoben anfügen */
  add(o: Mesh, at: V3 = [0, 0, 0], k = 1, turn = 0, squash = 1) {
    const base = this.n;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    for (let j = 0; j < o.v.length; j += STRIDE) {
      const [x, y, z, nx, ny, nz, u, v, m, ao] = o.v.slice(j, j + STRIDE) as [number, number, number, number, number, number, number, number, number, number];
      const l = Math.hypot(nx, ny, nz / squash) || 1;
      this.v.push(at[0] + (x * c - y * s) * k, at[1] + (x * s + y * c) * k, at[2] + z * k * squash, (nx * c - ny * s) / l, (nx * s + ny * c) / l, nz / squash / l, u, v, m, ao);
    }
    for (const x of o.i) this.i.push(base + x);
    return this;
  }
}

/** Punkt eines Profils: Abstand zur Achse, Höhe, Tiefe (1 = frei, kleiner = in einer Kehle) */
type Prof = [number, number, number?];

/** Bogen zwischen zwei Profilpunkten, `b` = Bauch nach außen */
const arc = (a: Prof, m: Prof, b: Prof, n = 10): Prof[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const q = (k: 0 | 1) => (1 - t) * (1 - t) * a[k] + 2 * (1 - t) * t * m[k] + t * t * b[k];
    return [q(0), q(1), (a[2] ?? 1) * (1 - t) + (b[2] ?? 1) * t];
  });

/**
 * Drehkörper aus Profilstücken; innerhalb eines Stücks glatt, dazwischen eine Kante. Achse y (stehend) oder z (Münze, Vorderseite +z).
 * `wrap`: Bildhöhe läuft zwischen diesen beiden Höhen; `face`: Radius, bis zu dem das Bild flach auf Vorder- und Rückseite liegt; `edge`: Rand je Winkel.
 */
function lathe(m: Mesh, parts: Prof[][], o: { seg?: number; mat?: number; axis?: 'y' | 'z'; wrap?: [number, number]; face?: number; edge?: (a: number) => number }) {
  const seg = o.seg ?? 96;
  for (const p of parts) {
    const R = o.face ?? 0;
    const flat = R > 0 && p.every(([r]) => r <= R);
    let prev: number[] = [];
    p.forEach(([r, y, ao = 1], k) => {
      const a = p[Math.max(0, k - 1)]!;
      const b = p[Math.min(p.length - 1, k + 1)]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nr = (b[1] - a[1]) / l;
      const ny = -(b[0] - a[0]) / l;
      const row: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2 - Math.PI;
        const e = o.edge ? 1 + (o.edge(t) - 1) * Math.min(1, Math.max(0, (r - 0.72) / 0.2)) : 1;
        const s = Math.sin(t);
        const c = Math.cos(t);
        if (o.axis === 'z') {
          const x = r * e * s;
          const q = r * e * c;
          const uv: [number, number] = !flat ? [-1, -1] : ny > 0 ? [(x / R) * 0.25 + 0.25, (q / R) * 0.5 + 0.5] : [0.75 - (x / R) * 0.25, (q / R) * 0.5 + 0.5];
          row.push(m.put([x, q, y], [nr * s, nr * c, ny], uv, o.mat, ao));
        } else row.push(m.put([r * s, y, r * c], [nr * s, ny, nr * c], o.wrap ? [i / seg, (y - o.wrap[0]) / (o.wrap[1] - o.wrap[0])] : [-1, -1], o.mat, ao));
      }
      if (prev.length) for (let i = 0; i < seg; i++) m.quad(prev[i]!, prev[i + 1]!, row[i + 1]!, row[i]!);
      prev = row;
    });
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Rohr entlang einer Kurve in der Ebene z = 0. `sides` ≤ 6 gibt scharfe Kanten (geschliffener Stab). */
function tube(m: Mesh, at: (t: number) => V3, r: (t: number) => number, o: { k?: number; sides?: number; mat?: number; flat?: number } = {}) {
  const K = o.k ?? 40;
  const S = o.sides ?? 14;
  const sharp = S <= 6;
  const depth = o.flat ?? 1;
  const ring = (t: number, i: number): { p: V3; n: V3 } => {
    const e = 1e-3;
    const d = unit(sub(at(Math.min(1, t + e)), at(Math.max(0, t - e))));
    const side: V3 = [d[1], -d[0], 0];
    const a = (i / S) * Math.PI * 2;
    const n: V3 = [side[0] * Math.cos(a), side[1] * Math.cos(a), Math.sin(a)];
    const p = at(t);
    const q = r(t);
    return { p: [p[0] + n[0] * q, p[1] + n[1] * q, p[2] + n[2] * q * depth], n };
  };
  for (let i = 0; i < S; i++) {
    let last: [number, number] | null = null;
    for (let k = 0; k <= K; k++) {
      const a = ring(k / K, i);
      const b = ring(k / K, i + 1);
      const mid = unit([a.n[0] + b.n[0], a.n[1] + b.n[1], (a.n[2] + b.n[2]) / depth]);
      const now: [number, number] = [m.put(a.p, sharp ? mid : a.n, undefined, o.mat), m.put(b.p, sharp ? mid : b.n, undefined, o.mat)];
      if (last) m.quad(last[0], last[1], now[1], now[0]);
      last = now;
    }
  }
}

const ball = (mat: number, n = 20): Mesh => {
  const m = new Mesh();
  lathe(m, [Array.from({ length: n + 1 }, (_, i) => [Math.sin((i / n) * Math.PI), -Math.cos((i / n) * Math.PI)] as Prof)], { seg: n * 2, mat });
  return m;
};

/** Ebenen Flächen eines Vielflächners; die Reihenfolge der Ecken ist egal, gezählt wird nach außen */
function facets(m: Mesh, faces: V3[][], mat: number) {
  for (const f of faces) {
    let n = unit(cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!)));
    const mid = f.reduce<V3>((a, p) => [a[0] + p[0] / f.length, a[1] + p[1] / f.length, a[2] + p[2] / f.length], [0, 0, 0]);
    if (dot(n, mid) < 0) n = [-n[0], -n[1], -n[2]];
    const ids = f.map((p) => m.put(p, n, undefined, mat));
    for (let i = 1; i < ids.length - 1; i++) m.i.push(ids[0]!, ids[i]!, ids[i + 1]!);
  }
}

/** Ebenen für den Strahlengang im Stein: Normale und Abstand, ohne Doppelte */
function planesOf(faces: V3[][]): number[] {
  const out: V3[] = [];
  const d: number[] = [];
  for (const f of faces) {
    let n = unit(cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!)));
    if (dot(n, f[0]!) < 0) n = [-n[0], -n[1], -n[2]];
    if (out.some((x) => dot(x, n) > 0.9995)) continue;
    out.push(n);
    d.push(dot(n, f[0]!));
  }
  return out.flatMap((n, i) => [...n, d[i]!]);
}

/** Geschliffenes Karo: vorn Tafel mit Kranz, hinten läuft der Schliff spitz zu */
function karo(): V3[][] {
  const W = GEM_W;
  const H = 1;
  const T: V3 = [0, H, 0];
  const B: V3 = [0, -H, 0];
  const R: V3 = [W, 0, 0];
  const L: V3 = [-W, 0, 0];
  const k = 0.5;
  const z = 0.34;
  const t: V3 = [0, H * k, z];
  const b: V3 = [0, -H * k, z];
  const r: V3 = [W * k, 0, z];
  const l: V3 = [-W * k, 0, z];
  // Kante außen halbieren, der Kranz bekommt so je Seite drei Flächen
  const mid = (a: V3, c: V3, out: number, zz: number): V3 => [((a[0] + c[0]) / 2) * out, ((a[1] + c[1]) / 2) * out, zz];
  const front = ([o1, i1, o2, i2]: [V3, V3, V3, V3]): V3[][] => {
    const m = mid(o1, o2, 1.0, 0.0);
    return [
      [o1, m, i1],
      [m, i2, i1],
      [m, o2, i2],
    ];
  };
  const culet: V3 = [0, 0, -0.62];
  const back = (a: V3, c: V3): V3[][] => {
    const m = mid(a, c, 1.0, 0.0);
    const q = mid(a, c, 0.62, -0.34);
    return [
      [a, m, q],
      [m, c, q],
      [a, q, culet],
      [q, c, culet],
    ];
  };
  return [[t, r, b, l], ...front([T, t, R, r]), ...front([R, r, B, b]), ...front([B, b, L, l]), ...front([L, l, T, t]), ...back(T, R), ...back(R, B), ...back(B, L), ...back(L, T)];
}

/** Schriftband des Pokals: zwischen diesen Höhen liegt das Höhenbild einmal rundherum */
const BAND: [number, number] = [0.02, 0.8];

function cupMesh(): Mesh {
  const m = new Mesh();
  // Sockel aus poliertem Stein mit Metallfuge
  lathe(m, [[[0, -1.12], [0.52, -1.12]], [[0.52, -1.12, 0.5], [0.56, -1.09]], [[0.56, -1.09], [0.56, -0.93]], [[0.56, -0.93], [0.53, -0.9]], [[0.53, -0.9], [0.45, -0.9]], [[0.45, -0.9, 0.6], [0.45, -0.78]], [[0.45, -0.78], [0.43, -0.76]], [[0.43, -0.76], [0.36, -0.76, 0.6]]], { mat: STONE });
  lathe(m, [[[0.535, -0.905], [0.545, -0.89], [0.535, -0.875], [0.46, -0.87]], [[0.4, -0.765, 0.5], [0.42, -0.745], [0.4, -0.725]]], { mat: TRIM });
  // Fuß, Schaft mit Knauf, Kelch
  lathe(m, [
    arc([0.4, -0.73], [0.16, -0.7], [0.085, -0.5, 0.7], 16),
    [[0.085, -0.5, 0.6], [0.12, -0.49], [0.13, -0.475], [0.12, -0.46], [0.085, -0.45, 0.6]],
    Array.from({ length: 13 }, (_, i) => [0.07 + 0.09 * Math.sin((i / 12) * Math.PI), -0.45 + (i / 12) * 0.19] as Prof),
    [[0.07, -0.26, 0.6], [0.12, -0.25], [0.13, -0.235], [0.12, -0.22], [0.09, -0.21, 0.6]],
  ], {});
  const bowl: Prof[] = [...arc([0.09, -0.21, 0.7], [0.4, -0.16], [0.52, 0.12], 16), ...arc([0.52, 0.12], [0.585, 0.36], [0.6, 0.84], 18).slice(1)];
  lathe(m, [bowl], { seg: 144, wrap: BAND });
  lathe(m, [[[0.6, 0.84, 0.7], [0.635, 0.85], [0.655, 0.875], [0.65, 0.905], [0.62, 0.92], [0.58, 0.915]]], { mat: TRIM });
  lathe(m, [[...arc([0.58, 0.915], [0.55, 0.4, 0.5], [0.44, 0.1, 0.25], 14), [0.3, -0.02, 0.18], [0, -0.06, 0.15]]], {});
  // Henkel: großer Bogen, unten zur Rolle eingedreht
  const P: [number, number][] = [[0.57, 0.6], [0.665, 0.76], [0.84, 0.85], [1.0, 0.76], [1.045, 0.54], [0.955, 0.3], [0.79, 0.14], [0.625, 0.065], [0.562, 0.135], [0.62, 0.195]];
  const cr = (t: number, k: 0 | 1) => {
    const x = Math.min(P.length - 1.0001, t * (P.length - 1));
    const i = Math.floor(x);
    const f = x - i;
    const g = (j: number) => P[Math.max(0, Math.min(P.length - 1, j))]![k];
    return 0.5 * (2 * g(i) + (g(i + 1) - g(i - 1)) * f + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * f * f + (3 * g(i) - 3 * g(i + 1) + g(i + 2) - g(i - 1)) * f * f * f);
  };
  for (const s of [1, -1]) {
    tube(m, (t) => [s * cr(t, 0), cr(t, 1), 0], (t) => 0.03 + 0.034 * Math.sin(Math.min(1, t * 1.12) * Math.PI) ** 0.8, { k: 72, sides: 18, flat: 1.15 });
    // Abschluss der Rolle und Knopf am Ansatz
    m.add(ball(TRIM, 12), [s * 0.617, 0.192, 0], 0.05);
    m.add(ball(TRIM, 12), [s * 0.585, 0.6, 0], 0.058);
  }
  return m;
}

const SCALLOPS = 16;
function medalMesh(): Mesh {
  const m = new Mesh();
  const edge = (a: number) => 1 + 0.026 * Math.cos(SCALLOPS * a);
  const face = (s: 1 | -1): Prof[][] => {
    const parts: Prof[][] = [
      [[0, 0.075], [0.4, 0.078], [0.7, 0.088, 0.9]],
      [[0.7, 0.088, 0.6], [0.725, 0.125], [0.76, 0.138], [0.795, 0.125], [0.815, 0.092, 0.6]],
      [[0.815, 0.092, 0.6], [0.9, 0.1], [0.955, 0.085], [0.985, 0.045], [1, 0]],
    ];
    return s > 0 ? parts.map((p) => [...p].reverse()) : parts.map((p) => p.map(([r, z, ao]) => [r, -z, ao] as Prof));
  };
  lathe(m, face(1), { axis: 'z', seg: 168, face: 0.72, edge });
  lathe(m, face(-1), { axis: 'z', seg: 168, face: 0.72, edge });
  return m;
}

function crownMesh(): Mesh {
  const m = new Mesh();
  const PEAKS = 5;
  const R = 0.66;
  const top = (a: number) => 0.24 + 0.5 * Math.pow(Math.abs(Math.cos((PEAKS * a) / 2)), 2.1);
  const at = (a: number, v: number, off: number): V3 => {
    const y = 0.02 + v * top(a);
    const r = R + 0.16 * Math.pow(Math.max(0, y), 1.25) + off;
    return [r * Math.sin(a), y, r * Math.cos(a)];
  };
  const A = 200;
  const V = 10;
  for (const s of [1, -1] as const) {
    let prev: number[] = [];
    for (let k = 0; k <= V; k++) {
      const row: number[] = [];
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2 - Math.PI;
        const off = s > 0 ? 0.018 : -0.018;
        const e = 0.004;
        const v = k / V;
        const da = sub(at(a + e, v, off), at(a - e, v, off));
        const dv = sub(at(a, v + e, off), at(a, v - e, off));
        const n = unit(cross(da, dv));
        // Ränder leicht runden: Oben kippt die Normale nach oben
        const lip = v > 0.86 ? (v - 0.86) / 0.14 : 0;
        const q = unit([n[0] * s, n[1] * s + lip * 0.8, n[2] * s]);
        row.push(m.put(at(a, v, off), q, undefined, METAL, s < 0 ? 0.42 + 0.4 * v : 1));
      }
      if (prev.length) for (let i = 0; i < A; i++) m.quad(prev[i]!, prev[i + 1]!, row[i + 1]!, row[i]!);
      prev = row;
    }
  }
  // Reif mit Steinen
  lathe(m, [[[R - 0.03, -0.14, 0.5], [R + 0.03, -0.145], [R + 0.055, -0.12], [R + 0.03, -0.095, 0.7]], [[R + 0.03, -0.095, 0.7], [R + 0.026, 0.06, 0.8]], [[R + 0.026, 0.06, 0.7], [R + 0.06, 0.08], [R + 0.04, 0.11], [R + 0.01, 0.112, 0.6]]], { mat: TRIM, seg: 120 });
  lathe(m, [[[R - 0.035, 0.1, 0.4], [R - 0.035, -0.14, 0.4]]], { mat: METAL, seg: 80 });
  // Samt im Inneren
  lathe(m, [Array.from({ length: 12 }, (_, i) => [(R - 0.04) * Math.cos((i / 11) * (Math.PI / 2)), 0.02 + 0.3 * Math.sin((i / 11) * (Math.PI / 2)), 0.5 + 0.5 * (i / 11)] as Prof)], { mat: VELVET, seg: 60 });
  const pearl = ball(TRIM, 14);
  for (let i = 0; i < PEAKS; i++) {
    const a = (i / PEAKS) * Math.PI * 2;
    const p = at(a, 1, 0);
    m.add(pearl, [p[0], p[1] + 0.05, p[2]], 0.068);
  }
  for (let i = 0; i < PEAKS * 2; i++) {
    const a = (i / (PEAKS * 2)) * Math.PI * 2;
    const big = i % 2 === 0;
    const r = R + 0.03;
    m.add(ball(big ? RUBY : AQUA, 12), [r * Math.sin(a), -0.018, r * Math.cos(a)], big ? 0.072 : 0.05);
  }
  // Steine in den Zacken
  for (let i = 0; i < PEAKS; i++) {
    const a = (i / PEAKS) * Math.PI * 2;
    const p = at(a, 0.6, 0.02);
    m.add(ball(i % 2 ? AQUA : RUBY, 10), p, 0.045);
  }
  return m;
}

const GEM_W = 0.66;
const GEM = karo();
const TIER: Record<League['id'], number> = { bronze: 0, silber: 1, gold: 2, platin: 3, diamant: 4, legende: 5 };

/** Fassung um das Karo: vier Leisten mit Grat, innen und außen abgeschrägt. Profil = Abstand zur Mitte und Tiefe. */
function bezel(m: Mesh, prof: readonly [number, number][], mat: number) {
  const at = (k: number, z: number): V3[] => [[0, k, z], [GEM_W * k, 0, z], [0, -k, z], [-GEM_W * k, 0, z]];
  for (const side of [1, -1])
    for (let i = 0; i < prof.length - 1; i++) {
      const a = at(prof[i]![0], prof[i]![1] * side);
      const b = at(prof[i + 1]![0], prof[i + 1]![1] * side);
      for (let q = 0; q < 4; q++) {
        const f = [a[q]!, a[(q + 1) % 4]!, b[(q + 1) % 4]!, b[q]!];
        let n = unit(cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!)));
        if (n[2] * side < 0) n = [-n[0], -n[1], -n[2]];
        const [w, x, y, z] = f.map((p) => m.put(p, n, undefined, mat));
        m.quad(w!, x!, y!, z!);
      }
    }
}

/** Schwinge: Klinge mit Grat, unten am Stein beginnend, nach außen geschwungen, läuft oben spitz aus */
const WINGS: readonly [V3, V3, V3][] = [
  [[0.2, -1.03, 0], [0.98, -0.42, 0.06], [0.82, 0.66, 0]],
  [[0.24, -1.1, -0.05], [1.2, -0.62, 0], [1.13, 0.36, -0.05]],
  [[0.26, -1.16, -0.1], [1.32, -0.9, -0.05], [1.4, 0.0, -0.1]],
];
function crestMesh(league: League['id']): Mesh {
  const tier = TIER[league];
  const m = new Mesh();
  facets(m, GEM, CRYSTAL);
  bezel(m, [[1.15, 0], [1.13, 0.075], [1.055, 0.115], [0.985, 0.05], [0.985, 0.0]], TRIM);
  WINGS.slice(0, tier).forEach(([a, b, c], i) => {
    for (const s of [1, -1])
      tube(
        m,
        (t) => [0, 1, 2].map((k) => ((1 - t) * (1 - t) * a[k]! + 2 * (1 - t) * t * b[k]! + t * t * c[k]!) * (k ? 1 : s)) as V3,
        (t) => 0.098 * Math.sin(Math.pow(t, 0.85) * Math.PI) ** 0.75 * (1 - 0.35 * t),
        { k: 40, sides: 4, mat: i % 2 ? TRIM : METAL, flat: 0.9 },
      );
  });
  // Krone der beiden höchsten Ligen
  if (tier >= 4) m.add(crownMesh(), [0, 1.13, 0], 0.4);
  if (tier === 5) {
    const shard = new Mesh();
    facets(shard, GEM, TRIM);
    for (const [a, r, k] of [[-40, 1.34, 0.17], [-21, 1.72, 0.12], [21, 1.72, 0.12], [40, 1.34, 0.17]] as const) {
      const t = (a * Math.PI) / 180;
      m.add(shard, [r * Math.sin(t), r * Math.cos(t), 0], k, -t);
    }
  }
  return m;
}

/* -------------------------------------------------------- Höhenbilder */

const FONT = '"Stichwerk Sans", system-ui, sans-serif';

/**
 * Leinwand als Höhenbild: Rot = Höhe (Mitte = Fläche), Grün = wie dunkel die Vertiefung ist, Blau = blank poliert.
 * `ink` zeichnet eine Form mit wachsender Kante: Erst breit und flach, dann schmal und tief. So bricht sich das Licht an jeder Kante.
 */
function relief(c: CanvasRenderingContext2D, ink: (lw: number) => void, o: { bevel: number; up?: boolean; dark?: number; gloss?: number; /** Striche oben rund statt flach */ dome?: number }) {
  const N = o.dome ? 12 : 7;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const e = o.dome ? Math.sin((t * Math.PI) / 2) : t * t * (3 - 2 * t);
    const v = Math.round(128 + (o.up ? 1 : -1) * 118 * e);
    c.strokeStyle = c.fillStyle = `rgb(${v},${Math.round((o.dark ?? 0) * 255 * e)},${Math.round((o.gloss ?? 0) * 255 * e)})`;
    ink(o.bevel * (1 - t) - (o.dome ?? 0) * t);
  }
}

const num = (x: unknown) => Number(x) || 0;
/** Zeichen in Metall treiben, Mitte (x, y), Größe s */
function strike(c: CanvasRenderingContext2D, g: Glyph, x: number, y: number, s: number, o: { up?: boolean; dark?: number; gloss?: number; dome?: number } = {}) {
  const k = s / 24;
  relief(
    c,
    (lw) => {
      c.save();
      c.translate(x - s / 2, y - s / 2);
      c.scale(k, k);
      for (const { type, props: p } of g.shapes) {
        c.save();
        const path = new Path2D(type === 'path' ? String(p.d) : undefined);
        if (type === 'circle') path.arc(num(p.cx), num(p.cy), num(p.r), 0, 7);
        if (type === 'ellipse') path.ellipse(num(p.cx), num(p.cy), num(p.rx), num(p.ry), 0, 0, 7);
        if (type === 'rect') {
          const r = num(p.rx);
          const [a, b, w, h] = [num(p.x), num(p.y), num(p.width), num(p.height)];
          path.moveTo(a + r, b);
          path.arcTo(a + w, b, a + w, b + h, r);
          path.arcTo(a + w, b + h, a, b + h, r);
          path.arcTo(a, b + h, a, b, r);
          path.arcTo(a, b, a + w, b, r);
          path.closePath();
        }
        const turn = /rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)/.exec(String(p.transform ?? ''));
        if (turn) {
          c.translate(num(turn[2]), num(turn[3]));
          c.rotate((num(turn[1]) * Math.PI) / 180);
          c.translate(-num(turn[2]), -num(turn[3]));
        }
        if (p.fill && p.fill !== 'none') c.fill(path);
        c.lineWidth = Math.max(0.2, (p.stroke === 'none' ? 0.2 : num(p.strokeWidth) || 2) + lw / k);
        c.stroke(path);
        c.restore();
      }
      c.restore();
    },
    { bevel: s * 0.05, ...o },
  );
}

function canvas(w: number, h: number): CanvasRenderingContext2D | null {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const c = el.getContext('2d');
  if (!c) return null;
  c.fillStyle = 'rgb(128,0,0)';
  c.fillRect(0, 0, w, h);
  return c;
}

/** Lorbeerzweige links und rechts um einen Mittelpunkt */
function laurel(c: CanvasRenderingContext2D, x: number, y: number, r: number, from: number, to: number, leaf: number) {
  for (const s of [1, -1])
    for (let i = 0; i < 9; i++) {
      const a = from + ((to - from) * i) / 8;
      for (const k of [0, 1])
        relief(
          c,
          (lw) => {
            c.save();
            c.translate(x + s * Math.sin(a) * r, y - Math.cos(a) * r);
            c.rotate(s * (a + (k ? 0.95 : -0.35)));
            c.beginPath();
            c.ellipse(0, -leaf * 0.55, leaf * 0.2, leaf * 0.55, 0, 0, 7);
            c.fill();
            c.lineWidth = lw + 0.1;
            c.stroke();
            c.restore();
          },
          { bevel: leaf * 0.12, up: true },
        );
    }
}

function fit(c: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 850): number {
  c.font = `${weight} ${size}px ${FONT}`;
  const w = c.measureText(text).width;
  return w > max ? (size * max) / w : size;
}

/** Name auf dem Kelch: Die Bildmitte liegt vorn */
function cupMap(s: Extract<SolidSpec, { kind: 'cup' }>): HTMLCanvasElement | null {
  const W = 2048;
  const H = 512;
  const c = canvas(W, H);
  if (!c) return null;
  const x = W / 2;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  // Zierstreifen um den Kelch
  for (const y of [56, H - 60]) relief(c, (lw) => ((c.lineWidth = 7 + lw), c.beginPath(), c.moveTo(0, y), c.lineTo(W, y), c.stroke()), { bevel: 7, up: true });
  for (let i = 0; i < 64; i++) {
    const a = (i + 0.5) * (W / 64);
    relief(c, (lw) => (c.beginPath(), c.arc(a, H - 34, 1.5 + lw, 0, 7), c.fill()), { bevel: 10, up: true });
  }
  const lines = s.lines ?? [];
  const n = lines.length;
  if (n) {
    // Sichtbar sind etwa 120 Grad der Rundung
    const base = Math.min(...lines.map((l) => fit(c, l, 560, n > 1 ? 104 : 172)));
    lines.forEach((l, i) => {
      c.font = `850 ${base}px ${FONT}`;
      const y = (n > 1 ? 238 : 250) + base * 0.36 + (i - (n - 1) / 2) * base;
      relief(c, (lw) => ((c.lineWidth = lw + 0.1), c.strokeText(l, x, y), c.fillText(l, x, y)), { bevel: 9, dark: 1 });
    });
  }
  if (s.small) {
    c.font = `700 40px ${FONT}`;
    relief(c, (lw) => ((c.lineWidth = lw + 0.1), c.strokeText(s.small!, x, 414), c.fillText(s.small!, x, 414)), { bevel: 4, dark: 0.9 });
  }
  if (s.mark) strike(c, s.mark, x, n > 1 ? 102 : n ? 110 : 256, n > 1 ? 66 : n ? 78 : 210, { dark: 0.8 });
  // Hinten ein Stern im Lorbeer, damit das Drehen sich lohnt
  for (const q of [0, W]) laurel(c, q, 250, 128, 2.7, 0.5, 46);
  const star = (q: number, lw: number) => {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 34 : 82;
      const a = (i / 10) * Math.PI * 2;
      c.lineTo(q + Math.sin(a) * r, 256 - Math.cos(a) * r);
    }
    c.closePath();
    c.fill();
    c.lineWidth = lw + 0.1;
    c.stroke();
  };
  for (const q of [0, W]) relief(c, (lw) => star(q, lw), { bevel: 14, up: true });
  return c.canvas;
}

function medalMap(s: Extract<SolidSpec, { kind: 'medal' }>): HTMLCanvasElement | null {
  const c = canvas(1024, 512);
  if (!c) return null;
  // Mattes Feld mit feinen Strahlen und Perlrand; davor steht das Zeichen blank poliert
  c.fillStyle = 'rgb(128,150,0)';
  c.fillRect(0, 0, 1024, 512);
  for (const q of [256, 768]) {
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      c.strokeStyle = i % 2 ? 'rgb(124,160,0)' : 'rgb(132,128,0)';
      c.lineWidth = 11;
      c.beginPath();
      c.moveTo(q + Math.cos(a) * 60, 256 + Math.sin(a) * 60);
      c.lineTo(q + Math.cos(a) * 214, 256 + Math.sin(a) * 214);
      c.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      relief(c, (lw) => (c.beginPath(), c.arc(q + Math.cos(a) * 230, 256 + Math.sin(a) * 230, 1.5 + lw, 0, 7), c.fill()), { bevel: 11, up: true });
    }
  }
  if (s.mark) strike(c, s.mark, 256, 256, 306, { up: true, gloss: 1, dome: 17 });
  const lines = s.back ?? [];
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  laurel(c, 768, 262, 186, 2.75, 0.55, 58);
  const h = 62;
  lines.forEach((l, i) => {
    const size = fit(c, l, 268, i ? 44 : 58, 800);
    c.font = `800 ${size}px ${FONT}`;
    const y = 256 + (i - (lines.length - 1) / 2) * h;
    relief(c, (lw) => ((c.lineWidth = lw + 0.1), c.strokeText(l, 768, y), c.fillText(l, 768, y)), { bevel: 5, dark: 0.9 });
  });
  return c.canvas;
}

/* -------------------------------------------------------- Schattierer */

const VS = `#version 300 es
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec2 aU;layout(location=3) in vec2 aM;
uniform mat4 uVP;uniform mat3 uR;uniform vec3 uO;uniform float uS;
out vec3 vP;out vec3 vL;out vec3 vN;out vec3 vK;out vec2 vU;out vec2 vM;
void main(){vL=aP;vK=aN;vP=uR*(aP*uS)+uO;vN=uR*aN;vU=aU;vM=aM;gl_Position=uVP*vec4(vP,1.);}`;

const FS = `#version 300 es
precision highp float;
in vec3 vP;in vec3 vL;in vec3 vN;in vec3 vK;in vec2 vU;in vec2 vM;
uniform vec3 uE,uTint,uTrim,uGem,uA,uB;uniform mat3 uR;uniform sampler2D uT;uniform float uBump,uRough,uS;uniform vec3 uO;
uniform vec4 uPl[32];uniform int uN;
out vec4 o;
float bx(float x,float h,float e){return smoothstep(-h-e,-h+e,x)*(1.-smoothstep(h-e,h+e,x));}
// Lichtwanne: Richtung, Seitenachse, halbe Größe, Weichheit
float lamp(vec3 d,vec3 n,vec3 u,vec2 h,float e){float t=dot(d,n);if(t<.02)return 0.;vec3 v=cross(n,u);vec2 p=vec2(dot(d,u),dot(d,v))/t;return bx(p.x,h.x,e)*bx(p.y,h.y,e);}
vec3 room(vec3 d,float r){
  float e=.035+r*.9;
  vec3 c=mix(vec3(.035,.032,.05),vec3(.20,.21,.27),smoothstep(-.15-r,.95,d.y));
  c+=vec3(.34,.27,.21)*smoothstep(.25+r,-.75,d.y)*(.4+.6*smoothstep(-.2,.9,d.z));
  // dunkler Horizont, darüber heller Schimmer von vorn
  float f=smoothstep(-.35,1.,d.z);
  c+=vec3(.50,.51,.56)*f*smoothstep(-.12-r*.4,.62,d.y+.22*d.x);
  c*=1.-.62*exp(-pow((d.y+.04)/(.10+r*.5),2.))*(1.-.4*f);
  float k=1./(1.+r*1.6);
  c+=vec3(3.5,3.35,3.1)*k*lamp(d,normalize(vec3(-.50,.80,.62)),normalize(vec3(.82,.2,.40)),vec2(.50,.30),e);
  c+=vec3(1.5,1.5,1.55)*k*lamp(d,normalize(vec3(.42,.94,.10)),vec3(1.,0.,0.),vec2(.55,.12),e);
  c+=(uA*2.6+.35)*k*lamp(d,normalize(vec3(1.,.22,.42)),vec3(0.,1.,0.),vec2(1.05,.13),e);
  c+=(uB*2.2+.2)*k*lamp(d,normalize(vec3(-1.,.05,-.05)),vec3(0.,1.,0.),vec2(1.1,.12),e);
  c+=uA*.30*smoothstep(.1,1.,-d.z)+uB*.16*smoothstep(-.1,-1.,d.y);
  return c;
}
vec3 bump(vec3 P,vec3 N,float k){
  vec2 a=dFdx(vU),b=dFdy(vU);
  float h=texture(uT,vU).r,hx=texture(uT,vU+a).r-h,hy=texture(uT,vU+b).r-h;
  vec3 sx=dFdx(P),sy=dFdy(P),r1=cross(sy,N),r2=cross(N,sx);float d=dot(sx,r1);
  return normalize(abs(d)*N-k*sign(d)*(hx*r1+hy*r2));
}
vec3 gem(vec3 V,vec3 N,float I){
  float q=1.-max(dot(N,V),0.);float F=.08+.92*q*q*q*q*q;
  vec3 top=room(uR*reflect(-V,N),.02);
  vec3 d=refract(-V,N,1./I),p=vL-N*.0015;float w=1.,way=0.;vec3 c=vec3(0.);
  for(int b=0;b<5;b++){
    float t=9.;vec3 n=N;
    for(int i=0;i<32;i++){if(i>=uN)break;float s=dot(uPl[i].xyz,d);if(s>1e-4){float x=(uPl[i].w-dot(uPl[i].xyz,p))/s;if(x<t){t=x;n=uPl[i].xyz;}}}
    t=max(t,0.);p+=d*t;way+=t;
    vec3 g=refract(d,-n,I);
    if(dot(g,g)>.001){
      float s=1.-max(dot(g,n),0.);float f=.08+.92*s*s*s*s*s;
      vec3 e=uR*g;vec3 tw=uR*n*.05;
      c+=w*(1.-f)*vec3(room(e-tw,.03).r,room(e,.03).g,room(e+tw,.03).b)*exp(-way*(1.-uGem)*.95);
      w*=f;
    }
    d=reflect(d,n);p-=n*.0008;
    if(w<.03)break;
  }
  c+=w*uGem*uGem*.35;
  c=c*1.35+uGem*.07;
  return mix(c,top,F)+top*.10;
}
vec3 tone(vec3 c){c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
void main(){
  vec3 V=normalize(uE-vP),N=normalize(vN);
  if(dot(N,V)<0.&&vM.x<4.5)N=-N;
  float m=vM.x,ao=vM.y,r=uRough,dark=0.,shine=0.;vec3 t=uTint,c;
  if(m>4.5&&m<5.5){
    vec3 v=normalize(V*uR);
    c=gem(v,normalize(vK),1.85);
  }else{
    if(vU.x>-.5&&uBump>0.){vec3 g=texture(uT,vU).rgb;if(vU.y>.0&&vU.y<1.){N=bump(vP,N,uBump);dark=g.g;shine=g.b;}}
    if(m>3.5&&m<4.5)t=uTrim;
    vec3 R=reflect(-V,N);float q=1.-max(dot(N,V),0.);float F=q*q*q*q*q;
    if(m>.5&&m<1.5){c=vec3(.010,.010,.016)+room(R,.06)*(.055+.8*F);}
    else if(m>1.5&&m<3.5){vec3 k=m<2.5?vec3(1.,.05,.16):vec3(.05,.72,1.);c=k*(.10+.55*room(refract(-V,N,.62),.35))+room(R,.03)*(.07+.9*F);c*=1.3;}
    else if(m>5.5){float l=max(dot(N,normalize(vec3(-.4,.8,.5))),0.);c=vec3(.34,.012,.05)*(.18+.9*l)+vec3(.8,.12,.2)*pow(q,2.2)*.35;}
    else{
      vec3 f=t+(1.-t)*F;
      c=room(R,r)*f;
      // Zweiter, weicher Blick gibt dem Metall Körper
      c=c*.82+room(normalize(mix(R,N,.35)),.55)*t*.42;
      c=mix(c,c*vec3(.10,.09,.12)+uTint*.012,dark*.92)*(1.+.9*shine)+t*.10*shine;
    }
  }
  o=vec4(tone(c*ao),1.);
}`;

interface Body {
  vao: WebGLVertexArrayObject;
  count: number;
}

const hex = (s: string): V3 => {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return [1, 1, 1];
  c.fillStyle = '#888';
  c.fillStyle = s;
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  const f = (v: number) => Math.pow(v / 255, 2.2);
  return [f(d[0]!), f(d[1]!), f(d[2]!)];
};

/** Spiegelfarbe der Metalle: Fläche und Zierrand (linear), dazu die Seitenlichter, wenn niemand andere vorgibt */
const TINT: Record<Metal, { tint: V3; trim: V3; rough: number; a: string; b: string }> = {
  gold: { tint: [1.0, 0.63, 0.17], trim: [1.0, 0.72, 0.28], rough: 0.07, a: '#ffb04a', b: '#ff9a3c' },
  silber: { tint: [0.8, 0.84, 0.92], trim: [0.94, 0.95, 0.98], rough: 0.06, a: '#b9a8ff', b: '#6fc3ff' },
  bronze: { tint: [0.84, 0.38, 0.17], trim: [0.92, 0.48, 0.24], rough: 0.09, a: '#ff9a6a', b: '#ff7a4a' },
  aus: { tint: [0.1, 0.11, 0.15], trim: [0.14, 0.15, 0.2], rough: 0.4, a: '#5a5f80', b: '#4a5578' },
};
const STONE_OF: Record<League['id'], V3> = { bronze: [0.95, 0.36, 0.13], silber: [0.86, 0.9, 1], gold: [1, 0.66, 0.1], platin: [0.24, 0.95, 0.8], diamant: [0.34, 0.6, 1], legende: [1, 0.36, 0.86] };
const CREST: Record<League['id'], Metal> = { bronze: 'bronze', silber: 'silber', gold: 'gold', platin: 'silber', diamant: 'silber', legende: 'gold' };

export interface View {
  /** Drehung um die Hochachse und Neigung, im Bogenmaß */
  yaw: number;
  pitch: number;
  roll?: number;
  /** Lichter links und rechts als CSS-Farbe */
  a?: string;
  b?: string;
}

const SHOT: Record<SolidSpec['kind'], { y: number; scale: number; pitch: number }> = {
  cup: { y: 0.09, scale: 0.84, pitch: 0.17 },
  medal: { y: 0, scale: 0.98, pitch: 0 },
  crown: { y: -0.29, scale: 1.12, pitch: 0.2 },
  crest: { y: 0, scale: 0.94, pitch: 0 },
};

const keyOf = (s: SolidSpec): string => JSON.stringify(s, (k, v: unknown) => (k === 'shapes' ? undefined : v));

/* ------------------------------------------------------------ Studio */

class Studio {
  private at = new Map<string, WebGLUniformLocation | null>();
  private bodies = new Map<string, Body>();
  private maps = new Map<string, WebGLTexture | null>();
  private colors = new Map<string, V3>();
  private blank: WebGLTexture;
  private planes = new Float32Array(planesOf(GEM));
  dead = false;

  private constructor(
    private readonly el: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly p: WebGLProgram,
  ) {
    el.addEventListener('webglcontextlost', () => (this.dead = true));
    this.blank = this.texture(null)!;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
  }

  static async open(): Promise<Studio | null> {
    if (typeof WebGL2RenderingContext === 'undefined') return null;
    const el = document.createElement('canvas');
    // Rechnet nur der Hauptprozessor, lohnt es sich nicht (Prüfungen dürfen es erzwingen)
    const force = !!(globalThis as { __stichwerkGl?: boolean }).__stichwerkGl;
    const gl = el.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !force });
    const p = gl && !gl.isContextLost() ? gl.createProgram() : null;
    if (!gl || !p) return null;
    const side = gl.getExtension('KHR_parallel_shader_compile');
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    // Übersetzt wird nebenher; erst fragen, wenn es fertig ist, sonst stockt die Seite
    while (side && !gl.isContextLost() && !gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 24));
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (force) for (const s of gl.getAttachedShaders(p) ?? []) console.error(gl.getShaderInfoLog(s));
      return null;
    }
    return new Studio(el, gl, p);
  }

  private body(s: SolidSpec): Body {
    const key = s.kind === 'crest' ? `crest-${s.league}` : s.kind;
    let b = this.bodies.get(key);
    if (b) return b;
    const m = s.kind === 'cup' ? cupMesh() : s.kind === 'medal' ? medalMesh() : s.kind === 'crown' ? crownMesh() : crestMesh(s.league);
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    let off = 0;
    [3, 3, 2, 2].forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4);
      off += n;
    });
    gl.bindVertexArray(null);
    b = { vao, count: m.i.length };
    this.bodies.set(key, b);
    return b;
  }

  private texture(src: HTMLCanvasElement | null): WebGLTexture | null {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 0, 0, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private map(s: SolidSpec): WebGLTexture | null {
    if (s.kind !== 'cup' && s.kind !== 'medal') return null;
    const key = keyOf(s);
    if (!this.maps.has(key)) {
      // Nur wenige Gravuren zugleich im Speicher der Grafikkarte
      if (this.maps.size > 10) {
        const [old, t] = this.maps.entries().next().value!;
        this.gl.deleteTexture(t);
        this.maps.delete(old);
      }
      const c = s.kind === 'cup' ? cupMap(s) : medalMap(s);
      this.maps.set(key, c && this.texture(c));
    }
    return this.maps.get(key) ?? null;
  }

  private u(n: string): WebGLUniformLocation | null {
    let l = this.at.get(n);
    if (l === undefined) this.at.set(n, (l = this.gl.getUniformLocation(this.p, n)));
    return l;
  }

  private color(c: string): V3 {
    let v = this.colors.get(c);
    if (!v) this.colors.set(c, (v = hex(c)));
    return v;
  }

  private paint(s: SolidSpec, w: number, h: number, v: View) {
    const { gl } = this;
    const u = (n: string) => this.u(n);
    gl.useProgram(this.p);
    gl.viewport(0, 0, w, h);
    gl.scissor(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const shot = s.kind === 'crest' ? shotOfCrest(s.league) : SHOT[s.kind];
    // Kamera vorn, leicht lang: wenig Verzerrung
    const D = 6;
    const f = D / 1.12;
    const asp = Math.min(1, w / h);
    const [near, far] = [1, 12];
    // prettier-ignore
    gl.uniformMatrix4fv(u('uVP'), false, [f * asp * (h / w), 0, 0, 0, 0, f * asp, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near) + (D * (far + near)) / (far - near), D]);
    gl.uniform3f(u('uE'), 0, 0, D);
    const [cy, sy] = [Math.cos(v.yaw), Math.sin(v.yaw)];
    const p = v.pitch + shot.pitch;
    const [cx, sx] = [Math.cos(p), Math.sin(p)];
    const [cz, sz] = [Math.cos(v.roll ?? 0), Math.sin(v.roll ?? 0)];
    // R = Rx(p) · Ry(yaw) · Rz(roll), spaltenweise
    const ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy];
    const rx = [1, 0, 0, 0, cx, sx, 0, -sx, cx];
    const rz = [cz, sz, 0, -sz, cz, 0, 0, 0, 1];
    const mul = (a: number[], b: number[]) => Array.from({ length: 9 }, (_, i) => a[i % 3]! * b[Math.floor(i / 3) * 3]! + a[(i % 3) + 3]! * b[Math.floor(i / 3) * 3 + 1]! + a[(i % 3) + 6]! * b[Math.floor(i / 3) * 3 + 2]!);
    gl.uniformMatrix3fv(u('uR'), false, mul(mul(rx, ry), rz));
    gl.uniform3f(u('uO'), 0, shot.y, 0);
    gl.uniform1f(u('uS'), shot.scale);
    const metal: Metal = s.kind === 'crown' ? 'gold' : s.kind === 'crest' ? CREST[s.league] : s.metal;
    const t = TINT[metal];
    gl.uniform3fv(u('uTint'), t.tint);
    gl.uniform3fv(u('uTrim'), t.trim);
    gl.uniform1f(u('uRough'), t.rough);
    gl.uniform3fv(u('uGem'), s.kind === 'crest' ? STONE_OF[s.league] : [1, 1, 1]);
    gl.uniform3fv(u('uA'), this.color(v.a ?? t.a));
    gl.uniform3fv(u('uB'), this.color(v.b ?? t.b));
    gl.uniform4fv(u('uPl[0]'), this.planes);
    gl.uniform1i(u('uN'), this.planes.length / 4);
    const map = this.map(s);
    gl.uniform1f(u('uBump'), map ? (s.kind === 'cup' ? 0.055 : 0.075) * shot.scale : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, map ?? this.blank);
    gl.uniform1i(u('uT'), 0);
    const b = this.body(s);
    gl.bindVertexArray(b.vao);
    gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }

  /** Zeichnet w × h Bildpunkte und kopiert sie sofort in die Zielleinwand (auch verkleinert, dann feiner geglättet) */
  into(c: CanvasRenderingContext2D, s: SolidSpec, w: number, h: number, v: View, tw = w, th = h): boolean {
    if (this.dead) return false;
    const { el } = this;
    // Die Leinwand wächst nur: So wechseln große und kleine Körper sich ab, ohne sie jedes Mal neu anzulegen
    if (el.width < w || el.height < h) {
      el.width = Math.max(el.width, w);
      el.height = Math.max(el.height, h);
    }
    this.paint(s, w, h, v);
    c.clearRect(0, 0, tw, th);
    c.imageSmoothingQuality = 'high';
    c.drawImage(el, 0, el.height - h, w, h, 0, 0, tw, th);
    return true;
  }

  still(s: SolidSpec, size: number, v: View, fine = 2): HTMLCanvasElement | null {
    const out = document.createElement('canvas');
    out.width = out.height = size;
    const c = out.getContext('2d');
    return c && this.into(c, s, size * fine, size * fine, v, size, size) ? out : null;
  }
}

/** Höhere Ligen tragen Krone und Strahlen: Das Bild rückt zurück, bis alles hineinpasst */
function shotOfCrest(id: League['id']): { y: number; scale: number; pitch: number } {
  const tier = TIER[id];
  return [
    { y: 0, scale: 0.94, pitch: 0 },
    { y: 0, scale: 0.94, pitch: 0 },
    { y: 0, scale: 0.9, pitch: 0 },
    { y: 0.01, scale: 0.8, pitch: 0 },
    { y: -0.13, scale: 0.76, pitch: 0.04 },
    { y: -0.2, scale: 0.72, pitch: 0.04 },
  ][tier]!;
}

let studio: Studio | null = null;
let opening: Promise<Studio | null> | null = null;
let tries = 0;
/** Öffnet das Studio beim ersten Bedarf. null = keine brauchbare Grafikkarte, dann bleiben die vorgerenderten Bilder. */
export function openStudio(): Promise<Studio | null> {
  if (studio && !studio.dead) return Promise.resolve(studio);
  if (!opening && tries < 3) {
    tries++;
    opening = Studio.open().then((s) => {
      if (!s) tries = 3;
      studio = s;
      opening = null;
      return s;
    });
  }
  return opening ?? Promise.resolve(null);
}
export type { Studio };

/* ---------------------------------------------------------- Drehteller */

const TAU = Math.PI * 2;
/** So lange schwingt der Körper noch, wenn ihn niemand anfasst */
const REST = 15000;

export interface Scene {
  spec: SolidSpec;
  a?: string;
  b?: string;
}
export interface Turntable {
  /** neuer Körper oder neues Licht */
  refresh: () => void;
  stop: () => void;
}

/**
 * Körper auf einer Leinwand der Seite: dreht sich herein, schwingt leicht um die Vorderseite, folgt dem Finger und läuft nach einem
 * Schwung aus. Außerhalb des Bildschirms, im Hintergrund und nach kurzer Ruhe rechnet nichts.
 */
export function turntable(canvas: HTMLCanvasElement, st: Studio, scene: () => Scene, o: { quiet: () => boolean; /** Umdrehungen beim Hereinkommen */ enter?: number; /** so stark ist die Leinwand gerade vergrößert (feineres Bild) */ zoom?: () => number; first?: () => void; lost?: () => void; fling?: () => void }): Turntable {
  const c = canvas.getContext('2d');
  if (!c) return { refresh: () => undefined, stop: () => undefined };
  const quiet = o.quiet();
  const turns = (quiet ? 0 : (o.enter ?? 0)) * TAU;
  let mode: 'enter' | 'idle' | 'drag' | 'free' = turns ? 'enter' : 'idle';
  let yaw = -turns;
  let vel = 0;
  let tilt = 0;
  let home = 0;
  let t0 = 0;
  let touched = performance.now();
  let last = 0;
  let raf = 0;
  let saved = 0;
  let seen = false;
  let shown = false;
  let dead = false;
  let fine = 1;
  let slow = 0;
  let at: { x: number; y: number; t: number } | null = null;

  /** `best`: Standbild in voller Schärfe, auch wenn die Bewegung gröber lief */
  const draw = (best = false) => {
    const k = Math.min((window.devicePixelRatio || 1) * (o.zoom?.() ?? 1), 1100 / Math.max(1, canvas.clientWidth)) * (best ? 1 : fine);
    const w = Math.max(1, Math.round(canvas.clientWidth * k));
    const h = Math.max(1, Math.round(canvas.clientHeight * k));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const s = scene();
    if (!st.into(c, s.spec, w, h, { yaw, pitch: tilt, a: s.a, b: s.b })) {
      stop();
      o.lost?.();
      return;
    }
    if (!shown) {
      shown = true;
      o.first?.();
    }
  };
  const frame = (now: number) => {
    raf = 0;
    if (dead || !seen || document.hidden) return;
    const gap = last ? now - last : 16;
    const dt = Math.min(0.05, gap / 1000);
    last = now;
    t0 ||= now;
    // Kommt das Gerät nicht hinterher, wird das Bild gröber
    slow = gap > 40 && gap < 400 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 8 && fine > 0.5) {
      fine = fine > 0.8 ? 0.7 : 0.5;
      slow = 0;
    }
    let still = false;
    if (mode === 'enter') {
      const k = Math.min(1, (now - t0) / 2100);
      yaw = -turns * Math.pow(1 - k, 3.4);
      if (k === 1) {
        mode = 'idle';
        t0 = now;
        vel = 0;
      }
    } else if (mode === 'free') {
      yaw += vel * dt;
      vel *= Math.exp(-dt * 1.15);
      if (Math.abs(vel) < 2.2) {
        home = Math.round((yaw + vel * 0.5) / TAU) * TAU;
        mode = 'idle';
        t0 = now;
      }
    } else if (mode === 'idle') {
      const tired = Math.max(0, now - touched - REST) / 1000;
      const swing = 0.42 * Math.exp(-tired * 0.8) * Math.min(1, (now - t0) / 2400);
      const goal = home + swing * Math.sin(((now - t0) / 1000) * 0.95);
      vel += ((goal - yaw) * 17 - vel * 7) * dt;
      yaw += vel * dt;
      still = swing < 0.004 && Math.abs(vel) < 0.01 && Math.abs(home - yaw) < 0.01;
    }
    if (mode !== 'drag') tilt *= Math.exp(-dt * 4.2);
    // Ruhiges Schwingen braucht nur 30 Bilder je Sekunde
    saved += gap;
    if (mode !== 'idle' || Math.abs(vel) > 0.9 || saved > 30) {
      saved = 0;
      draw();
    }
    if (still || dead) {
      last = 0;
      if (still && fine < 1) draw(true);
    } else raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (raf || dead || !seen) return;
    if (quiet && mode !== 'drag') return draw(true);
    last = 0;
    raf = requestAnimationFrame(frame);
  };
  const down = (e: PointerEvent) => {
    if (e.button) return;
    touched = performance.now();
    at = { x: e.clientX, y: e.clientY, t: touched };
    mode = 'drag';
    vel = 0;
    canvas.setPointerCapture?.(e.pointerId);
    wake();
  };
  const move = (e: PointerEvent) => {
    if (!at) return;
    const now = performance.now();
    const w = Math.max(80, canvas.clientWidth);
    const d = ((e.clientX - at.x) / w) * 4.4;
    const dt = Math.max(0.004, (now - at.t) / 1000);
    yaw += d;
    vel = vel * 0.6 + (d / dt) * 0.4;
    tilt = Math.max(-0.45, Math.min(0.55, tilt + ((e.clientY - at.y) / w) * 1.6));
    at = { x: e.clientX, y: e.clientY, t: now };
    touched = now;
    if (!raf) draw();
  };
  const up = () => {
    if (!at) return;
    if (performance.now() - at.t > 90) vel = 0;
    at = null;
    touched = performance.now();
    vel = Math.max(-26, Math.min(26, vel));
    mode = 'free';
    t0 = 0;
    if (quiet) {
      home = Math.round(yaw / TAU) * TAU;
      yaw = home;
      vel = tilt = 0;
      mode = 'idle';
      return draw();
    }
    if (Math.abs(vel) > 9) o.fling?.();
    wake();
  };
  const visible = () => {
    if (!document.hidden) wake();
  };
  const io = new IntersectionObserver((x) => {
    seen = x.some((y) => y.isIntersecting);
    if (seen) wake();
  });
  const ro = new ResizeObserver(() => seen && !raf && draw());
  function stop() {
    dead = true;
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
    document.removeEventListener('visibilitychange', visible);
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  document.addEventListener('visibilitychange', visible);
  io.observe(canvas);
  ro.observe(canvas);
  return {
    refresh: () => {
      touched = performance.now();
      if (seen && !raf) draw();
      wake();
    },
    stop,
  };
}
