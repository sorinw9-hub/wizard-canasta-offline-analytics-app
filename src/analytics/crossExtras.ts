/**
 * Zusätzliche spielübergreifende Kennzahlen:
 * Spielabende (Liga-Wertung), Rivalitäten, Elo-Prognosegüte (Brier/Kalibrierung),
 * Erwartungs-Übertreffer, Allrounder-Index, Momentum (Hot Hand) und Abend-Verlauf.
 * Alles pure functions auf dem gefilterten Bestand.
 */
import { expected, pAhead, pairResult, type EloEntry } from '../engine/elo';
import { competitionPlaces, mean, pct, safeDiv } from '../engine/stats';
import type { H2HCell, Participation } from './crossAnalytics';
import type { FilteredSet } from './filters';
import type { Prepared } from './prepare';

/* ------------------------------------------------------- Spielabende */

/** Übliche Streuung eines Platz-Scores bei 3 bis 5 Spielern: Vorwissen, solange kaum Partien da sind */
const PLACE_SD = 37;
const PRIOR_DF = 5;

/** Gemeinsame Streuung innerhalb der Spieler; bei wenigen Daten zählt das Vorwissen (wie PRIOR_DF weitere Beobachtungen). */
export function pooledSd(groups: Iterable<readonly number[]>, prior = PLACE_SD): number {
  let ss = PRIOR_DF * prior * prior;
  let df = PRIOR_DF;
  for (const g of groups) {
    if (g.length < 2) continue;
    const m = mean(g);
    for (const v of g) ss += (v - m) ** 2;
    df += g.length - 1;
  }
  return Math.sqrt(ss / df);
}

/** Spielabende enden um 6 Uhr morgens (Partien nach Mitternacht zählen zum Vorabend). */
export const NIGHT_CUTOFF_HOURS = 6;
/** Ein Abend krönt erst ab so vielen Partien einen Champion. */
export const NIGHT_MIN_GAMES = 2;

