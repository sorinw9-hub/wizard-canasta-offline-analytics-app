import { mean, normCdf, normInv } from './stats';

/* =====================================================================
 * Gemeinsame Bausteine
 * ===================================================================== */

/** Klassische Elo-Erwartung von i gegen j */
export const expected = (ri: number, rj: number): number => 1 / (1 + Math.pow(10, (rj - ri) / 400));

/** S_ij aus Scores (höher = besser): 1 / 0.5 / 0 */
export const pairResult = (si: number, sj: number): number => (si > sj ? 1 : si < sj ? 0 : 0.5);

/** Skalenfaktor der weichen Erwartung: Vorsprung streut zusätzlich (Thurstone-Modell) ⇒ Kurve √2-mal flacher */
export const SOFT_SCALE = Math.SQRT2;

/** Erwartung eines weichen Ergebnisses von i gegen j: 1/(1 + 10^{(R_j − R_i)/(400·√2)}) */
export const expectedSoft = (ri: number, rj: number): number => 1 / (1 + Math.pow(10, (rj - ri) / (400 * SOFT_SCALE)));

const hasLuck = (luck?: number): luck is number => luck !== undefined && luck > 0 && Number.isFinite(luck);

/**
 * Weiches Ergebnis mit Vorsprung (Elo 2.0): S_ij = Φ((p_i − p_j) / (√2 · σ_Spiel)).
 * σ_Spiel = Glücks-Streuung der Endsumme einer Partei in dieser Partie (Punkte).
 * Knapper Sieg ≈ ½, klarer Sieg → 1. Ohne σ_Spiel: hartes Ergebnis 1 / ½ / 0.
 */
export function softResult(si: number, sj: number, luck?: number): number {
  if (!hasLuck(luck)) return pairResult(si, sj);
  if (si === sj) return 0.5;
  return normCdf((si - sj) / (Math.SQRT2 * luck));
}

export interface EloInput {
  gameId: string;
  t: number;
  /** Parteien mit Spieler-IDs; Einzel = je 1 Spieler */
  sides: string[][];
  sideScores: number[];
  /** Elo 3.0: Glücks-Streuung σ_Paar des Vorsprungs zweier Parteien in dieser Partie (Punkte) */
  pairLuck?: number;
  /** Elo 2.0 (kompatibel): Glücks-Streuung σ_Spiel einer Partei; σ_Paar = √2 · σ_Spiel. Fehlt beides → harte Ergebnisse 1/½/0 */
  luck?: number;
}

export interface EloEntry {
  gameId: string;
  t: number;
  before: number;
  after: number;
  delta: number;
  /** Unsicherheit σ vor der Partie (inkl. Zuwachs durch Pause) */
  rdBefore: number;
  /** Unsicherheit σ nach der Partie */
  rdAfter: number;
  /** Partien dieser Wertung vor dieser Partie */
  n: number;
  /** Ø Ergebnis S gegen die Gegner (weich, 0…1) */
  score: number;
  /** Ø Erwartung E gegen die Gegner (0…1) */
  exp: number;
  /** Elo-Beleg: Zerlegung der Änderung (Sieg, Abstand, Gegnerstärke, Partner, Anteil) */
  parts: EloParts;
}

/* =====================================================================
 * Mehrspieler- und Team-Elo (Nullsumme)
 * ===================================================================== */

/**
 * Multiplayer-Elo: ΔR_i = K/(N−1) · Σ_{j≠i} (S_ij − E_ij).
 * Exakt nullsummen-invariant, da S_ij + S_ji = 1 und E_ij + E_ji = 1.
 * Für numerische Exaktheit wird jeder Paarterm einmal berechnet und antisymmetrisch verbucht.
 * Mit `luck` (Elo 2.0): weiches Ergebnis S = Φ(Δp/(√2σ_Spiel)) gegen die weiche Erwartung expectedSoft;
 * ohne: 1 / ½ / 0 gegen die klassische Erwartung.
 */
export function multiplayerEloDeltas(ratings: readonly number[], scores: readonly number[], K: number, luck?: number): number[] {
  const n = ratings.length;
  const d = new Array<number>(n).fill(0);
  if (n < 2) return d;
  const f = K / (n - 1);
  const exp = hasLuck(luck) ? expectedSoft : expected;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const term = f * (softResult(scores[i]!, scores[j]!, luck) - exp(ratings[i]!, ratings[j]!));
      d[i]! += term;
      d[j]! -= term;
    }
  }
  return d;
}

