import { mean, normCdf } from './stats';

/* =====================================================================
 * Gemeinsame Bausteine
 * ===================================================================== */

/** Klassische Elo-Erwartung von i gegen j (Skala 400) – nur für die Vergleichsbasis */
export const expected = (ri: number, rj: number): number => 1 / (1 + Math.pow(10, (rj - ri) / 400));

/** S_ij aus Scores (höher = besser): 1 / 0.5 / 0 */
export const pairResult = (si: number, sj: number): number => (si > sj ? 1 : si < sj ? 0 : 0.5);

const hasLuck = (luck?: number): luck is number => luck !== undefined && luck > 0 && Number.isFinite(luck);

export interface EloInput {
  gameId: string;
  t: number;
  /** Parteien mit Spieler-IDs; Einzel = je 1 Spieler */
  sides: string[][];
  sideScores: number[];
  /** Glücks-Streuung σ_Paar des Vorsprungs zweier Parteien in dieser Partie (Punkte); fehlt sie, zählt nur der Platz */
  pairLuck?: number;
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
  /** Ø Punkt-Leistung Φ(Δp/σ_Paar) gegen die Gegner (0…1) – Grundlage der Form, nicht der Elo */
  score: number;
  /** Ø Punkt-Leistung, die die Ratings vor der Partie erwarten ließen (0…1) */
  exp: number;
  /** Elo-Beleg: Zerlegung der Änderung (Platz, Abstand, Gegnerstärke, Partner, Anteil, Einspielphase) */
  parts: EloParts;
}

/* =====================================================================
 * Klassisches Elo (harte Ergebnisse, feste Lernrate K) – Vergleichsbasis
 * ===================================================================== */

/** Lernrate des klassischen Elo in der Vergleichsbasis (Schach-Standard, unabhängig von der Einstellung) */
export const CLASSIC_K = 32;

/**
 * Multiplayer-Elo: ΔR_i = K/(N−1) · Σ_{j≠i} (S_ij − E_ij), S = 1 / ½ / 0.
 * Exakt nullsummen-invariant, da S_ij + S_ji = 1 und E_ij + E_ji = 1.
 * Für numerische Exaktheit wird jeder Paarterm einmal berechnet und antisymmetrisch verbucht.
 */
