/**
 * Elo sichtbar machen: Elo-Beleg je Partie (woraus sich ±Elo zusammensetzt), Elo-Quellen je Person
 * (Summe der Beleg-Posten über alle Partien) und Elo-Einsatz vor einer Partie (was knapp/klar gewinnen
 * oder verlieren bringen würde – je nach Gegnern und Partner).
 * Pure functions auf `Prepared`.
 */
import type { CanastaGame, Game } from '../domain/types';
import { eloGame, gameWeight, pAhead, PLACE_SHARE, sideState, standing, type EloEntry, type EloParts, type EloResult, type SideState } from '../engine/elo';
import { normInv, safeDiv } from '../engine/stats';
import { cardsInRound } from '../engine/wizard';
import { canastaPairLuck, wizardPairLuck } from '../engine/wpa';
import { deNum } from './format';
import type { Prepared } from './prepare';
import { trackResult, type EloTrack } from './eloViews';

export type BelegKey = 'win' | 'margin' | 'opp' | 'partner' | 'shareAdj' | 'boost';

export const BELEG_KEYS: readonly BelegKey[] = ['win', 'margin', 'opp', 'partner', 'shareAdj', 'boost'];

export const BELEG_LABEL: Record<BelegKey, string> = {
  win: 'Platz',
  margin: 'Abstand',
  opp: 'Gegnerstärke',
  partner: 'Partner',
  shareAdj: 'Anteil im Team',
  boost: 'Einspielphase',
};

/** Kurze Erklärung je Posten (für Legenden und Hover) */
export const BELEG_HINT: Record<BelegKey, string> = {
  win: 'Zählt 70 %: Jeder Gegner hinter dir bringt gleich viel, jeder vor dir kostet gleich viel',
  margin: 'Zählt bis zu 30 %: je klarer vorn oder hinten, desto mehr – gemessen an der Glücks-Streuung der Partie',
  opp: 'Gegen Stärkere gibt es etwas mehr, gegen Schwächere etwas weniger – aber ein Sieg kostet nie Elo',
  partner: 'Ein stärkerer Partner macht euch zum Favoriten – dann zählt ein Sieg etwas weniger',
  shareAdj: 'Wer unsicherer eingestuft ist, bekommt den größeren Teil des Team-Ergebnisses',
  boost: 'Neu oder lange Pause: Die Einstufung ist noch unsicher, deshalb zählt die Partie mehr – ganz neu dreifach, eingespielt normal',
};

/** Lernfaktor als Text: „×2,31“ */
export const fmtLambda = (lam: number): string => `×${deNum(lam, 2)}`;

/** Ab diesem Lernfaktor gilt eine Partei als „in der Einspielphase“ (Anzeige) */
export const EINSPIEL_SHOW = 1.05;

export interface BelegLine {
  key: BelegKey;
  label: string;
  value: number;
  detail: string;
}

export interface BelegPair {
  /** Spieler der Gegner-Partei */
  playerIds: string[];
  label: string;
  /** Rating der Gegner-Partei (Ø) */
  r: number;
  margin: number;
  S: number;
  E: number;
  /** Beitrag zur eigenen Änderung (Elo) */
  contrib: number;
}

export interface EloBelegView {
  playerId: string;
  /** Wertung: Spiel-Elo oder Combo */
  combo: boolean;
  before: number;
  after: number;
  delta: number;
  rdBefore: number;
  lines: BelegLine[];
  pairs: BelegPair[];
  /** Partner (Canasta) */
  partners: { id: string; r: number }[];
  sideR: number;
  share: number;
  shareEq: number;
  /** Anteil-Faktor m (Solo 1; Team: Ø Parteigröße × Anteil) */
  m: number;
  /** σ_Paar der Partie (Punkte) */
  luck: number | undefined;
  /** K · w (Elo je Ergebnis-Einheit gegen einen Gegner) und Anzahl Parteien */
  K: number;
  w: number;
  T: number;
  /** Kurztext „Gewicht je Gegner: …“ */
  weightText: string;
  /** Lernfaktor der Einspielphase (1 = eingespielt) und Unsicherheit der Partei */
  lambda: number;
  sideRd: number;
  /** Grundänderung ohne Einspielphase (unter allen Parteien Nullsumme) */
  base: number;
}

const sidesOf = (g: Game): string[][] => (g.type === 'wizard' ? g.seats.map((p) => [p]) : (g as CanastaGame).config.sides);