/**
 * Team-Elo (Canasta): Partei-Rating = Ø der Mitglieder, Partei-Delta D_t via Multiplayer-Elo über Parteien,
 * Mitglieds-Delta = D_t · s̄ / |t| ⇒ Σ_Spieler = s̄ · Σ_t D_t = 0 (auch bei ungleichen Teamgrößen).
 */
export function teamEloDeltas(sideRatings: readonly (readonly number[])[], sideScores: readonly number[], K: number, luck?: number): number[][] {
  const teamR = sideRatings.map((rs) => mean(rs as number[], 1500));
  const D = multiplayerEloDeltas(teamR, sideScores, K, luck);
  const sBar = mean(sideRatings.map((rs) => rs.length));
  return sideRatings.map((rs, t) => rs.map(() => (rs.length ? (D[t]! * sBar) / rs.length : 0)));
}

/* =====================================================================
 * Klassisches Elo (harte Ergebnisse, feste Lernrate K) – Vergleichsbasis
 * ===================================================================== */

export interface ClassicEloResult {
  ratings: Map<string, number>;
  /** Vor-Spiel-Ratings je Partie (für Prognose-Vergleiche) */
  perGame: Map<string, Map<string, number>>;
  /** Σ ΔElo je Partie (Nullsummen-Check) */
  gameSums: Map<string, number>;
}

export const byTime = (a: EloInput, b: EloInput) => a.t - b.t || a.gameId.localeCompare(b.gameId);

const playable = (g: EloInput) => g.sides.length >= 2 && g.sides.every((s) => s.length > 0);

export function computeClassicElo(inputs: readonly EloInput[], K: number, start: number): ClassicEloResult {
  const ratings = new Map<string, number>();
  const perGame = new Map<string, Map<string, number>>();
  const gameSums = new Map<string, number>();
  const get = (p: string) => ratings.get(p) ?? start;
  for (const g of [...inputs].sort(byTime)) {
    if (!playable(g)) continue;
    const sideRatings = g.sides.map((s) => s.map(get));
    const deltas = g.sides.every((s) => s.length === 1)
      ? multiplayerEloDeltas(sideRatings.map((r) => r[0]!), g.sideScores, K).map((d) => [d])
      : teamEloDeltas(sideRatings, g.sideScores, K);
    const before = new Map<string, number>();
    let total = 0;
    g.sides.forEach((side, t) =>
      side.forEach((p, i) => {
        before.set(p, sideRatings[t]![i]!);
        total += deltas[t]![i]!;
      }),
    );
    g.sides.forEach((side, t) => side.forEach((p, i) => ratings.set(p, sideRatings[t]![i]! + deltas[t]![i]!)));
    perGame.set(g.gameId, before);
    gameSums.set(g.gameId, total);
  }
  return { ratings, perGame, gameSums };
}