export function multiplayerEloDeltas(ratings: readonly number[], scores: readonly number[], K: number): number[] {
  const n = ratings.length;
  const d = new Array<number>(n).fill(0);
  if (n < 2) return d;
  const f = K / (n - 1);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const term = f * (pairResult(scores[i]!, scores[j]!) - expected(ratings[i]!, ratings[j]!));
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
export function teamEloDeltas(sideRatings: readonly (readonly number[])[], sideScores: readonly number[], K: number): number[][] {
  const teamR = sideRatings.map((rs) => mean(rs as number[], 1500));
  const D = multiplayerEloDeltas(teamR, sideScores, K);
  const sBar = mean(sideRatings.map((rs) => rs.length));
  return sideRatings.map((rs, t) => rs.map(() => (rs.length ? (D[t]! * sBar) / rs.length : 0)));
}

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
 * Elo 4.0
 *
 * 1. Platz vor Abstand: Gegen jeden Gegner zählt der Ergebnis-Wert S = ½ ± ½·(P + (1 − P)·m) mit
 *    P = 70 % für den Platz (vor ihm / hinter ihm) und 30 % für den Abstand. m = 2Φ(|Δp| / σ_Paar) − 1
 *    misst den Abstand an der Glücks-Streuung des VORSPRUNGS in genau dieser Partie – geschätzt aus den
 *    paarweisen Punkt-Differenzen aller gespielten Runden bzw. Hände. So liegen Wizard und Canasta auf
 *    derselben Skala (Combo-Elo). Schon der knappste Sieg ist 85 % wert, der klarste 100 %.
 * 2. Gegnerstärke, abgeschwächt: erwartet wird E = ½ + γ·(p − ½). p = 1/(1 + 10^{−ΔR/1200}) ist die
 *    Chance laut Elo, γ = 65 % ihr Gewicht. E bleibt immer zwischen 17,5 % und 82,5 % und damit unter
 *    dem Wert des knappsten Siegs (85 %). Deshalb gilt ohne Ausnahme: Jeder geschlagene Gegner bringt
 *    Elo, jeder Gegner vor dir kostet. Wer allein gewinnt, gewinnt immer Elo; wer allein Letzter wird,
 *    verliert immer.
 * 3. Feldgröße: Jeder Gegner zählt mit w = 1/√(2(T−1)). Zu dritt je ½; eine Partie mit mehr Gegnern
 *    zählt insgesamt mehr (√((T−1)/2)), aber nicht linear – alle Vergleiche hängen vom selben Blatt ab.
 * 4. Partner (Canasta): Partei-Rating = Ø der Mitglieder. Das Partei-Ergebnis wird nach Unsicherheit
 *    verteilt: Anteil_i = σ_i² / Σσ² (gleiches σ ⇒ halbe-halbe; wer unsicherer eingestuft ist, lernt mehr).
 * 5. Unsicherheit σ nach Glicko (Information je Gegner 1/√(T−1)), Start ±350.
 * 6. Einspielphase: Lernfaktor λ = 1 + β·(σ_t² − σ_min²)/(σ₀² − σ_min²), β = 2 – ganz neue Parteien
 *    lernen dreifach, eingespielte normal, nach langer Pause wieder etwas mehr. Die Grundänderung (vor λ)
 *    ist immer eine exakte Nullsumme.
 * 7. Jede Elo-Änderung wird zerlegt (Elo-Beleg): Platz + Abstand + Gegnerstärke + Partner + Anteil
 *    + Einspielphase.
 *
 * Geprüft an 300 simulierten Gruppen mit bekannter Spielstärke (je 60 Partien): Gegenüber Elo 3.1 bewegt
 * sich die Elo gut dreimal so stark, und der alleinige Erste verliert nie (vorher in 1 bis 4 % der Partien).
 * Die Prognosen bleiben gleich gut (Log-Loss ± 0,15 %). Die Rangfolge trifft fast genauso gut: Rangkorrelation
 * nach 30 Partien Wizard 0,77 statt 0,79, Canasta 0,48 wie vorher, Combo 0,64 statt 0,65.
 * ===================================================================== */

/** Anteil des Platzes am Ergebnis-Wert; der Rest ist der Punkt-Abstand */
export const PLACE_SHARE = 0.7;
/** Wie stark die Elo-Chance in die Erwartung eingeht. Kleiner als PLACE_SHARE, sonst könnte ein Sieg Elo kosten. */
export const OPP_SHARE = 0.65;
/** So viele Punkte Vorsprung bedeuten eine Chance von 10 : 1 (klassisches Elo: 400) */
export const ELO_SCALE = 1200;

/** Chance von i gegen j laut Elo, ohne Unsicherheit: 1/(1 + 10^{(R_j − R_i)/1200}) */
export const eloChance = (ri: number, rj: number): number => 1 / (1 + Math.pow(10, (rj - ri) / ELO_SCALE));

/** Erwartung in der Elo-Rechnung: nur zu γ = 65 % von der Elo-Chance bestimmt, also nie unter 17,5 % oder über 82,5 % */
export const expectedResult = (ri: number, rj: number): number => 0.5 + OPP_SHARE * (eloChance(ri, rj) - 0.5);

/** Punkt-Leistung gegen einen Gegner: Φ(Δp / σ_Paar); ohne σ_Paar hart 1 / ½ / 0 */
export function softPair(si: number, sj: number, pairLuck?: number): number {
  if (!hasLuck(pairLuck)) return pairResult(si, sj);
  if (si === sj) return 0.5;
  return normCdf((si - sj) / pairLuck);
}

/** Ergebnis-Wert S: 70 % Platz, 30 % Abstand. Gleichstand ½, knapper Sieg ab 0,85, klarer Sieg bis 1. */
export const resultValue = (si: number, sj: number, pairLuck?: number): number =>
  PLACE_SHARE * pairResult(si, sj) + (1 - PLACE_SHARE) * softPair(si, sj, pairLuck);

/** Erwartete Punkt-Leistung aus den Ratings (für die Form): Auch der Vorsprung hängt vom Glück ab ⇒ Kurve √2-mal flacher */
export const expectedSoft = (ri: number, rj: number): number => 1 / (1 + Math.pow(10, (rj - ri) / (ELO_SCALE * Math.SQRT2)));

/** Start-Unsicherheit σ₀ (wie im Glicko-Standard) */
export const RD0 = 350;
/** Skala der σ-Rechnung: 700 Punkte ≙ 400 im klassischen Glicko mit σ₀ = 200 */
const INFO_SCALE = 2 * RD0;
/** q = ln 10 / 700 */
export const Q = Math.LN10 / INFO_SCALE;
/** Pause, nach der σ wieder von σ_min auf σ₀ gestiegen ist (Tage) */
export const RD_RECOVERY_DAYS = 730;
/** Ab dieser Unsicherheit gilt ein Rating als vorläufig (≈ die ersten Partien oder nach ~10 Monaten Pause) */
export const PROVISIONAL_RD = 245;
const DAY = 86_400_000;

/** Dämpfung durch Unsicherheit bei Punkteskala `scale`: g(σ) = 1/√(1 + 3q²σ²/π²), q = ln 10 / scale */
export const gRD = (rd: number, scale = ELO_SCALE): number => 1 / Math.sqrt(1 + (3 * (Math.LN10 / scale) ** 2 * rd * rd) / (Math.PI * Math.PI));

/** Chance von i gegen j, gedämpft durch die Unsicherheit σ (Glicko-E) */
export const expectedG = (ri: number, rj: number, rd: number, scale = ELO_SCALE): number => 1 / (1 + Math.pow(10, (-gRD(rd, scale) * (ri - rj)) / scale));

export interface EloParams {
  /** Startwert (Einstellung, Standard 1500) */
  start: number;
  /** Lernrate K (Einstellung, Standard 64) */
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

/** Glicko-Information einer Partie aus Sicht eines Ratings r: I = q² Σ w g(σ_j)² E_j (1 − E_j), q = ln 10 / 700 */
export function glickoInfo(r: number, opps: readonly Opp[]): number {
  let info = 0;
  for (const o of opps) {
    const g = gRD(o.rd, INFO_SCALE);
    const e = expectedG(r, o.r, o.rd, INFO_SCALE);
    info += (o.w ?? 1) * g * g * e * (1 - e);
  }
  return Q * Q * info;
}

/** Neue Unsicherheit: σ' = max(σ_min, 1/√(1/σ² + I)) */
export const rdAfterGame = (rd: number, info: number, rdMin = 0): number => Math.max(rdMin, Math.sqrt(1 / (1 / (rd * rd) + info)));

/** Gewicht je Gegner-Partei w = 1/√(2(T−1)) (T = Anzahl Parteien) */
export const pairWeight = (T: number): number => (T >= 2 ? 1 / Math.sqrt(2 * (T - 1)) : 0);
/** Gewicht der ganzen Partie (Summe über die Gegner): (T−1)·w = √((T−1)/2) – zu dritt 1 */
export const gameWeight = (T: number): number => (T >= 2 ? (T - 1) * pairWeight(T) : 0);
/** Informationsgewicht je Gegner-Partei für σ: 1/√(T−1) */
export const infoWeight = (T: number): number => (T >= 2 ? 1 / Math.sqrt(T - 1) : 0);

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
  /** Platz: 1 vor ihm, ½ gleichauf, 0 hinter ihm */
  H: number;
  /** Punkt-Leistung Φ(Vorsprung / σ_Paar) */
  M: number;
  /** Ergebnis-Wert: 70 % Platz H + 30 % Abstand M */
  S: number;
  /** Erwartung der eigenen Partei (Team-Ø) gegen diesen Gegner (17,5 … 82,5 %) */
  E: number;
  /** Erwartung, wenn die eigene Partei so stark wäre wie dieses Mitglied (ohne Partner-Einfluss) */
  E0: number;
}

/**
 * Elo-Beleg: woraus sich die Änderung eines Mitglieds zusammensetzt.
 * delta = win + margin + opp + partner + shareAdj + boost (exakt bis auf Rundung).
 */
export interface EloParts {
  /** Lernrate K */
  K: number;
  /** Anzahl Parteien der Partie */
  T: number;
  /** Gewicht je Gegner-Partei 1/√(2(T−1)) */
  w: number;
  /** σ_Paar der Partie (Punkte); fehlt → der Abstand zählt wie ein klarer Sieg */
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
  /** Platz: K·w·mEq·0,7·Σ(H − ½) */
  win: number;
  /** Abstand: K·w·mEq·0,3·Σ(M − ½) – knapp fast 0, klar bis zu 3/7 des Platz-Postens */
  margin: number;
  /** Gegnerstärke: K·w·mEq·Σ(½ − E₀) – gegen Stärkere positiv, höchstens ±0,325 je Gegner */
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
 * Elo-Schritt einer Partie. `sides[t][i]` = Zustand von Mitglied i der Partei t VOR der Partie
 * (σ inkl. Pausenzuwachs). Ratings: Nullsummen-Elo aus Ergebnis-Wert minus Erwartung; σ: Glicko-Information.
 * Auch für hypothetische Ergebnisse nutzbar (Elo-Rechner): einfach andere `sideScores` übergeben.
 */
export function eloGame(sides: readonly (readonly SideState[])[], sideScores: readonly number[], p: EloParams, pairLuck?: number): GameStep[][] {
  const T = sides.length;
  const R = sides.map((s) => mean(s.map((m) => m.r), p.start));
  const SD = sides.map((s) => Math.sqrt(mean(s.map((m) => m.rd * m.rd), p.rd0 * p.rd0)));
  const w = pairWeight(T);
  const wAvg = T >= 2 ? 1 / (T - 1) : 0;
  const D = new Array<number>(T).fill(0);
  const perf = new Array<number>(T).fill(0);
  const perfExp = new Array<number>(T).fill(0);
  const pairs: EloPair[][] = sides.map(() => []);
  for (let t = 0; t < T; t++)
    for (let u = t + 1; u < T; u++) {
      const st = sideScores[t]!;
      const su = sideScores[u]!;
      const h = pairResult(st, su);
      const m = softPair(st, su, pairLuck);
      const s = resultValue(st, su, pairLuck);
      const e = expectedResult(R[t]!, R[u]!);
      const term = p.K * w * (s - e);
      D[t]! += term;
      D[u]! -= term;
      const x = expectedSoft(R[t]!, R[u]!);
      perf[t]! += wAvg * m;
      perf[u]! += wAvg * (1 - m);
      perfExp[t]! += wAvg * x;
      perfExp[u]! += wAvg * (1 - x);
      pairs[t]!.push({ side: u, r: R[u]!, margin: st - su, H: h, M: m, S: s, E: e, E0: e });
      pairs[u]!.push({ side: t, r: R[t]!, margin: su - st, H: 1 - h, M: 1 - m, S: 1 - s, E: 1 - e, E0: 1 - e });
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
      const mp = own.map((x) => ({ ...x, E0: side.length === 1 ? x.E : expectedResult(m.r, x.r) }));
      const parts: EloParts = {
        K: p.K,
        T,
        w,
        luck: hasLuck(pairLuck) ? pairLuck : undefined,
        sideR: R[t]!,
        sideSize: side.length,
        own: m.r,
        share,
        m: mi,
        mEq,
        pairs: mp,
        win: c0 * PLACE_SHARE * mp.reduce((a, x) => a + (x.H - 0.5), 0),
        margin: c0 * (1 - PLACE_SHARE) * mp.reduce((a, x) => a + (x.M - 0.5), 0),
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
      return { delta: lam === 1 ? base : base + parts.boost, rd: rdAfterGame(m.rd, info, p.rdMin), score: perf[t]!, exp: perfExp[t]!, parts };
    });
  });
}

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
    const res = eloGame(states, g.sideScores, p, g.pairLuck);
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

/** Prognose „Partei t landet vor Partei u“: 1/(1 + 10^{−g(√(σ_t²+σ_u²))·(R_t − R_u)/1200}) */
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
 * P(t gewinnt) = 10^{a·R_t/1200} / Σ_u 10^{a·R_u/1200}. Für zwei Parteien mit a = 1 identisch mit `eloChance`.
 */
export function luceWinChances(ratings: readonly number[], a = 1): number[] {
  if (!ratings.length) return [];
  const m = Math.max(...ratings);
  const w = ratings.map((r) => Math.pow(10, (a * (r - m)) / ELO_SCALE));
  const s = w.reduce((x, y) => x + y, 0);
  return w.map((x) => x / s);
}

/**
 * Siegchancen für Parteien mit Rating und σ: Luce mit a = g(√2 · σ̄), σ̄ = √(Ø σ_t²).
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