/**
 * Abstand einordnen: |Vorsprung| / σ_Paar. „knapp“ heißt: eine einzige Runde oder Hand hätte es drehen können
 * (Wizard zu dritt bis etwa 85 Punkte, Canasta bis etwa 1000); „klar“ ist mehr, als Kartenglück üblicherweise ausmacht.
 */
export function marginClass(margin: number, luck: number | undefined): string {
  if (margin === 0) return 'gleichauf';
  if (!luck) return margin > 0 ? 'Sieg' : 'Niederlage';
  const z = Math.abs(margin) / luck;
  return z < 0.4 ? 'knapp' : z < 1 ? 'deutlich' : 'klar';
}

const fmtE = (x: number) => `${deNum(x * 100, 0)}\u00A0%`;
/** Elo-Zahlen ohne Tausenderpunkt (wie überall in der App: „1551“) */
const elo = (x: number) => String(Math.round(x));
/** Geschütztes Leerzeichen, damit „± 2.192“ und „σ 80“ nicht umbrechen */
const NB = '\u00A0';
const signed = (x: number, d = 1) => {
  const abs = deNum(Math.abs(x), d);
  return `${/[1-9]/.test(abs) ? (x > 0 ? '+' : '−') : '±'}${abs}`;
};

/** Elo-Beleg einer Person in einer Partie (Spiel-Elo oder Combo-Elo). null, wenn die Partie nicht gewertet ist. */
export function eloBeleg(prep: Prepared, game: Game, playerId: string, combo = false): EloBelegView | null {
  const res = combo ? prep.eloCombo : game.type === 'wizard' ? prep.eloWizard : prep.eloCanasta;
  const pg = res.perGame.get(game.id);
  const e = pg?.get(playerId);
  if (!pg || !e) return null;
  return belegFromEntry(prep, sidesOf(game), playerId, e, pg, combo);
}