/* =====================================================================
 * Elo 3.0 / 3.1
 *
 * 1. Vorsprung zählt: statt 1 / ½ / 0 geht das weiche Ergebnis S = Φ(Δp / σ_Paar) ein.
 *    σ_Paar ist die Glücks-Streuung des VORSPRUNGS zweier Parteien in genau dieser Partie –
 *    geschätzt aus den paarweisen Punkt-Differenzen aller gespielten Runden bzw. Hände (wächst mit
 *    der Partielänge). So sind Wizard- und Canasta-Ergebnisse auf derselben Skala (Combo-Elo).
 * 2. Gegnerstärke: erwartet wird E = 1/(1 + 10^{−ΔR/(400·√2)}) (Thurstone: auch der Vorsprung hängt
 *    vom Glück ab ⇒ √2-mal flacher). 100 Punkte Rating-Differenz ≈ 64 % Siegchance.
 * 3. Feldgröße: Jeder Gegner zählt mit w = 1/√(2(T−1)). Zu dritt wie in Elo 2.0 je ½; eine Partie mit
 *    mehr Gegnern zählt insgesamt mehr (√((T−1)/2)), aber nicht linear – alle Vergleiche hängen vom
 *    selben Blatt ab. Ein Duell zählt 1/√2.
 * 4. Partner (Canasta): Partei-Rating = Ø der Mitglieder. Das Partei-Ergebnis wird nach Unsicherheit
 *    verteilt: Anteil_i = σ_i² / Σσ² (gleiches σ ⇒ halbe-halbe; wer unsicherer eingestuft ist, lernt mehr).
 * 5. Unsicherheit σ wie Elo 2.0 (Glicko-Information, je Gegner 1/√(T−1)).
 * 6. Einspielphase (Elo 3.1): Lernfaktor λ = 1 + β·(σ_t² − σ_min²)/(σ₀² − σ_min²), β = 2 – ganz neue Parteien
 *    lernen dreifach, eingespielte normal, nach langer Pause wieder etwas mehr. Unter eingespielten Spielern
 *    bleibt die Rechnung eine exakte Nullsumme; die Grundänderung (vor λ) ist es immer.
 * 7. Jede Elo-Änderung wird zerlegt (Elo-Beleg): Sieg/Niederlage + Abstand + Gegnerstärke + Partner + Anteil
 *    + Einspielphase.
 *
 * Simulation (150 Gruppen je Szenario, wahre Stärke bekannt): Combo-Elo sagt ~1,1–1,4 % besser voraus,
 * Canasta etwas besser, Wizard gleich gut. Getestet und verworfen: Partielängen-Faktor, Sieg-Bonus,
 * andere Abstands-Skalen κ, Unsicherheits-Dämpfung der Erwartung.
 * Einspielphase (400 Gruppen, 6 Szenarien): Vorhersage Wizard +0,13…+0,26 %, Combo +0,06…+0,10 %,
 * Canasta −0,06…+0,19 %; Partien-Zähler-Varianten und Glicko-σ²-Faktor schnitten schlechter ab.
 * ===================================================================== */

/** q = ln 10 / 400 */
export const Q = Math.LN10 / 400;
/** Start-Unsicherheit σ₀ */
export const RD0 = 200;
/** Pause, nach der σ wieder von σ_min auf σ₀ gestiegen ist (Tage) */
export const RD_RECOVERY_DAYS = 730;
/** Ab dieser Unsicherheit gilt ein Rating als vorläufig (≈ die ersten 5 Partien oder nach ~10 Monaten Pause) */
export const PROVISIONAL_RD = 140;
const DAY = 86_400_000;

/** Dämpfung durch Unsicherheit: g(σ) = 1/√(1 + 3q²σ²/π²) */
export const gRD = (rd: number): number => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));

/** Erwartung von i gegen j, gedämpft durch die Unsicherheit σ (Glicko-E) */
export const expectedG = (ri: number, rj: number, rd: number): number => 1 / (1 + Math.pow(10, (-gRD(rd) * (ri - rj)) / 400));

export interface EloParams {
  /** Startwert (Einstellung, Standard 1500) */
  start: number;
  /** Lernrate K (Einstellung, Standard 32) */
  K: number;
  /** Start-Unsicherheit σ₀ (zugleich Obergrenze) */
  rd0: number;
  /** Untergrenze σ_min = √(K/q): mehr Gewissheit erlaubt die feste Lernrate nicht */
  rdMin: number;
  /** Zuwachs je √Tag Pause */
  c: number;
  /** ab dieser Unsicherheit gilt ein Rating als vorläufig */
  provisional: number;
  /** Einspielphase: Zusatz-Lernrate β (ganz neu ⇒ Lernfaktor 1 + β); 0 = aus */
  boost: number;
}

export function eloParams(K: number, start: number, boost = true): EloParams {
  const rdMin = Math.sqrt(Math.max(1, K) / Q);
  const rd0 = Math.max(RD0, rdMin * 1.5);
  return {
    start,
    K,
    rd0,
    rdMin,
    c: Math.sqrt((rd0 * rd0 - rdMin * rdMin) / RD_RECOVERY_DAYS),
    provisional: Math.max(PROVISIONAL_RD, rdMin * 1.25),
    boost: boost ? EINSPIEL_BOOST : 0,
  };
}

/** Einspielphase: ganz neue Parteien lernen mit dem Faktor 1 + β = 3 */
export const EINSPIEL_BOOST = 2;

/**
 * Lernfaktor der Einspielphase: λ = 1 + β · (σ² − σ_min²) / (σ₀² − σ_min²), σ = Unsicherheit der Partei.
 * Ganz neu (σ = σ₀) ⇒ 1 + β; eingespielt (σ = σ_min) ⇒ 1; nach langer Pause steigt σ und damit λ wieder.
 * Wie beim Bayes-Lernen: je unsicherer die Einstufung, desto stärker zählt eine Partie.
 */