const pad = (n: number) => String(n).padStart(2, '0');
export function nightDate(t: number): string {
  const d = new Date(t - NIGHT_CUTOFF_HOURS * 3_600_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface NightStanding {
  playerId: string;
  games: number;
  wins: number;
  /** Liga-Punkte: Σ Platzierungs-Score / 100 (Sieger 1, Letzter 0) */
  points: number;
  avgPlacement: number;
  place: number;
}

export interface GameNight {
  key: string;
  label: string;
  date: string;
  sessionId: string | null;
  t0: number;
  t1: number;
  games: { gameId: string; type: 'wizard' | 'canasta'; t: number }[];
  wizard: number;
  canasta: number;
  standings: NightStanding[];
  /** Platz 1 der Liga-Wertung (bei Gleichstand mehrere); leer, wenn < NIGHT_MIN_GAMES Partien */
  champions: string[];
}

export function nightKeyOf(prep: Prepared, sessionId: string | null, t: number): string {
  if (sessionId && prep.sessions.has(sessionId)) return `s:${sessionId}`;
  return `d:${nightDate(t)}`;
}

export function gameNights(prep: Prepared, parts: readonly Participation[], sessionOf: Map<string, string | null>): GameNight[] {
  const by = new Map<string, Participation[]>();
  for (const p of parts) {
    const key = nightKeyOf(prep, sessionOf.get(p.gameId) ?? null, p.t);
    const arr = by.get(key) ?? [];
    arr.push(p);
    by.set(key, arr);
  }
  const nights: GameNight[] = [];
  for (const [key, ps] of by) {
    const games = new Map<string, { gameId: string; type: 'wizard' | 'canasta'; t: number }>();
    for (const p of ps) games.set(p.gameId, { gameId: p.gameId, type: p.type, t: p.t });
    const gl = [...games.values()].sort((a, b) => a.t - b.t || a.gameId.localeCompare(b.gameId));
    const acc = new Map<string, { games: number; wins: number; points: number }>();
    for (const p of ps) {
      const a = acc.get(p.playerId) ?? { games: 0, wins: 0, points: 0 };
      a.games++;
      a.wins += p.win;
      a.points += p.placement / 100;
      acc.set(p.playerId, a);
    }
    const ids = [...acc.keys()];
    const pts = ids.map((id) => Math.round(acc.get(id)!.points * 1e9) / 1e9);
    const places = competitionPlaces(pts);
    const standings: NightStanding[] = ids
      .map((id, i) => {
        const a = acc.get(id)!;
        return { playerId: id, games: a.games, wins: a.wins, points: a.points, avgPlacement: safeDiv(a.points * 100, a.games), place: places[i]! };
      })
      .sort((a, b) => a.place - b.place || b.wins - a.wins || a.playerId.localeCompare(b.playerId));
    const sessionId = key.startsWith('s:') ? key.slice(2) : null;
    const session = sessionId ? prep.sessions.get(sessionId) : undefined;
    const t0 = gl[0]!.t;
    nights.push({
      key,
      label: session ? session.name : `Spielabend ${new Date(t0 - NIGHT_CUTOFF_HOURS * 3_600_000).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' })}`,
      date: session?.date ?? nightDate(t0),
      sessionId,
      t0,
      t1: gl[gl.length - 1]!.t,
      games: gl,
      wizard: gl.filter((g) => g.type === 'wizard').length,
      canasta: gl.filter((g) => g.type === 'canasta').length,
      standings,
      champions: gl.length >= NIGHT_MIN_GAMES ? standings.filter((s) => s.place === 1).map((s) => s.playerId) : [],
    });
  }
  return nights.sort((a, b) => b.t0 - a.t0);
}

export interface NightPlayerRow {
  playerId: string;
  /** Abende mit ≥ NIGHT_MIN_GAMES Partien, an denen der Spieler teilnahm */
  nights: number;
  titles: number;
  titleRate: number;
  podiums: number;
  avgPlace: number;
  bestPoints: number;
  mostGames: number;
}

export function nightTable(nights: readonly GameNight[]): NightPlayerRow[] {
  const by = new Map<string, { nights: number; titles: number; podiums: number; places: number[]; best: number; most: number }>();
  for (const n of nights) {
    const counted = n.games.length >= NIGHT_MIN_GAMES;
    for (const s of n.standings) {
      const a = by.get(s.playerId) ?? { nights: 0, titles: 0, podiums: 0, places: [], best: 0, most: 0 };
      a.most = Math.max(a.most, s.games);
      if (counted) {
        a.nights++;
        if (s.place === 1) a.titles++;
        if (s.place <= 3) a.podiums++;
        a.places.push(s.place);
        a.best = Math.max(a.best, s.points);
      }
      by.set(s.playerId, a);
    }
  }
  return [...by.entries()]
    .map(([playerId, a]) => ({
      playerId,
      nights: a.nights,
      titles: a.titles,
      titleRate: pct(a.titles, a.nights),
      podiums: a.podiums,
      avgPlace: mean(a.places),
      bestPoints: a.best,
      mostGames: a.most,
    }))
    .sort((a, b) => b.titles - a.titles || b.titleRate - a.titleRate || a.avgPlace - b.avgPlace);
}

/* --------------------------------------------------------- Rivalitäten */

export interface Rivalry {
  a: string;
  b: string;
  n: number;
  w: number;
  t: number;
  l: number;
  balance: number;
  /** Rivalitäts-Index = n − |W − L| (viele Duelle, knappe Bilanz) */
  intensity: number;
  lastT: number;
  cell: H2HCell;
}

export function rivalries(h2h: ReadonlyMap<string, H2HCell>, minN = 3): Rivalry[] {
  const out: Rivalry[] = [];
  for (const c of h2h.values()) {
    if (c.a >= c.b || c.n < minN) continue;
    out.push({ a: c.a, b: c.b, n: c.n, w: c.w, t: c.t, l: c.l, balance: c.balance, intensity: c.n - Math.abs(c.w - c.l), lastT: c.games[c.games.length - 1]?.t ?? 0, cell: c });
  }
  return out.sort((x, y) => y.intensity - x.intensity || y.n - x.n || y.lastT - x.lastT);
}

/* ------------------------------------------------- Elo-Prognosegüte */

export interface CalibBin {
  lo: number;
  hi: number;
  n: number;
  /** Ø vorhergesagte Gewinnchance des Favoriten (%) */
  predicted: number;
  /** tatsächliche Quote des Favoriten (%), Remis = ½ */
  actual: number;
}

export interface ForecastScore {
  pairs: number;
  /** Mittlerer quadratischer Fehler (E − S)² */
  brier: number;
  /** Skill vs. Münzwurf in % (Referenz: Brier des Münzwurfs auf denselben Paaren) */
  skill: number;
  /** Brier-Score des Münzwurfs (immer 50 %) auf denselben Paaren = Ø(½ − S)²; ohne Remis genau 0,25 */
  coinBrier: number;
  /** Paare mit klarem Favoriten (E ≠ 0,5) */
  decided: number;
  /** Treffer des Favoriten in % (Remis = ½) */
  accuracy: number;
  /** Brier-Score des klassischen Elo (1/½/0, ohne σ) auf denselben Paaren */
  classicBrier: number;
  /** Verbesserung von Elo 3.0 ggü. klassischem Elo in % des Brier-Scores (> 0: Elo 3.0 besser) */
  gain: number;
  /** Partien (Cluster) hinter den Paaren */
  games: number;
  /** Standardfehler des Skills in %-Punkten (Paare einer Partie sind abhängig → nach Partien geclustert); 0 = unter 2 Partien */
  skillSE: number;
  /** Standardfehler von gain in %-Punkten (geclustert nach Partien); 0 = unter 2 Partien */
  gainSE: number;
}

export interface SurpriseRow {
  playerId: string;
  n: number;
  /** Ø erwarteter Anteil geschlagener Gegner (%) */
  expected: number;
  /** Ø tatsächlicher Anteil geschlagener Gegner (%) */
  actual: number;
  delta: number;
  /** 95-%-Zufallsspanne von delta (Prozentpunkte) */
  band: number;
}

/** all = Wizard- und Canasta-Elo je auf ihren Partien; combo = Combo-Elo auf allen Partien */
export type ForecastTrack = 'all' | 'wizard' | 'canasta' | 'combo';

export interface EloForecast {
  all: ForecastScore;
  wizard: ForecastScore;
  canasta: ForecastScore;
  combo: ForecastScore;
  bins: Record<ForecastTrack, CalibBin[]>;
  surprise: SurpriseRow[];
}

export const CALIB_EDGES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 1.0001];

class ForecastAcc {
  pairs = 0;
  se = 0;
  seClassic = 0;
  seCoin = 0;
  decided = 0;
  hits = 0;
  bins = CALIB_EDGES.slice(0, -1).map((lo, i) => ({ lo, hi: CALIB_EDGES[i + 1]!, n: 0, p: 0, s: 0 }));
  /** je Partie: [Paare, Σ(Münzwurf-Fehler − Elo-Fehler), Σ(klassisch − Elo)] für den geclusterten Standardfehler */
  clusters: [number, number, number][] = [];
  private cur: [number, number, number] | null = null;
  beginGame() {
    this.cur = [0, 0, 0];
  }
  endGame() {
    if (this.cur && this.cur[0] > 0) this.clusters.push(this.cur);
    this.cur = null;
  }
  add(e: number, s: number, eClassic: number) {
    this.pairs++;
    const se = (e - s) * (e - s);
    const seC = (eClassic - s) * (eClassic - s);
    // Münzwurf-Referenz auf denselben Paaren: Remis (S = ½) trifft er exakt – fest 0,25 würde den Skill schönen
    const seCoin = (0.5 - s) * (0.5 - s);
    this.se += se;
    this.seClassic += seC;
    this.seCoin += seCoin;
    if (this.cur) {
      this.cur[0]++;
      this.cur[1] += seCoin - se;
      this.cur[2] += seC - se;
    }
    if (Math.abs(e - 0.5) > 1e-9) {
      this.decided++;
      this.hits += e > 0.5 ? s : 1 - s;
    }
    const fav = e >= 0.5 ? e : 1 - e;
    const won = e >= 0.5 ? s : 1 - s;
    const bin = this.bins.find((b) => fav >= b.lo && fav < b.hi);
    if (bin) {
      bin.n++;
      bin.p += fav;
      bin.s += won;
    }
  }
  /** Geclusterter Standardfehler des Mittels der Paar-Differenzen (Spalte k): √(G/(G−1) · Σ_g (D_g − n_g·D̄)²) / N */
  private clusterSE(k: 1 | 2): number {
    const G = this.clusters.length;
    const N = this.clusters.reduce((a, c) => a + c[0], 0);
    if (G < 2 || N === 0) return 0;
    const dBar = this.clusters.reduce((a, c) => a + c[k], 0) / N;
    let ss = 0;
    for (const c of this.clusters) ss += (c[k] - c[0] * dBar) ** 2;
    return Math.sqrt((G / (G - 1)) * ss) / N;
  }
  result(): ForecastScore {
    const brier = safeDiv(this.se, this.pairs, 0.25);
    const classicBrier = safeDiv(this.seClassic, this.pairs, 0.25);
    const coinBrier = safeDiv(this.seCoin, this.pairs, 0.25);
    return {
      pairs: this.pairs,
      brier,
      skill: this.pairs && coinBrier > 0 ? (1 - brier / coinBrier) * 100 : 0,
      coinBrier,
      decided: this.decided,
      accuracy: pct(this.hits, this.decided),
      classicBrier,
      gain: this.pairs && classicBrier > 0 ? ((classicBrier - brier) / classicBrier) * 100 : 0,
      games: this.clusters.length,
      skillSE: coinBrier > 0 ? (this.clusterSE(1) / coinBrier) * 100 : 0,
      gainSE: classicBrier > 0 ? (this.clusterSE(2) / classicBrier) * 100 : 0,
    };
  }
  calib(): CalibBin[] {
    return this.bins.map((b) => ({ lo: b.lo, hi: Math.min(1, b.hi), n: b.n, predicted: safeDiv(b.p, b.n) * 100, actual: safeDiv(b.s, b.n) * 100 }));
  }
}

/**
 * Bewertet die Vor-Spiel-Ratings als Prognose: für jedes Gegnerpaar P(t vor u) aus Elo 3.0 (Rating + σ VOR der Partie),
 * S ∈ {1, ½, 0} aus dem Ergebnis. Canasta: Partei-Rating = Ø der Mitglieder, Partei-σ = √(Ø σ²).
 * Parallel wird das klassische Elo (feste Lernrate, ohne σ) auf denselben Paaren bewertet.
 */
export function eloForecast(prep: Prepared, set: FilteredSet): EloForecast {
  const acc: Record<ForecastTrack, ForecastAcc> = { all: new ForecastAcc(), wizard: new ForecastAcc(), canasta: new ForecastAcc(), combo: new ForecastAcc() };
  const surp = new Map<string, { n: number; e: number; s: number; d: number[] }>();
  const addSurprise = (pid: string, e: number, s: number) => {
    const a = surp.get(pid) ?? { n: 0, e: 0, s: 0, d: [] };
    a.n++;
    a.e += e;
    a.s += s;
    a.d.push((s - e) * 100);
    surp.set(pid, a);
  };
  const p = prep.eloParams;
  const evalGame = (
    members: string[][],
    scores: readonly number[],
    pg: Map<string, EloEntry> | undefined,
    pgClassic: Map<string, number> | undefined,
    targets: ForecastAcc[],
    surprise: boolean,
  ) => {
    if (!pg || members.length < 2) return;
    const R = members.map((side) => mean(side.map((pid) => pg.get(pid)?.before ?? p.start), p.start));
    const SD = members.map((side) => Math.sqrt(mean(side.map((pid) => (pg.get(pid)?.rdBefore ?? p.rd0) ** 2), p.rd0 * p.rd0)));
    const RC = members.map((side) => mean(side.map((pid) => pgClassic?.get(pid) ?? p.start), p.start));
    const S = members.length;
    const eSum = new Array<number>(S).fill(0);
    const sSum = new Array<number>(S).fill(0);
    for (const a of targets) a.beginGame();
    for (let i = 0; i < S; i++)
      for (let j = i + 1; j < S; j++) {
        const e = pAhead(R[i]!, SD[i]!, R[j]!, SD[j]!);
        const s = pairResult(scores[i]!, scores[j]!);
        const ec = expected(RC[i]!, RC[j]!);
        for (const a of targets) a.add(e, s, ec);
        eSum[i]! += e;
        eSum[j]! += 1 - e;
        sSum[i]! += s;
        sSum[j]! += 1 - s;
      }
    for (const a of targets) a.endGame();
    if (surprise) members.forEach((side, i) => side.forEach((pid) => addSurprise(pid, eSum[i]! / (S - 1), sSum[i]! / (S - 1))));
  };
  for (const e of set.wizard) {
    const sides = e.g.seats.map((pid) => [pid]);
    evalGame(sides, e.d.totals, prep.eloWizard.perGame.get(e.g.id), prep.eloClassic.wizard.perGame.get(e.g.id), [acc.wizard, acc.all], true);
    evalGame(sides, e.d.totals, prep.eloCombo.perGame.get(e.g.id), prep.eloClassic.combo.perGame.get(e.g.id), [acc.combo], false);
  }
  for (const e of set.canasta) {
    evalGame(e.g.config.sides, e.d.totals, prep.eloCanasta.perGame.get(e.g.id), prep.eloClassic.canasta.perGame.get(e.g.id), [acc.canasta, acc.all], true);
    evalGame(e.g.config.sides, e.d.totals, prep.eloCombo.perGame.get(e.g.id), prep.eloClassic.combo.perGame.get(e.g.id), [acc.combo], false);
  }
  const surpSd = pooledSd([...surp.values()].map((a) => a.d));
  return {
    all: acc.all.result(),
    wizard: acc.wizard.result(),
    canasta: acc.canasta.result(),
    combo: acc.combo.result(),
    bins: { all: acc.all.calib(), wizard: acc.wizard.calib(), canasta: acc.canasta.calib(), combo: acc.combo.calib() },
    surprise: [...surp.entries()]
      .map(([playerId, a]) => {
        const exp = safeDiv(a.e, a.n) * 100;
        const act = safeDiv(a.s, a.n) * 100;
        return { playerId, n: a.n, expected: exp, actual: act, delta: act - exp, band: (1.96 * surpSd) / Math.sqrt(Math.max(1, a.n)) };
      })
      .sort((a, b) => b.delta - a.delta),
  };
}

/* ------------------------------------------------------- Allrounder */

export interface AllrounderRow {
  playerId: string;
  wizard: { n: number; placement: number };
  canasta: { n: number; placement: number };
  /** geometrisches Mittel √(PS_W · PS_C) */
  index: number;
  /** PS_W − PS_C (> 0: Wizard-stärker) */
  balance: number;
}

export function allrounders(parts: readonly Participation[]): AllrounderRow[] {
  const by = new Map<string, { wn: number; ws: number; cn: number; cs: number }>();
  for (const p of parts) {
    const a = by.get(p.playerId) ?? { wn: 0, ws: 0, cn: 0, cs: 0 };
    if (p.type === 'wizard') {
      a.wn++;
      a.ws += p.placement;
    } else {
      a.cn++;
      a.cs += p.placement;
    }
    by.set(p.playerId, a);
  }
  const out: AllrounderRow[] = [];
  for (const [playerId, a] of by) {
    if (!a.wn || !a.cn) continue;
    const w = a.ws / a.wn;
    const c = a.cs / a.cn;
    out.push({ playerId, wizard: { n: a.wn, placement: w }, canasta: { n: a.cn, placement: c }, index: Math.sqrt(Math.max(0, w) * Math.max(0, c)), balance: w - c });
  }
  return out.sort((x, y) => y.index - x.index);
}

/* --------------------------------------------- Momentum & Abend-Verlauf */

export interface RateCount {
  n: number;
  wins: number;
  rate: number;
}

export interface MomentumRow {
  playerId: string;
  afterWin: RateCount;
  afterLoss: RateCount;
  /** Siegquote nach Sieg − nach Nicht-Sieg (pp) */
  delta: number;
}

export interface NightCurveRow {
  playerId: string;
  /** Ø Platz-Score in der 1., 2., 3. und ab der 4. Partie eines Abends */
  slots: { slot: number; n: number; placement: number }[];
  /** Steigung der Regressionsgeraden Platz-Score ~ Partie-Nr. (Punkte je Partie) */
  slope: number;
  /** 95-%-Zufallsspanne der Steigung */
  band: number;
  n: number;
  /** Abende mit mindestens zwei Partien */
  nights: number;
}

/** Ein einzelner Abend sagt nichts über ein Muster: Trend erst ab so vielen Abenden */
export const CURVE_MIN_NIGHTS = 2;

/** Etikett erst, wenn der Trend mehr als Zufall ist */
export const curveIsReal = (c: Pick<NightCurveRow, 'slope' | 'band' | 'nights'>): boolean => c.nights >= CURVE_MIN_NIGHTS && Math.abs(c.slope) > c.band;
export const curveLabel = (c: Pick<NightCurveRow, 'slope' | 'band' | 'nights'>): 'Spätzünder' | 'Frühstarter' | 'kein klarer Trend' | 'erst ein Abend' =>
  c.nights < CURVE_MIN_NIGHTS ? 'erst ein Abend' : !curveIsReal(c) ? 'kein klarer Trend' : c.slope > 0 ? 'Spätzünder' : 'Frühstarter';

const rc = (wins: number, n: number): RateCount => ({ n, wins, rate: pct(wins, n) });

/** Least-Squares-Steigung (0 bei < 2 Punkten oder ohne x-Varianz). */
export function olsSlope(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  return sxx > 0 ? sxy / sxx : 0;
}

/**
 * Momentum: aufeinanderfolgende Partien desselben Spielabends.
 * Abend-Verlauf: Platz-Score nach Partie-Nummer innerhalb des Abends (nur Abende mit ≥ 2 eigenen Partien).
 */
export function momentumAndCurve(parts: readonly Participation[], nightOf: (p: Participation) => string): { momentum: MomentumRow[]; pooled: { afterWin: RateCount; afterLoss: RateCount; delta: number }; curve: NightCurveRow[] } {
  const by = new Map<string, Participation[]>();
  for (const p of parts) {
    const arr = by.get(p.playerId) ?? [];
    arr.push(p);
    by.set(p.playerId, arr);
  }
  const momentum: MomentumRow[] = [];
  const curve: NightCurveRow[] = [];
  const curveY: number[][] = [];
  let pw = 0;
  let pwn = 0;
  let pl = 0;
  let pln = 0;
  for (const [playerId, ps] of by) {
    const sorted = [...ps].sort((a, b) => a.t - b.t || a.gameId.localeCompare(b.gameId));
    let aw = 0;
    let awn = 0;
    let al = 0;
    let aln = 0;
    const nights = new Map<string, Participation[]>();
    sorted.forEach((p, i) => {
      const key = nightOf(p);
      const arr = nights.get(key) ?? [];
      arr.push(p);
      nights.set(key, arr);
      const prev = sorted[i - 1];
      if (!prev || nightOf(prev) !== key) return;
      const won = p.win > 0 ? 1 : 0;
      if (prev.win > 0) {
        awn++;
        aw += won;
      } else {
        aln++;
        al += won;
      }
    });
    pw += aw;
    pwn += awn;
    pl += al;
    pln += aln;
    const afterWin = rc(aw, awn);
    const afterLoss = rc(al, aln);
    momentum.push({ playerId, afterWin, afterLoss, delta: awn && aln ? afterWin.rate - afterLoss.rate : 0 });
    const slotAcc = [0, 0, 0, 0].map(() => ({ n: 0, s: 0 }));
    const xs: number[] = [];
    const ys: number[] = [];
    let evenings = 0;
    for (const arr of nights.values()) {
      if (arr.length < 2) continue;
      evenings++;
      arr.forEach((p, i) => {
        const sa = slotAcc[Math.min(i, 3)]!;
        sa.n++;
        sa.s += p.placement;
        xs.push(i + 1);
        ys.push(p.placement);
      });
    }
    if (xs.length) {
      const mx = mean(xs);
      const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
      curveY.push(ys);
      // band zunächst als Faktor 1,96/√Sxx; die gemeinsame Streuung steht erst nach allen Spielern fest
      curve.push({ playerId, slots: slotAcc.map((s, i) => ({ slot: i + 1, n: s.n, placement: safeDiv(s.s, s.n) })), slope: olsSlope(xs, ys), band: 1.96 / Math.sqrt(sxx), n: xs.length, nights: evenings });
    }
  }
  const sd = pooledSd(curveY);
  for (const c of curve) c.band *= sd;
  const afterWin = rc(pw, pwn);
  const afterLoss = rc(pl, pln);
  return {
    momentum: momentum.sort((a, b) => b.delta - a.delta),
    pooled: { afterWin, afterLoss, delta: pwn && pln ? afterWin.rate - afterLoss.rate : 0 },
    curve: curve.sort((a, b) => b.slope - a.slope),
  };
}

/* ------------------------------------------------------------ Bündel */

export interface CrossExtras {
  nights: GameNight[];
  nightRows: NightPlayerRow[];
  /** gameId → Abend-Schlüssel */
  nightOfGame: Map<string, string>;
  rivalries: Rivalry[];
  forecast: EloForecast;
  allround: AllrounderRow[];
  momentum: MomentumRow[];
  momentumPooled: { afterWin: RateCount; afterLoss: RateCount; delta: number };
  nightCurve: NightCurveRow[];
}

export function crossExtras(prep: Prepared, set: FilteredSet, parts: readonly Participation[], h2h: ReadonlyMap<string, H2HCell>): CrossExtras {
  const sessionOf = new Map<string, string | null>();
  for (const e of set.wizard) sessionOf.set(e.g.id, e.g.sessionId);
  for (const e of set.canasta) sessionOf.set(e.g.id, e.g.sessionId);
  const nights = gameNights(prep, parts, sessionOf);
  const nightOfGame = new Map<string, string>();
  for (const n of nights) for (const g of n.games) nightOfGame.set(g.gameId, n.key);
  const mc = momentumAndCurve(parts, (p) => nightOfGame.get(p.gameId) ?? p.gameId);
  return {
    nights,
    nightRows: nightTable(nights),
    nightOfGame,
    rivalries: rivalries(h2h),
    forecast: eloForecast(prep, set),
    allround: allrounders(parts),
    momentum: mc.momentum,
    momentumPooled: mc.pooled,
    nightCurve: mc.curve,
  };
}