export function belegFromEntry(prep: Prepared, sides: readonly (readonly string[])[], playerId: string, e: EloEntry, pg: Map<string, EloEntry>, combo: boolean): EloBelegView {
  const b: EloParts = e.parts;
  const name = (id: string) => prep.nameOf(id);
  const ownSide = sides.findIndex((s) => s.includes(playerId));
  const partners = ownSide >= 0 ? sides[ownSide]!.filter((id) => id !== playerId).map((id) => ({ id, r: pg.get(id)?.before ?? prep.eloStart })) : [];
  const unit = b.K * b.w * b.m * b.lambda;
  const pairs: BelegPair[] = b.pairs.map((x) => {
    const ids = [...(sides[x.side] ?? [])];
    return { playerIds: ids, label: ids.map(name).join(' & '), r: x.r, margin: x.margin, S: x.S, E: x.E, contrib: unit * (x.S - x.E) };
  });
  const n = b.pairs.length;
  const beaten = b.pairs.filter((x) => x.H === 1).length;
  const ties = b.pairs.filter((x) => x.H === 0.5).length;
  const lost = n - beaten - ties;
  const winDetail =
    n === 1
      ? beaten || lost
        ? `${beaten ? 'Sieg' : 'Niederlage'} · zählt immer gleich viel, egal wie knapp`
        : 'Gleichstand · zählt für beide Seiten gleich'
      : `${beaten} von ${n} Gegnern hinter dir${ties ? ` · ${ties} gleichauf` : ''}`;
  const luckTxt = b.luck ? `Glücks-Streuung dieser Partie ±${NB}${deNum(b.luck, 0)}` : 'ohne Glücks-Streuung: zählt wie ein klarer Abstand';
  const marginDetail =
    n === 1
      ? `${b.pairs[0]!.margin === 0 ? 'Gleichstand' : `${b.pairs[0]!.margin > 0 ? 'Vorsprung' : 'Rückstand'} ${deNum(Math.abs(b.pairs[0]!.margin), 0)} Punkte (${marginClass(b.pairs[0]!.margin, b.luck)})`} · ${luckTxt}`
      : `${b.pairs.map((x) => marginClass(x.margin, b.luck)).filter((c, i, a) => a.indexOf(c) === i).join(' / ')} · ${luckTxt}`;
  const e0 = safeDiv(
    b.pairs.reduce((a, x) => a + x.E0, 0),
    n,
    0.5,
  );
  const oppR = safeDiv(
    b.pairs.reduce((a, x) => a + x.r, 0),
    n,
    prep.eloStart,
  );
  const role = e0 > 0.52 ? 'Favorit' : e0 < 0.48 ? 'Außenseiter' : 'ausgeglichen';
  const oppDetail = `${n === 1 ? 'Gegner' : 'Gegner Ø'} ${elo(oppR)} · du ${elo(b.own)} → ${role} (Erwartung ${fmtE(e0)})`;
  const eAvg = safeDiv(
    b.pairs.reduce((a, x) => a + x.E, 0),
    n,
    0.5,
  );
  const partnerTxt = partners.map((p) => `${name(p.id)} ${elo(p.r)}`).join(', ');
  const partnerDetail = !partners.length
    ? ''
    : Math.abs(eAvg - e0) < 0.005
      ? `${partnerTxt} → Team Ø ${elo(b.sideR)} · etwa gleich stark wie du`
      : fmtE(eAvg) === fmtE(e0)
        ? `${partnerTxt} → Team Ø ${elo(b.sideR)} · Partner etwas ${eAvg > e0 ? 'stärker' : 'schwächer'}, Erwartung fast gleich`
        : `${partnerTxt} → Team Ø ${elo(b.sideR)} · Erwartung ${fmtE(eAvg)} statt ${fmtE(e0)} (Partner ${eAvg > e0 ? 'stärker' : 'schwächer'})`;
  const eqShare = 1 / b.sideSize;
  const shareDetail = !partners.length
    ? ''
    : fmtE(b.share) === fmtE(eqShare)
      ? `${fmtE(b.share)} des Team-Ergebnisses · alle etwa gleich sicher eingestuft`
      : `${fmtE(b.share)} des Team-Ergebnisses statt ${fmtE(eqShare)} · Unsicherheit σ${NB}${deNum(e.rdBefore, 0)} (${b.share > eqShare ? 'unsicherer eingestuft → lernt mehr' : 'sicherer eingestuft → lernt weniger'})`;
  const lines: BelegLine[] = [
    { key: 'win', label: BELEG_LABEL.win, value: b.win, detail: winDetail },
    { key: 'margin', label: BELEG_LABEL.margin, value: b.margin, detail: marginDetail },
    { key: 'opp', label: BELEG_LABEL.opp, value: b.opp, detail: oppDetail },
  ];
  if (partners.length) {
    lines.push({ key: 'partner', label: BELEG_LABEL.partner, value: b.partner, detail: partnerDetail });
    lines.push({ key: 'shareAdj', label: BELEG_LABEL.shareAdj, value: b.shareAdj, detail: shareDetail });
  }
  if (b.lambda > 1 + 1e-9) {
    const who = partners.length ? `Team-Unsicherheit σ${NB}${deNum(b.sideRd, 0)}` : `Unsicherheit σ${NB}${deNum(b.sideRd, 0)}`;
    lines.push({
      key: 'boost',
      label: `${BELEG_LABEL.boost} ${fmtLambda(b.lambda)}`,
      value: b.boost,
      detail: `${who} → alle Posten zählen ${fmtLambda(b.lambda).slice(1)}-fach (ganz neu ×3, eingespielt ×1)`,
    });
  }
  const weightText =
    b.T === 2
      ? `Gewicht: K ${deNum(b.K, 0)} / √2 = ${deNum(b.K * b.w, 1)} (ein Gegner)`
      : `Gewicht je Gegner: K ${deNum(b.K, 0)} / √(2·${b.T - 1}) = ${deNum(b.K * b.w, 1)} · Partiegewicht ×${deNum(gameWeight(b.T), 2)} (zu dritt = 1)`;
  return {
    playerId,
    combo,
    before: e.before,
    after: e.after,
    delta: e.delta,
    rdBefore: e.rdBefore,
    lines,
    pairs,
    partners,
    sideR: b.sideR,
    share: b.share,
    shareEq: 1 / b.sideSize,
    m: b.m,
    luck: b.luck,
    K: b.K,
    w: b.w,
    T: b.T,
    weightText,
    lambda: b.lambda,
    sideRd: b.sideRd,
    base: e.delta - b.boost,
  };
}

/** Einzeiler für Texte: „+22,4 Platz · +3,1 Abstand · −1,2 Gegnerstärke …“ */
export function belegShort(v: EloBelegView): string {
  return v.lines
    .filter((l) => Math.abs(l.value) >= 0.05)
    .map((l) => `${signed(l.value)} ${l.label}`)
    .join(' · ');
}

/* ======================================================================= Elo-Quellen */