export function learnFactor(rd: number, p: EloParams): number {
  if (!(p.boost > 0)) return 1;
  const span = p.rd0 * p.rd0 - p.rdMin * p.rdMin;
  if (span <= 0) return 1;
  const x = Math.min(1, Math.max(0, (rd * rd - p.rdMin * p.rdMin) / span));
  return 1 + p.boost * x;
}

/** σ nach einer Pause von `days` Tagen: √(σ² + c²·Tage), höchstens σ₀ */
export const rdAfterPause = (rd: number, days: number, p: EloParams): number => Math.min(p.rd0, Math.sqrt(rd * rd + p.c * p.c * Math.max(0, days)));

export interface Opp {
  r: number;
  rd: number;
  /** Gewicht (Mehrspieler: 1/√(T−1)) */
  w?: number;
}

/** Glicko-Information einer Partie aus Sicht eines Ratings r: I = q² Σ w g(σ_j)² E_j (1 − E_j) */
export function glickoInfo(r: number, opps: readonly Opp[]): number {
  let info = 0;
  for (const o of opps) {
    const g = gRD(o.rd);
    const e = expectedG(r, o.r, o.rd);
    info += (o.w ?? 1) * g * g * e * (1 - e);
  }
  return Q * Q * info;
}

/** Neue Unsicherheit: σ' = max(σ_min, 1/√(1/σ² + I)) */
export const rdAfterGame = (rd: number, info: number, rdMin = 0): number => Math.max(rdMin, Math.sqrt(1 / (1 / (rd * rd) + info)));

/** Elo 3.0: Gewicht je Gegner-Partei w = 1/√(2(T−1)) (T = Anzahl Parteien) */
export const pairWeight = (T: number): number => (T >= 2 ? 1 / Math.sqrt(2 * (T - 1)) : 0);
/** Gewicht der ganzen Partie (Summe über die Gegner): (T−1)·w = √((T−1)/2) – zu dritt 1 */
export const gameWeight = (T: number): number => (T >= 2 ? (T - 1) * pairWeight(T) : 0);
/** Informationsgewicht je Gegner-Partei für σ: 1/√(T−1) */
export const infoWeight = (T: number): number => (T >= 2 ? 1 / Math.sqrt(T - 1) : 0);

/** Weiches Ergebnis aus dem Vorsprung: S = Φ(Δp / σ_Paar); ohne σ_Paar hart 1 / ½ / 0 */
export function softPair(si: number, sj: number, pairLuck?: number): number {
  if (!hasLuck(pairLuck)) return pairResult(si, sj);
  if (si === sj) return 0.5;
  return normCdf((si - sj) / pairLuck);
}

/** σ_Paar einer Eingabe: direkt oder (Elo 2.0) √2 · σ_Spiel */
export const pairLuckOf = (g: Pick<EloInput, 'pairLuck' | 'luck'>): number | undefined =>
  hasLuck(g.pairLuck) ? g.pairLuck : hasLuck(g.luck) ? Math.SQRT2 * g.luck : undefined;

export interface SideState {
  r: number;
  rd: number;
}

/** Ein Gegner-Vergleich im Elo-Beleg (aus Sicht der eigenen Partei) */
export interface EloPair {
  /** Index der Gegner-Partei */
  side: number;
  /** Rating der Gegner-Partei (Ø der Mitglieder) vor der Partie */
  r: number;
  /** Punkt-Vorsprung: eigene Partei − Gegner */
  margin: number;
  /** hartes Ergebnis 1 / ½ / 0 */
  H: number;
  /** weiches Ergebnis Φ(Vorsprung / σ_Paar) */
  S: number;
  /** Erwartung der eigenen Partei (Team-Ø) gegen diesen Gegner */
  E: number;
  /** Erwartung, wenn die eigene Partei so stark wäre wie dieses Mitglied (ohne Partner-Einfluss) */
  E0: number;
}

/**
 * Elo-Beleg: woraus sich die Änderung eines Mitglieds zusammensetzt.
 * delta = win + margin + opp + partner + shareAdj (exakt bis auf Rundung).
 */
export interface EloParts {
  /** Lernrate K */
  K: number;
  /** Anzahl Parteien der Partie */
  T: number;
  /** Gewicht je Gegner-Partei 1/√(2(T−1)) */
  w: number;
  /** σ_Paar der Partie (Punkte); fehlt → hartes Ergebnis */
  luck?: number;
  /** eigene Partei: Rating (Ø) und Größe */
  sideR: number;
  sideSize: number;
  /** eigenes Rating vor der Partie */
  own: number;
  /** Anteil am Partei-Ergebnis (σ²-gewichtet; Einzel = 1) */
  share: number;
  /** Multiplikator m = s̄ · Anteil; bei gleicher Verteilung mEq = s̄ / |Partei| */
  m: number;
  mEq: number;
  pairs: EloPair[];
  /** Sieg/Niederlage: K·w·mEq·Σ(H − ½) */
  win: number;
  /** Abstand: K·w·mEq·Σ(S − H) – knapper Sieg zählt weniger, knappe Niederlage kostet weniger */
  margin: number;
  /** Gegnerstärke: K·w·mEq·Σ(½ − E₀) – gegen Stärkere positiv */
  opp: number;
  /** Partner: K·w·mEq·Σ(E₀ − E) – ein stärkerer Partner macht die Partei zum Favoriten */
  partner: number;
  /** Anteil: K·w·(m − mEq)·Σ(S − E) – Verteilung nach Unsicherheit */
  shareAdj: number;
  /** Lernfaktor der Einspielphase λ ≥ 1 (eingespielt = 1) */
  lambda: number;
  /** Einspielphase: (λ − 1) · (Summe der übrigen Posten) */
  boost: number;
  /** Unsicherheit der Partei σ_t = √(Ø σ²) vor der Partie (bestimmt λ) */
  sideRd: number;
}

export interface GameStep {
  delta: number;
  rd: number;
  score: number;
  exp: number;
  parts: EloParts;
}

/**
 * Elo-3.0-Schritt einer Partie. `sides[t][i]` = Zustand von Mitglied i der Partei t VOR der Partie
 * (σ inkl. Pausenzuwachs). Ratings: Nullsummen-Elo mit weichen Ergebnissen; σ: Glicko-Information.
 * Auch für hypothetische Ergebnisse nutzbar (Elo-Rechner): einfach andere `sideScores` übergeben.
 */
export function eloGame(sides: readonly (readonly SideState[])[], sideScores: readonly number[], p: EloParams, pairLuck?: number): GameStep[][] {
  const T = sides.length;
  const soft = hasLuck(pairLuck);
  const expF = soft ? expectedSoft : expected;
  const R = sides.map((s) => mean(s.map((m) => m.r), p.start));
  const SD = sides.map((s) => Math.sqrt(mean(s.map((m) => m.rd * m.rd), p.rd0 * p.rd0)));
  const w = pairWeight(T);
  const wAvg = T >= 2 ? 1 / (T - 1) : 0;
  const D = new Array<number>(T).fill(0);
  const S = new Array<number>(T).fill(0);
  const E = new Array<number>(T).fill(0);
  const pairs: EloPair[][] = sides.map(() => []);
  for (let t = 0; t < T; t++)
    for (let u = t + 1; u < T; u++) {
      const st = sideScores[t]!;
      const su = sideScores[u]!;
      const h = pairResult(st, su);
      const s = soft ? softPair(st, su, pairLuck) : h;
      const e = expF(R[t]!, R[u]!);
      const term = p.K * w * (s - e);
      D[t]! += term;
      D[u]! -= term;
      S[t]! += wAvg * s;
      S[u]! += wAvg * (1 - s);
      E[t]! += wAvg * e;
      E[u]! += wAvg * (1 - e);
      pairs[t]!.push({ side: u, r: R[u]!, margin: st - su, H: h, S: s, E: e, E0: e });
      pairs[u]!.push({ side: t, r: R[t]!, margin: su - st, H: 1 - h, S: 1 - s, E: 1 - e, E0: 1 - e });
    }
  const sBar = mean(sides.map((s) => s.length));
  const iw = infoWeight(T);
  return sides.map((side, t) => {
    const opps: Opp[] = [];
    for (let u = 0; u < T; u++) if (u !== t) opps.push({ r: R[u]!, rd: SD[u]!, w: iw });
    const info = T >= 2 ? glickoInfo(R[t]!, opps) : 0;
    // Einspielphase: Lernfaktor aus der Unsicherheit der ganzen Partei (σ_t = √(Ø σ²))
    const lam = learnFactor(SD[t]!, p);
    const v = side.map((m) => m.rd * m.rd);
    const vSum = v.reduce((a, b) => a + b, 0);
    const own = pairs[t]!;
    const sumSE = own.reduce((a, x) => a + (x.S - x.E), 0);
    return side.map((m, i) => {
      const share = side.length === 1 ? 1 : vSum > 0 ? v[i]! / vSum : 1 / side.length;
      const mEq = sBar / side.length;
      const mi = sBar * share;
      const c0 = p.K * w * mEq;
      const mp = own.map((x) => ({ ...x, E0: side.length === 1 ? x.E : expF(m.r, x.r) }));
      const parts: EloParts = {
        K: p.K,
        T,
        w,
        luck: soft ? pairLuck : undefined,
        sideR: R[t]!,
        sideSize: side.length,
        own: m.r,
        share,
        m: mi,
        mEq,
        pairs: mp,
        win: c0 * mp.reduce((a, x) => a + (x.H - 0.5), 0),
        margin: c0 * mp.reduce((a, x) => a + (x.S - x.H), 0),
        opp: c0 * mp.reduce((a, x) => a + (0.5 - x.E0), 0),
        partner: c0 * mp.reduce((a, x) => a + (x.E0 - x.E), 0),
        shareAdj: p.K * w * (mi - mEq) * sumSE,
        lambda: 1,
        boost: 0,
        sideRd: SD[t]!,
      };
      const base = D[t]! * mi;
      parts.lambda = lam;
      parts.boost = (lam - 1) * base;
      return { delta: lam === 1 ? base : base + parts.boost, rd: rdAfterGame(m.rd, info, p.rdMin), score: S[t]!, exp: E[t]!, parts };
    });
  });
}