export interface EloSources {
  games: number;
  /** Summe je Beleg-Posten über alle Partien */
  sums: Record<BelegKey, number>;
  /** Σ aller Änderungen (= aktuelles Rating − Start) */
  total: number;
  /** Ø je Partie */
  perGame: Record<BelegKey, number>;
  /** Partien mit Partner (Canasta-Teams) */
  teamGames: number;
  /** Duelle, in denen die Person vorn bzw. hinten lag, und wie klar im Schnitt (0 = hauchdünn, 1 = eindeutig) */
  ahead: { n: number; clear: number };
  behind: { n: number; clear: number };
}

const ZERO_SUMS: Record<BelegKey, number> = { win: 0, margin: 0, opp: 0, partner: 0, shareAdj: 0, boost: 0 };

/** Summe der Beleg-Posten einer Person über alle Partien einer Wertung. */
export function eloSources(res: EloResult, playerId: string): EloSources | null {
  const h = res.history.get(playerId);
  if (!h?.length) return null;
  const sums = { ...ZERO_SUMS };
  const ahead = { n: 0, clear: 0 };
  const behind = { n: 0, clear: 0 };
  let total = 0;
  let teamGames = 0;
  for (const e of h) {
    for (const k of BELEG_KEYS) sums[k] += e.parts[k];
    total += e.delta;
    if (e.parts.sideSize > 1) teamGames++;
    for (const x of e.parts.pairs) {
      const a = x.H === 1 ? ahead : x.H === 0 ? behind : null;
      if (!a) continue;
      a.n++;
      a.clear += Math.abs(2 * x.M - 1);
    }
  }
  const perGame = Object.fromEntries(BELEG_KEYS.map((k) => [k, sums[k] / h.length])) as Record<BelegKey, number>;
  return { games: h.length, sums, total, perGame, teamGames, ahead: { n: ahead.n, clear: safeDiv(ahead.clear, ahead.n) }, behind: { n: behind.n, clear: safeDiv(behind.clear, behind.n) } };
}

/* ======================================================================= Elo-Einsatz */

/** „knapp“ und „klar“: Punkt-Leistung Φ(Abstand / Glücks-Streuung) von 60 % bzw. 90 % */
export const STAKE_PHI = { close: 0.6, clear: 0.9 } as const;
/** Ergebnis-Wert dazu: 70 % Platz + 30 % Abstand */
export const stakeValue = (k: keyof typeof STAKE_PHI): number => PLACE_SHARE + (1 - PLACE_SHARE) * STAKE_PHI[k];

export interface StakeSetup {
  game: 'wizard' | 'canasta';
  /** Wizard: Rundenzahl (Standard 60/N) */
  rounds?: number;
  /** Canasta: Zielpunktzahl (null = Open End) */
  target?: number | null;
}

/** σ_Paar einer typischen Partie dieses Aufbaus (Punkte). */
export function typicalPairLuck(prep: Prepared, setup: StakeSetup, parties: number): number {
  if (setup.game === 'wizard') {
    const R = Math.max(1, setup.rounds ?? Math.floor(60 / Math.max(3, parties)));
    return wizardPairLuck(
      prep.wizDiff,
      Array.from({ length: R }, (_, i) => cardsInRound(i)),
    );
  }
  const hands = prep.canHandsTo5000 * ((setup.target ?? 5000) / 5000);
  return canastaPairLuck(prep.canDiffSd, Math.max(2, hands));
}

export interface StakeRow {
  sideIdx: number;
  playerIds: string[];
  /** Elo-Änderung je Mitglied: [knapper Sieg, klarer Sieg, knappe Niederlage, klare Niederlage] */
  members: { id: string; r: number; rd: number; winClose: number; winClear: number; lossClose: number; lossClear: number }[];
  /** Lernfaktor der Einspielphase dieser Partei (1 = eingespielt) */
  lambda: number;
  /** Zwei Parteien: Chance dieser Partei laut Elo (0…1), sonst null */
  chance: number | null;
}

export interface Stakes {
  luck: number;
  /** Punkte für „knapp“ und „klar“ */
  marginClose: number;
  marginClear: number;
  rows: StakeRow[];
}

function statesNow(res: EloResult, sides: readonly (readonly string[])[], now: number): SideState[][] {
  return sides.map((side) => side.map((pid) => standing(res, pid, now)).map((s) => ({ r: s.r, rd: s.rd })));
}

/**
 * Elo-Einsatz vor einer Partie: Was bringt ein knapper/klarer Sieg bzw. kostet eine knappe/klare Niederlage –
 * je Person, mit genau diesen Gegnern und Partnern. Mehrere Parteien: diese Partei liegt mit dem Abstand vor
 * (bzw. hinter) allen anderen, die übrigen gleichauf.
 */