/**
 * Break-even-Vorsprung zweier Parteien: Ab diesem Punkt-Vorsprung gewinnt eine Partei Elo
 * (S = E ⇔ Δp = σ_Paar · Φ⁻¹(E)). Favoriten müssen also mit Abstand gewinnen, Außenseiter
 * gewinnen schon bei einer knappen Niederlage Elo.
 */
export const breakEvenMargin = (E: number, pairLuck: number): number => pairLuck * normInv(Math.min(1 - 1e-9, Math.max(1e-9, E)));

export interface EloResult {
  params: EloParams;
  ratings: Map<string, number>;
  /** σ nach der letzten Partie (ohne Pausenzuwachs bis heute) */
  rd: Map<string, number>;
  /** Zeitpunkt der letzten Partie */
  lastT: Map<string, number>;
  /** Anzahl Partien */
  games: Map<string, number>;
  history: Map<string, EloEntry[]>;
  perGame: Map<string, Map<string, EloEntry>>;
  /** Σ ΔElo je Partie (Nullsummen-Check) */
  gameSums: Map<string, number>;
}

/** Zustand aller Mitglieder einer Partie VOR der Partie (σ inkl. Pausenzuwachs) */
export function statesBefore(res: Pick<EloResult, 'ratings' | 'rd' | 'lastT'>, sides: readonly (readonly string[])[], t: number, p: EloParams): SideState[][] {
  return sides.map((side) =>
    side.map((pid) => {
      const last = res.lastT.get(pid);
      const sigma = res.rd.get(pid) ?? p.rd0;
      return { r: res.ratings.get(pid) ?? p.start, rd: last === undefined ? sigma : rdAfterPause(sigma, (t - last) / DAY, p) };
    }),
  );
}

export function computeRatings(inputs: readonly EloInput[], p: EloParams): EloResult {
  const ratings = new Map<string, number>();
  const rd = new Map<string, number>();
  const lastT = new Map<string, number>();
  const games = new Map<string, number>();
  const history = new Map<string, EloEntry[]>();
  const perGame = new Map<string, Map<string, EloEntry>>();
  const gameSums = new Map<string, number>();
  for (const g of [...inputs].sort(byTime)) {
    if (!playable(g)) continue;
    const states = statesBefore({ ratings, rd, lastT }, g.sides, g.t, p);
    const res = eloGame(states, g.sideScores, p, pairLuckOf(g));
    const gm = new Map<string, EloEntry>();
    let total = 0;
    g.sides.forEach((side, t) =>
      side.forEach((pid, i) => {
        const st = states[t]![i]!;
        const step = res[t]![i]!;
        const n = games.get(pid) ?? 0;
        const e: EloEntry = {
          gameId: g.gameId,
          t: g.t,
          before: st.r,
          after: st.r + step.delta,
          delta: step.delta,
          rdBefore: st.rd,
          rdAfter: step.rd,
          n,
          score: step.score,
          exp: step.exp,
          parts: step.parts,
        };
        total += step.delta;
        ratings.set(pid, e.after);
        rd.set(pid, e.rdAfter);
        lastT.set(pid, g.t);
        games.set(pid, n + 1);
        gm.set(pid, e);
        const h = history.get(pid) ?? [];
        h.push(e);
        history.set(pid, h);
      }),
    );
    perGame.set(g.gameId, gm);
    gameSums.set(g.gameId, total);
  }
  return { params: p, ratings, rd, lastT, games, history, perGame, gameSums };
}


/** Aktuelle Unsicherheit inkl. Pause bis `now` (unbekannt → σ₀) */
export function rdNow(res: EloResult, pid: string, now: number): number {
  const last = res.lastT.get(pid);
  const sigma = res.rd.get(pid);
  if (last === undefined || sigma === undefined) return res.params.rd0;
  return rdAfterPause(sigma, (now - last) / DAY, res.params);
}

/** Aktueller Stand einer Person (Rating, σ inkl. Pause, Partien, vorläufig?) */
export interface EloStanding {
  r: number;
  rd: number;
  games: number;
  provisional: boolean;
}

export function standing(res: EloResult, pid: string, now: number): EloStanding {
  const rdv = rdNow(res, pid, now);
  return { r: res.ratings.get(pid) ?? res.params.start, rd: rdv, games: res.games.get(pid) ?? 0, provisional: rdv > res.params.provisional };
}

/** 95-%-Bereich: ± 1,96 σ */
export const CI95 = 1.959963984540054;

/** Prognose „Partei t landet vor Partei u“ (Elo 2.0): 1/(1 + 10^{−g(√(σ_t²+σ_u²))·(R_t − R_u)/400}) */
export function pAhead(rt: number, sdt: number, ru: number, sdu: number): number {
  return expectedG(rt, ru, Math.hypot(sdt, sdu));
}

/** „t ist wirklich stärker als u“ (Modell): Φ((R_t − R_u) / √(σ_t² + σ_u²)) */
export function pStronger(rt: number, sdt: number, ru: number, sdu: number): number {
  const s = Math.hypot(sdt, sdu);
  return s > 0 ? normCdf((rt - ru) / s) : rt > ru ? 1 : rt < ru ? 0 : 0.5;
}

/**
 * Siegchance in einer Partie mit mehreren Parteien (Luce/Plackett-Luce-Modell auf Elo-Skala):
 * P(t gewinnt) = 10^{a·R_t/400} / Σ_u 10^{a·R_u/400}. Für zwei Parteien mit a = 1 identisch mit der Elo-Erwartung.
 */
export function luceWinChances(ratings: readonly number[], a = 1): number[] {
  if (!ratings.length) return [];
  const m = Math.max(...ratings);
  const w = ratings.map((r) => Math.pow(10, (a * (r - m)) / 400));
  const s = w.reduce((x, y) => x + y, 0);
  return w.map((x) => x / s);
}

/**
 * Siegchancen (Elo 2.0) für Parteien mit Rating und σ: Luce mit a = g(√2 · σ̄), σ̄ = √(Ø σ_t²).
 * Für zwei Parteien mit gleicher Unsicherheit identisch mit pAhead.
 */
export function winChances(sides: readonly SideState[]): number[] {
  if (!sides.length) return [];
  const sBar = Math.sqrt(mean(sides.map((s) => s.rd * s.rd)));
  return luceWinChances(
    sides.map((s) => s.r),
    gRD(Math.SQRT2 * sBar),
  );
}

/** Partei-Zustand aus Mitgliedern: R = Ø r, σ = √(Ø σ²) */
export function sideState(members: readonly SideState[], p: EloParams): SideState {
  return { r: mean(members.map((m) => m.r), p.start), rd: Math.sqrt(mean(members.map((m) => m.rd * m.rd), p.rd0 * p.rd0)) };
}