export function eloStakes(prep: Prepared, track: EloTrack, sides: readonly (readonly string[])[], setup: StakeSetup, now: number): Stakes | null {
  if (sides.length < 2 || sides.some((s) => !s.length)) return null;
  const res = trackResult(prep, track);
  const states = statesNow(res, sides, now);
  const luck = typicalPairLuck(prep, setup, sides.length);
  const zClose = normInv(STAKE_PHI.close);
  const zClear = normInv(STAKE_PHI.clear);
  const marginClose = zClose * luck;
  const marginClear = zClear * luck;
  const parties = states.map((m) => sideState(m, res.params));
  const at = (t: number, m: number) => eloGame(states, sides.map((_, u) => (u === t ? m : 0)), res.params, luck)[t]!;
  const rows: StakeRow[] = sides.map((side, t) => {
    const wc = at(t, marginClose);
    const wC = at(t, marginClear);
    const lc = at(t, -marginClose);
    const lC = at(t, -marginClear);
    const [me, other] = [parties[t]!, parties[1 - t]];
    return {
      sideIdx: t,
      playerIds: [...side],
      members: side.map((id, i) => ({
        id,
        r: states[t]![i]!.r,
        rd: states[t]![i]!.rd,
        winClose: wc[i]!.delta,
        winClear: wC[i]!.delta,
        lossClose: lc[i]!.delta,
        lossClear: lC[i]!.delta,
      })),
      lambda: wc[0]?.parts.lambda ?? 1,
      chance: sides.length === 2 && other ? pAhead(me.r, me.rd, other.r, other.rd) : null,
    };
  });
  return { luck, marginClose, marginClear, rows };
}

export interface EloCurve {
  sideIdx: number;
  id: string;
  values: number[];
}

/**
 * Elo-Kurven: Änderung je Person in Abhängigkeit vom Vorsprung x (Punkte).
 * Zwei Parteien: ein Szenario – Partei 1 liegt mit x vorn (alle Kurven gleichzeitig; Partei 2 spiegelbildlich).
 * Mehr Parteien: je Partei ihr eigenes Szenario – sie liegt mit x vor allen anderen, die übrigen gleichauf.
 */
export function eloCurves(prep: Prepared, track: EloTrack, sides: readonly (readonly string[])[], xs: readonly number[], luck: number, now: number): EloCurve[] {
  const res = trackResult(prep, track);
  const states = statesNow(res, sides, now);
  const out: EloCurve[] = sides.flatMap((side, t) => side.map((id) => ({ sideIdx: t, id, values: [] as number[] })));
  for (const x of xs) {
    if (sides.length === 2) {
      const steps = eloGame(states, [x, 0], res.params, luck);
      let k = 0;
      steps.forEach((side) => side.forEach((st) => out[k++]!.values.push(st.delta)));
    } else {
      let k = 0;
      sides.forEach((side, t) => {
        const st = eloGame(states, sides.map((_, u) => (u === t ? x : 0)), res.params, luck)[t]!;
        side.forEach((_, i) => out[k++]!.values.push(st[i]!.delta));
      });
    }
  }
  return out;
}

/* ======================================================================= Live: Elo, wenn jetzt Schluss wäre */

export interface LiveEloRow {
  sideIdx: number;
  playerIds: string[];
  deltas: number[];
  /** Lernfaktor der Einspielphase dieser Partei */
  lambda: number;
}

/**
 * Elo-Hochrechnung während einer Partie: Änderung, wenn die Partie mit dem aktuellen Stand endete
 * (gewertet wie eine vorzeitig beendete Partie: Glücks-Streuung nur der gespielten Runden/Hände).
 */
export function liveElo(prep: Prepared, game: Game, totals: readonly number[], played: number, now: number): LiveEloRow[] | null {
  if (played <= 0) return null;
  const sides = sidesOf(game);
  if (sides.length < 2 || totals.length !== sides.length) return null;
  const res = game.type === 'wizard' ? prep.eloWizard : prep.eloCanasta;
  const states = statesNow(res, sides, now);
  const luck =
    game.type === 'wizard'
      ? wizardPairLuck(
          prep.wizDiff,
          Array.from({ length: played }, (_, i) => cardsInRound(i)),
        )
      : canastaPairLuck(prep.canDiffSd, played);
  const steps = eloGame(states, totals, res.params, luck);
  return sides.map((side, t) => ({ sideIdx: t, playerIds: [...side], deltas: steps[t]!.map((s) => s.delta), lambda: steps[t]![0]?.parts.lambda ?? 1 }));
}

