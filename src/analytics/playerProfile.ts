/**
 * Spielerprofil: alles über eine Person aus allen ihren Partien (Wizard + Canasta),
 * inklusive Gruppen-Rängen, persönlichen Rekorden und datenbasierten Erfolgen.
 * Pure function auf einem Cross-Bundle (computeAnalytics mit type 'cross').
 */
import { competitionPlaces, isPodium, longestRun, maxOf, mean, pct, safeDiv, shrink, wilson, type Interval } from '../engine/stats';
import { standing, type EloEntry, type EloResult } from '../engine/elo';
import type { CanastaPlayerStats, CanastaAnalytics } from './canastaAnalytics';
import { maxDeficit } from './canastaAnalytics';
import type { Archetype, DnaRow, FormRow, H2HCell } from './crossAnalytics';
import type { AllrounderRow, CrossExtras, MomentumRow, NightCurveRow, NightPlayerRow, SurpriseRow } from './crossExtras';
import { DEFAULT_FILTERS, type Filters, type TimeRange } from './filters';
import { count as nOf, deNum, nightDay, sessionName } from './format';
import type { AnalyticsBundle } from './index';
import type { CanEntry, Prepared, WizEntry } from './prepare';
import { playerRecords, type PlayerRecord } from './records';
import { kBand, type WizardAnalytics, type WizardPlayerStats } from './wizardAnalytics';
import { completePhases, phaseSub, plannedRounds, type PhaseAnalytics } from './wizardPhases';
import type { SpecialPlayer } from './wizardSpecial';

export const profileFilters = (time: TimeRange = 'all'): Filters => ({ ...DEFAULT_FILTERS, type: 'cross', time });

/* ---------------------------------------------------------------- Typen */

export interface ProfileGame {
  gameId: string;
  type: 'wizard' | 'canasta';
  t: number;
  /** Wettkampf-Platz (1-1-3) */
  place: number;
  /** Anzahl Parteien */
  sides: number;
  score: number;
  best: number;
  win: number;
  placement: number;
  eloBefore: number | null;
  eloAfter: number | null;
  eloDelta: number | null;
  /** Combo-Elo nach der Partie und Änderung */
  comboAfter: number | null;
  comboDelta: number | null;
  nightKey: string | null;
  partners: string[];
  opponents: string[];
  /** Σ Win Probability Added über die Partie (Wahrscheinlichkeit 0–1) */
  wpa: number;
  /** kurze Detailzeile, z. B. „14/20 Ansagen getroffen“ */
  detail: string;
}

export interface EloSummary {
  now: number;
  peak: number;
  low: number;
  games: number;
  rank: number;
  of: number;
  /** aktuelle Unsicherheit σ (inkl. Pause bis heute) */
  rd: number;
  /** σ über der Schwelle → Rating vorläufig */
  provisional: boolean;
  history: EloEntry[];
}

export interface PlayerRankItem {
  key: 'placement' | 'eloW' | 'eloC' | 'eloX' | 'hit' | 'pph' | 'wpa' | 'titles' | 'winRate';
  label: string;
  rank: number;
  of: number;
  value: number;
}

export interface PersonalRecord {
  key: string;
  label: string;
  value: number;
  display: string;
  sub?: string;
  gameId: string | null;
  t: number | null;
  type: 'wizard' | 'canasta' | 'cross';
}

export type AchIcon = 'trophy' | 'crown' | 'flame' | 'target' | 'star' | 'moon' | 'bolt' | 'shield' | 'medal' | 'cards' | 'wand' | 'spark' | 'eye' | 'gem' | 'rocket' | 'zero' | 'flag' | 'users';

export interface Achievement {
  key: string;
  title: string;
  desc: string;
  icon: AchIcon;
  type: 'wizard' | 'canasta' | 'cross';
  unlocked: boolean;
  /** 0 … 1 */
  progress: number;
  progressText: string;
  gameId: string | null;
  t: number | null;
  /** Anteil der Gruppe (Spieler mit ≥ 1 Partie), die den Erfolg hat, in % */
  rarity: number;
}

export interface OpponentRow {
  id: string;
  cell: H2HCell;
}

export interface PartnerRow {
  id: string;
  games: number;
  wins: number;
  winRate: number;
  hands: number;
  avgPerHand: number;
  lift: number;
}

export interface KBandRow {
  band: number;
  label: string;
  n: number;
  hits: number;
  rate: number;
  groupRate: number;
  groupN: number;
}

export interface PlayerProfile {
  playerId: string;
  games: ProfileGame[];
  /** Bilanz: Canasta Siege–Niederlagen, Wizard geschlagene–bessere Gegner und Plätze je Spielerzahl */
  record: PlayerRecord;
  totals: {
    games: number;
    wizard: number;
    canasta: number;
    wins: number;
    winRate: number;
    ci: Interval;
    placement: number;
    adjPlacement: number;
    podiums: number;
    podiumRate: number;
    firstT: number | null;
    lastT: number | null;
    nights: number;
  };
  placeDist: { place: number; total: number; wizard: number; canasta: number }[];
  wizard: WizardPlayerStats | null;
  canasta: CanastaPlayerStats | null;
  wizardGlobal: WizardAnalytics['global'];
  /** Early-, Mid- und Lategame der ganzen Gruppe (die eigene Zeile über players.get(playerId)) */
  phases: PhaseAnalytics;
  /** Wolke und Bombe dieses Spielers */
  special: SpecialPlayer | undefined;
  canastaGlobal: CanastaAnalytics['global'];
  elo: { wizard: EloSummary | null; canasta: EloSummary | null; combo: EloSummary | null };
  timeline: {
    idx: number;
    t: number;
    gameId: string;
    type: 'wizard' | 'canasta';
    wiz: number | null;
    can: number | null;
    combo: number | null;
    /** σ nach der Partie (letzter bekannter Wert je Wertung) */
    wizRd: number | null;
    canRd: number | null;
    comboRd: number | null;
    placement: number;
  }[];
  form: FormRow | null;
  dna: DnaRow | null;
  archetypes: Archetype[];
  opponents: OpponentRow[];
  nemesis: OpponentRow | null;
  favorite: OpponentRow | null;
  partners: PartnerRow[];
  streaks: { longestWin: number; longestLoss: number; current: { kind: 'W' | 'L'; len: number } | null };
  momentum: MomentumRow | null;
  nightCurve: NightCurveRow | null;
  nightRow: NightPlayerRow | null;
  surprise: SurpriseRow | null;
  allround: AllrounderRow | null;
  byK: KBandRow[];
  bidDist: { bid: number; n: number; hits: number }[];
  ranks: PlayerRankItem[];
  records: PersonalRecord[];
  achievements: Achievement[];
}

export const K_BAND_LABEL = ['1–3', '4–6', '7–10', '11–15', '16–20'];

/* ------------------------------------------------------------ Elo */

export function eloSummary(res: EloResult, id: string, start: number, eligible: (pid: string) => boolean = () => true, at = Date.now()): EloSummary | null {
  const history = res.history.get(id);
  if (!history?.length) return null;
  const now = res.ratings.get(id) ?? start;
  const others = [...res.ratings.entries()].filter(([pid]) => pid === id || (res.history.get(pid)?.length && eligible(pid)));
  const st = standing(res, id, at);
  return {
    now,
    peak: Math.max(start, ...history.map((h) => h.after)),
    low: Math.min(start, ...history.map((h) => h.after)),
    games: history.length,
    rank: 1 + others.filter(([pid, r]) => pid !== id && r > now).length,
    of: others.length,
    rd: st.rd,
    provisional: st.provisional,
    history,
  };
}

/* ----------------------------------------------------- Fakten je Spieler */

interface Ref {
  gameId: string;
  t: number;
}
const better = (cur: { v: number; ref: Ref } | null, v: number, ref: Ref) => (!cur || v > cur.v ? { v, ref } : cur);

interface Facts {
  games: number;
  wizGames: number;
  canGames: number;
  winsW: number;
  winsC: number;
  firstWin: Ref | null;
  firstWinW: Ref | null;
  firstWinC: Ref | null;
  winSeq: boolean[];
  winSeqRefs: Ref[];
  eloPeak: number;
  eloPeakRef: Ref | null;
  giantKill: { v: number; ref: Ref } | null;
  comebackW: { v: number; ref: Ref } | null;
  comebackC: { v: number; ref: Ref } | null;
  perfect: { v: number; ref: Ref } | null;
  hitStreak: { v: number; ref: Ref } | null;
  bigBid: { v: number; ref: Ref } | null;
  zeroHits: number;
  zeroRef: Ref | null;
  wire: Ref | null;
  rounds: number;
  hits: number;
  pureHand: { v: number; ref: Ref } | null;
  concealed: number;
  concealedRef: Ref | null;
  fourRed: number;
  fourRedRef: Ref | null;
  bestHand: { v: number; ref: Ref } | null;
  wizHigh: { v: number; ref: Ref } | null;
  canHigh: { v: number; ref: Ref } | null;
  bestRound: { v: number; ref: Ref; sub: string } | null;
  /** meiste (allein) gewonnene Spielphasen in einer Partie */
  phaseWins: { v: number; ref: Ref } | null;
  /** nach dem Midgame Letzter und trotzdem gewonnen */
  lastToFirst: Ref | null;
  bestLate: { v: number; ref: Ref; sub: string } | null;
}

const newFacts = (): Facts => ({
  games: 0,
  wizGames: 0,
  canGames: 0,
  winsW: 0,
  winsC: 0,
  firstWin: null,
  firstWinW: null,
  firstWinC: null,
  winSeq: [],
  winSeqRefs: [],
  eloPeak: 0,
  eloPeakRef: null,
  giantKill: null,
  comebackW: null,
  comebackC: null,
  perfect: null,
  hitStreak: null,
  bigBid: null,
  zeroHits: 0,
  zeroRef: null,
  wire: null,
  rounds: 0,
  hits: 0,
  pureHand: null,
  concealed: 0,
  concealedRef: null,
  fourRed: 0,
  fourRedRef: null,
  bestHand: null,
  wizHigh: null,
  canHigh: null,
  bestRound: null,
  phaseWins: null,
  lastToFirst: null,
  bestLate: null,
});

/** Schwellen der Erfolge (zentral, damit Text und Logik übereinstimmen). */
export const ACH = {
  regular: 10,
  veteran: 50,
  dynasty: 5,
  marathon: 5,
  elite: 1700,
  giantGap: 150,
  comebackW: 120,
  comebackC: 2000,
  perfectMinRounds: 6,
  sniper: 8,
  bigBid: 8,
  zeroHero: 30,
  oracleRate: 70,
  oracleRounds: 50,
  pure: 3,
  monsterHand: 3000,
} as const;

function collectFacts(prep: Prepared, set: { wizard: readonly WizEntry[]; canasta: readonly CanEntry[] }): Map<string, Facts> {
  const facts = new Map<string, Facts>();
  const F = (id: string) => {
    let f = facts.get(id);
    if (!f) {
      f = newFacts();
      facts.set(id, f);
    }
    return f;
  };
  type Ev = { t: number; gameId: string; id: string; win: boolean };
  const seq: Ev[] = [];

  for (const e of set.wizard) {
    const { g, d } = e;
    const ref: Ref = { gameId: g.id, t: e.t };
    const R = d.rounds.length;
    const pg = prep.eloWizard.perGame.get(g.id);
    const phases = completePhases(d, plannedRounds(g));
    const afterMid = phases ? d.rounds[phases[1]!.to - 1]!.cumulative : null;
    g.seats.forEach((pid, s) => {
      const f = F(pid);
      f.games++;
      f.wizGames++;
      const won = d.winShares[s]! > 0;
      if (phases && afterMid) {
        f.phaseWins = better(f.phaseWins, phases.filter((p) => p.shares[s] === 1).length, ref);
        const low = Math.min(...afterMid);
        if (won && d.n >= 3 && afterMid[s] === low && maxOf(afterMid) > low) f.lastToFirst = f.lastToFirst ?? ref;
        const late = phases[2]!;
        if (!f.bestLate || late.points[s]! > f.bestLate.v) f.bestLate = { v: late.points[s]!, ref, sub: phaseSub(late, s) };
      }
      if (won) {
        f.winsW++;
        if (!f.firstWin || e.t < f.firstWin.t) f.firstWin = ref;
        if (!f.firstWinW || e.t < f.firstWinW.t) f.firstWinW = ref;
      }
      seq.push({ t: e.t, gameId: g.id, id: pid, win: won });
      f.wizHigh = better(f.wizHigh, d.totals[s]!, ref);
      const hitsArr = d.rounds.map((rd) => rd.hits[s]!);
      const hitN = hitsArr.filter(Boolean).length;
      f.rounds += R;
      f.hits += hitN;
      if (R >= ACH.perfectMinRounds) f.perfect = better(f.perfect, hitN / R, ref);
      f.hitStreak = better(f.hitStreak, longestRun(hitsArr), ref);
      d.rounds.forEach((rd, r) => {
        if (rd.hits[s]) {
          f.bigBid = better(f.bigBid, rd.bids[s]!, ref);
          if (rd.bids[s] === 0) {
            f.zeroHits++;
            if (f.zeroHits === ACH.zeroHero) f.zeroRef = ref;
          }
        }
        const pts = rd.points[s]!;
        if (!f.bestRound || pts > f.bestRound.v) f.bestRound = { v: pts, ref, sub: `Runde ${r + 1} · ${rd.bids[s]} angesagt, ${rd.tricks[s]} gemacht` };
      });
      if (won) {
        const def = maxDeficit(d.series, s);
        f.comebackW = better(f.comebackW, def, ref);
        if (R >= 4 && d.rounds.every((rd) => rd.cumulative[s]! >= maxOf(rd.cumulative))) f.wire = f.wire ?? ref;
        if (pg) {
          const own = pg.get(pid)?.before ?? prep.eloStart;
          const top = Math.max(...g.seats.filter((x) => x !== pid).map((x) => pg.get(x)?.before ?? prep.eloStart));
          if (top - own > 0) f.giantKill = better(f.giantKill, top - own, ref);
        }
      }
    });
  }

  for (const e of set.canasta) {
    const { g, d } = e;
    const ref: Ref = { gameId: g.id, t: e.t };
    const pg = prep.eloCanasta.perGame.get(g.id);
    const sideR = g.config.sides.map((side) => mean(side.map((p) => pg?.get(p)?.before ?? prep.eloStart), prep.eloStart));
    g.config.sides.forEach((side, si) => {
      const won = d.winShares[si]! > 0;
      for (const pid of side) {
        const f = F(pid);
        f.games++;
        f.canGames++;
        if (won) {
          f.winsC++;
          if (!f.firstWin || e.t < f.firstWin.t) f.firstWin = ref;
          if (!f.firstWinC || e.t < f.firstWinC.t) f.firstWinC = ref;
          f.comebackC = better(f.comebackC, maxDeficit(d.series, si), ref);
          const top = Math.max(...sideR.filter((_, j) => j !== si));
          if (top - sideR[si]! > 0) f.giantKill = better(f.giantKill, top - sideR[si]!, ref);
        }
        seq.push({ t: e.t, gameId: g.id, id: pid, win: won });
        f.canHigh = better(f.canHigh, d.totals[si]!, ref);
        for (const h of d.hands) {
          f.bestHand = better(f.bestHand, h.scores[si]!, ref);
          const det = h.detail?.[si];
          if (h.isDetailed && det) {
            f.pureHand = better(f.pureHand, det.pure, ref);
            if (det.out === 'concealed') {
              f.concealed++;
              f.concealedRef = f.concealedRef ?? ref;
            }
            if (det.redThrees >= 4) {
              f.fourRed++;
              f.fourRedRef = f.fourRedRef ?? ref;
            }
          }
        }
      }
    });
  }

  seq.sort((a, b) => a.t - b.t || a.gameId.localeCompare(b.gameId));
  for (const ev of seq) {
    const f = F(ev.id);
    f.winSeq.push(ev.win);
    f.winSeqRefs.push({ gameId: ev.gameId, t: ev.t });
  }
  for (const [pid, f] of facts) {
    for (const res of [prep.eloWizard, prep.eloCanasta, prep.eloCombo]) {
      for (const h of res.history.get(pid) ?? []) {
        if (h.after > f.eloPeak) {
          f.eloPeak = h.after;
          f.eloPeakRef = { gameId: h.gameId, t: h.t };
        }
      }
    }
  }
  return facts;
}

/** Ref der Partie, in der eine Serie erstmals die Länge len erreichte. */
function streakReachedAt(seq: readonly boolean[], refs: readonly Ref[], len: number): Ref | null {
  let run = 0;
  for (let i = 0; i < seq.length; i++) {
    run = seq[i] ? run + 1 : 0;
    if (run >= len) return refs[i] ?? null;
  }
  return null;
}

/* ------------------------------------------------------------- Erfolge */

interface AchDef {
  key: string;
  title: string;
  desc: string;
  icon: AchIcon;
  type: Achievement['type'];
  eval(f: Facts, ctx: { titles: number; maxGamesNight: number; titleRef: Ref | null; marathonRef: Ref | null }): { progress: number; text: string; ref: Ref | null; unlocked: boolean };
}

const frac = (cur: number, target: number) => Math.max(0, Math.min(1, safeDiv(cur, target)));
const count = (cur: number, target: number, ref: Ref | null) => ({ progress: frac(cur, target), text: `${deNum(Math.min(cur, target))}/${deNum(target)}`, ref: cur >= target ? ref : null, unlocked: cur >= target });

export const ACHIEVEMENTS: AchDef[] = [
  { key: 'first-win', title: 'Erster Sieg', desc: 'Gewinne eine Partie – Wizard oder Canasta.', icon: 'trophy', type: 'cross', eval: (f) => count(f.firstWin ? 1 : 0, 1, f.firstWin) },
  { key: 'hattrick', title: 'Hattrick', desc: 'Drei Siege in Folge, spielübergreifend.', icon: 'flame', type: 'cross', eval: (f) => count(longestRun(f.winSeq), 3, streakReachedAt(f.winSeq, f.winSeqRefs, 3)) },
  { key: 'regular', title: 'Stammgast', desc: `${ACH.regular} Partien gespielt.`, icon: 'users', type: 'cross', eval: (f) => count(f.games, ACH.regular, f.winSeqRefs[ACH.regular - 1] ?? null) },
  { key: 'veteran', title: 'Veteran', desc: `${ACH.veteran} Partien gespielt.`, icon: 'medal', type: 'cross', eval: (f) => count(f.games, ACH.veteran, f.winSeqRefs[ACH.veteran - 1] ?? null) },
  {
    key: 'allrounder',
    title: 'Allrounder',
    desc: 'Mindestens ein Sieg in Wizard und einer in Canasta.',
    icon: 'spark',
    type: 'cross',
    eval: (f) => count((f.winsW > 0 ? 1 : 0) + (f.winsC > 0 ? 1 : 0), 2, f.firstWinW && f.firstWinC ? (f.firstWinW.t >= f.firstWinC.t ? f.firstWinW : f.firstWinC) : null),
  },
  { key: 'night-champ', title: 'Abend-Champion', desc: 'Gewinne die Liga-Wertung eines Spielabends (ab 2 Partien).', icon: 'moon', type: 'cross', eval: (_f, c) => count(c.titles, 1, c.titleRef) },
  { key: 'dynasty', title: 'Dynastie', desc: `${ACH.dynasty} Abend-Titel.`, icon: 'crown', type: 'cross', eval: (_f, c) => count(c.titles, ACH.dynasty, null) },
  { key: 'marathon', title: 'Marathon', desc: `${ACH.marathon} Partien an einem einzigen Abend.`, icon: 'rocket', type: 'cross', eval: (_f, c) => count(c.maxGamesNight, ACH.marathon, c.marathonRef) },
  {
    key: 'elite',
    title: 'Elite',
    desc: `Elo-Peak von ${ACH.elite} oder mehr (Wizard, Canasta oder Combo).`,
    icon: 'star',
    type: 'cross',
    eval: (f) => ({
      progress: frac(f.eloPeak - 1500, ACH.elite - 1500),
      text: f.eloPeak > 0 ? `Peak ${Math.round(f.eloPeak)}` : 'noch kein Elo',
      ref: f.eloPeak >= ACH.elite ? f.eloPeakRef : null,
      unlocked: f.eloPeak >= ACH.elite,
    }),
  },
  {
    key: 'giant-killer',
    title: 'Favoritenschreck',
    desc: `Gewinne gegen einen Gegner (bzw. eine Partei) mit mindestens ${ACH.giantGap} Elo mehr.`,
    icon: 'shield',
    type: 'cross',
    eval: (f) => ({
      progress: frac(f.giantKill?.v ?? 0, ACH.giantGap),
      text: f.giantKill ? `bester Sieg: ${deNum(f.giantKill.v)} Elo Rückstand` : 'noch kein Sieg als Außenseiter',
      ref: f.giantKill && f.giantKill.v >= ACH.giantGap ? f.giantKill.ref : null,
      unlocked: (f.giantKill?.v ?? 0) >= ACH.giantGap,
    }),
  },
  {
    key: 'comeback',
    title: 'Comeback-Kid',
    desc: `Gewinne nach mindestens ${ACH.comebackW} Punkten Rückstand (Wizard) bzw. ${deNum(ACH.comebackC)} (Canasta).`,
    icon: 'bolt',
    type: 'cross',
    eval: (f) => {
      const pw = frac(f.comebackW?.v ?? 0, ACH.comebackW);
      const pc = frac(f.comebackC?.v ?? 0, ACH.comebackC);
      const ok = pw >= 1 ? f.comebackW!.ref : pc >= 1 ? f.comebackC!.ref : null;
      return { progress: Math.max(pw, pc), text: `Rekord: ${deNum(f.comebackW?.v ?? 0)} W · ${deNum(f.comebackC?.v ?? 0)} C`, ref: ok, unlocked: ok !== null };
    },
  },
  {
    key: 'perfect',
    title: 'Perfekte Partie',
    desc: `Triff in einer Wizard-Partie (mind. ${ACH.perfectMinRounds} Runden) jede einzelne Ansage.`,
    icon: 'gem',
    type: 'wizard',
    eval: (f) => ({
      progress: f.perfect?.v ?? 0,
      text: f.perfect ? `beste Partie: ${deNum(f.perfect.v * 100)} % getroffen` : 'noch keine Wizard-Partie',
      ref: f.perfect && f.perfect.v >= 1 ? f.perfect.ref : null,
      unlocked: (f.perfect?.v ?? 0) >= 1,
    }),
  },
  { key: 'sniper', title: 'Scharfschütze', desc: `${ACH.sniper} Treffer in Folge innerhalb einer Wizard-Partie.`, icon: 'target', type: 'wizard', eval: (f) => count(f.hitStreak?.v ?? 0, ACH.sniper, f.hitStreak?.ref ?? null) },
  { key: 'big-bid', title: 'Großer Wurf', desc: `Triff eine Ansage von ${ACH.bigBid} oder mehr Stichen.`, icon: 'wand', type: 'wizard', eval: (f) => count(f.bigBid?.v ?? 0, ACH.bigBid, f.bigBid?.ref ?? null) },
  { key: 'zero-hero', title: 'Null-Nummer', desc: `${ACH.zeroHero} erfolgreiche 0-Ansagen.`, icon: 'zero', type: 'wizard', eval: (f) => count(f.zeroHits, ACH.zeroHero, f.zeroRef) },
  { key: 'sweep', title: 'Durchmarsch', desc: 'Hole in einer Wizard-Partie allein die meisten Punkte im Early-, im Mid- und im Lategame.', icon: 'crown', type: 'wizard', eval: (f) => count(f.phaseWins?.v ?? 0, 3, f.phaseWins?.ref ?? null) },
  { key: 'late-turn', title: 'Endspurt', desc: 'Gewinne eine Wizard-Partie (ab 3 Spielern), in der du nach dem Midgame Letzter warst.', icon: 'rocket', type: 'wizard', eval: (f) => count(f.lastToFirst ? 1 : 0, 1, f.lastToFirst) },
  { key: 'wire', title: 'Start-Ziel-Sieg', desc: 'Wizard: nach jeder Runde (mit-)führend und am Ende gewonnen (mind. 4 Runden).', icon: 'flag', type: 'wizard', eval: (f) => count(f.wire ? 1 : 0, 1, f.wire) },
  {
    key: 'oracle',
    title: 'Orakel',
    desc: `Hit-Rate von mindestens ${ACH.oracleRate} % über mindestens ${ACH.oracleRounds} Wizard-Runden.`,
    icon: 'eye',
    type: 'wizard',
    eval: (f) => {
      const rate = pct(f.hits, f.rounds);
      const ok = f.rounds >= ACH.oracleRounds && rate >= ACH.oracleRate;
      return { progress: Math.min(frac(f.rounds, ACH.oracleRounds), frac(rate, ACH.oracleRate)), text: `${deNum(rate)} % in ${deNum(f.rounds)} Runden`, ref: null, unlocked: ok };
    },
  },
  { key: 'pure', title: 'Reinheitsgebot', desc: `${ACH.pure} reine Canastas in einer einzigen Hand.`, icon: 'gem', type: 'canasta', eval: (f) => count(f.pureHand?.v ?? 0, ACH.pure, f.pureHand?.ref ?? null) },
  { key: 'concealed', title: 'Aus dem Nichts', desc: 'Verdeckt ausmachen (alles auf einmal aus der Hand).', icon: 'spark', type: 'canasta', eval: (f) => count(f.concealed, 1, f.concealedRef) },
  { key: 'red-four', title: 'Vier Rote', desc: 'Alle vier Roten Dreien in einer Hand.', icon: 'cards', type: 'canasta', eval: (f) => count(f.fourRed, 1, f.fourRedRef) },
  {
    key: 'monster-hand',
    title: 'Monsterhand',
    desc: `Eine Canasta-Hand mit mindestens ${deNum(ACH.monsterHand)} Punkten.`,
    icon: 'rocket',
    type: 'canasta',
    eval: (f) => ({
      progress: frac(f.bestHand?.v ?? 0, ACH.monsterHand),
      text: f.bestHand ? `beste Hand: ${deNum(f.bestHand.v)}` : 'noch keine Canasta-Hand',
      ref: (f.bestHand?.v ?? 0) >= ACH.monsterHand ? f.bestHand!.ref : null,
      unlocked: (f.bestHand?.v ?? 0) >= ACH.monsterHand,
    }),
  },
];

export function groupAchievements(prep: Prepared, bundle: AnalyticsBundle, extras: CrossExtras): Map<string, Achievement[]> {
  const facts = collectFacts(prep, bundle.set);
  const nightRow = new Map(extras.nightRows.map((r) => [r.playerId, r]));
  const firstTitle = new Map<string, Ref>();
  const marathon = new Map<string, Ref>();
  for (const n of [...extras.nights].sort((a, b) => a.t0 - b.t0)) {
    for (const c of n.champions) if (!firstTitle.has(c)) firstTitle.set(c, { gameId: n.games[n.games.length - 1]!.gameId, t: n.t1 });
    for (const s of n.standings) if (s.games >= ACH.marathon && !marathon.has(s.playerId)) marathon.set(s.playerId, { gameId: n.games[n.games.length - 1]!.gameId, t: n.t1 });
  }
  const out = new Map<string, Achievement[]>();
  for (const [pid, f] of facts) {
    const nr = nightRow.get(pid);
    const ctx = { titles: nr?.titles ?? 0, maxGamesNight: nr?.mostGames ?? 0, titleRef: firstTitle.get(pid) ?? null, marathonRef: marathon.get(pid) ?? null };
    out.set(
      pid,
      ACHIEVEMENTS.map((def) => {
        const r = def.eval(f, ctx);
        return { key: def.key, title: def.title, desc: def.desc, icon: def.icon, type: def.type, unlocked: r.unlocked, progress: r.unlocked ? 1 : Math.min(0.999, r.progress), progressText: r.text, gameId: r.ref?.gameId ?? null, t: r.ref?.t ?? null, rarity: 0 };
      }),
    );
  }
  const total = out.size;
  for (const def of ACHIEVEMENTS) {
    const have = [...out.values()].filter((list) => list.find((a) => a.key === def.key)?.unlocked).length;
    for (const list of out.values()) {
      const a = list.find((x) => x.key === def.key);
      if (a) a.rarity = pct(have, total);
    }
  }
  return out;
}

/* -------------------------------------------------------------- Profil */

export function playerProfile(prep: Prepared, bundle: AnalyticsBundle, extras: CrossExtras, playerId: string, bayesM: number, achievements?: Map<string, Achievement[]>): PlayerProfile | null {
  const parts = bundle.parts.filter((p) => p.playerId === playerId);
  const wizById = new Map(bundle.set.wizard.map((e) => [e.g.id, e]));
  const canById = new Map(bundle.set.canasta.map((e) => [e.g.id, e]));

  const games: ProfileGame[] = [];
  for (const p of parts) {
    if (p.type === 'wizard') {
      const e = wizById.get(p.gameId);
      if (!e) continue;
      const s = p.side;
      const places = competitionPlaces(e.d.totals);
      const elo = prep.eloWizard.perGame.get(e.g.id)?.get(playerId);
      const combo = prep.eloCombo.perGame.get(e.g.id)?.get(playerId);
      const wpa = prep.wpaWizard(e).reduce((acc, row) => acc + (row[s] ?? 0), 0);
      const hits = e.d.rounds.filter((rd) => rd.hits[s]).length;
      games.push({
        gameId: e.g.id,
        type: 'wizard',
        t: e.t,
        place: places[s]!,
        sides: e.d.n,
        score: e.d.totals[s]!,
        best: maxOf(e.d.totals),
        win: p.win,
        placement: p.placement,
        eloBefore: elo?.before ?? null,
        eloAfter: elo?.after ?? null,
        eloDelta: elo?.delta ?? null,
        comboAfter: combo?.after ?? null,
        comboDelta: combo?.delta ?? null,
        nightKey: extras.nightOfGame.get(e.g.id) ?? null,
        partners: [],
        opponents: e.g.seats.filter((x) => x !== playerId),
        wpa,
        detail: `${hits}/${e.d.rounds.length} Ansagen getroffen`,
      });
    } else {
      const e = canById.get(p.gameId);
      if (!e) continue;
      const si = p.side;
      const places = competitionPlaces(e.d.totals);
      const elo = prep.eloCanasta.perGame.get(e.g.id)?.get(playerId);
      const combo = prep.eloCombo.perGame.get(e.g.id)?.get(playerId);
      const wpa = prep.wpaCanasta(e).reduce((acc, row) => acc + (row[si] ?? 0), 0);
      const pure = e.d.hands.reduce((acc, h) => acc + (h.isDetailed && h.detail ? (h.detail[si]?.pure ?? 0) : 0), 0);
      const detailed = e.d.hands.some((h) => h.isDetailed);
      games.push({
        gameId: e.g.id,
        type: 'canasta',
        t: e.t,
        place: places[si]!,
        sides: e.d.sides,
        score: e.d.totals[si]!,
        best: maxOf(e.d.totals),
        win: p.win,
        placement: p.placement,
        eloBefore: elo?.before ?? null,
        eloAfter: elo?.after ?? null,
        eloDelta: elo?.delta ?? null,
        comboAfter: combo?.after ?? null,
        comboDelta: combo?.delta ?? null,
        nightKey: extras.nightOfGame.get(e.g.id) ?? null,
        partners: (e.g.config.sides[si] ?? []).filter((x) => x !== playerId),
        opponents: e.g.config.sides.filter((_, j) => j !== si).flat(),
        wpa,
        detail: `${e.d.hands.length} ${e.d.hands.length === 1 ? 'Hand' : 'Hände'}${detailed ? ` · ${pure} reine Canasta${pure === 1 ? '' : 's'}` : ''}`,
      });
    }
  }
  if (!games.length && !prep.players.has(playerId)) return null;

  const n = games.length;
  const wins = games.reduce((a, g) => a + g.win, 0);
  const placement = mean(games.map((g) => g.placement));
  const groupPlacement = mean(bundle.parts.map((p) => p.placement), 50);
  const podiums = games.filter((g) => isPodium(g.place, g.sides)).length;
  const maxSides = Math.max(2, ...games.map((g) => g.sides));
  const placeDist = Array.from({ length: maxSides }, (_, i) => {
    const place = i + 1;
    const at = games.filter((g) => g.place === place);
    return { place, total: at.length, wizard: at.filter((g) => g.type === 'wizard').length, canasta: at.filter((g) => g.type === 'canasta').length };
  });

  // Elo
  const active = (pid: string) => !prep.players.get(pid)?.archived;
  const eloW = eloSummary(prep.eloWizard, playerId, prep.eloStart, active, bundle.now);
  const eloC = eloSummary(prep.eloCanasta, playerId, prep.eloStart, active, bundle.now);
  const eloX = eloSummary(prep.eloCombo, playerId, prep.eloStart, active, bundle.now);

  // Timeline (spielübergreifend, x = n-te Partie) inkl. Unsicherheit σ nach der Partie
  const form = bundle.form.find((f) => f.playerId === playerId) ?? null;
  let lastW: number | null = null;
  let lastC: number | null = null;
  let lastX: number | null = null;
  let rdW: number | null = null;
  let rdC: number | null = null;
  let rdX: number | null = null;
  const timeline = games.map((g, i) => {
    const res = g.type === 'wizard' ? prep.eloWizard : prep.eloCanasta;
    const own = res.perGame.get(g.gameId)?.get(playerId);
    const cx = prep.eloCombo.perGame.get(g.gameId)?.get(playerId);
    if (own && g.type === 'wizard') [lastW, rdW] = [own.after, own.rdAfter];
    if (own && g.type === 'canasta') [lastC, rdC] = [own.after, own.rdAfter];
    if (cx) [lastX, rdX] = [cx.after, cx.rdAfter];
    return { idx: i + 1, t: g.t, gameId: g.gameId, type: g.type, wiz: lastW, can: lastC, combo: lastX, wizRd: rdW, canRd: rdC, comboRd: rdX, placement: g.placement };
  });

  // Gegner & Partner
  const opponents = [...bundle.h2h.values()]
    .filter((c) => c.a === playerId && c.n > 0)
    .map((cell) => ({ id: cell.b, cell }))
    .sort((a, b) => b.cell.n - a.cell.n || b.cell.balance - a.cell.balance);
  const qual = opponents.filter((o) => o.cell.n >= 3);
  const nem = [...qual].sort((a, b) => a.cell.balance - b.cell.balance || b.cell.n - a.cell.n)[0];
  const fav = [...qual].sort((a, b) => b.cell.balance - a.cell.balance || b.cell.n - a.cell.n)[0];
  const partners: PartnerRow[] = bundle.canasta.duos
    .filter((d) => d.a === playerId || d.b === playerId)
    .map((d) => ({ id: d.a === playerId ? d.b : d.a, games: d.games, wins: d.wins, winRate: d.winRate, hands: d.hands, avgPerHand: d.avgPerHand, lift: d.lift }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  // Serien
  const seq = games.map((g) => g.win > 0);
  let curKind: 'W' | 'L' | null = null;
  let curLen = 0;
  for (let i = seq.length - 1; i >= 0; i--) {
    const k = seq[i] ? 'W' : 'L';
    if (curKind === null) curKind = k;
    if (k !== curKind) break;
    curLen++;
  }

  // Wizard nach Kartenzahl & Ansage-Verteilung
  const band = K_BAND_LABEL.map((label, b) => ({ band: b, label, n: 0, hits: 0, gn: 0, gh: 0 }));
  const bids = new Map<number, { n: number; hits: number }>();
  for (const e of bundle.set.wizard) {
    const s = e.g.seats.indexOf(playerId);
    for (const rd of e.d.rounds) {
      const b = band[kBand(rd.k)]!;
      for (let x = 0; x < rd.hits.length; x++) {
        b.gn++;
        if (rd.hits[x]) b.gh++;
      }
      if (s < 0) continue;
      b.n++;
      if (rd.hits[s]) b.hits++;
      const bd = bids.get(rd.bids[s]!) ?? { n: 0, hits: 0 };
      bd.n++;
      if (rd.hits[s]) bd.hits++;
      bids.set(rd.bids[s]!, bd);
    }
  }
  const byK: KBandRow[] = band.filter((b) => b.gn > 0).map((b) => ({ band: b.band, label: b.label, n: b.n, hits: b.hits, rate: pct(b.hits, b.n), groupRate: pct(b.gh, b.gn), groupN: b.gn }));
  const maxBid = Math.max(-1, ...bids.keys());
  const bidDist = Array.from({ length: maxBid + 1 }, (_, bid) => ({ bid, n: bids.get(bid)?.n ?? 0, hits: bids.get(bid)?.hits ?? 0 }));

  // Gruppen-Ränge
  const ranks: PlayerRankItem[] = [];
  const rankOf = (key: PlayerRankItem['key'], label: string, values: Map<string, number>) => {
    const v = values.get(playerId);
    if (v === undefined || values.size < 2) return;
    if (key === 'titles' && v <= 0) return;
    ranks.push({ key, label, rank: 1 + [...values.values()].filter((x) => x > v + 1e-9).length, of: values.size, value: v });
  };
  const byPlayer = new Map<string, { n: number; pl: number; w: number }>();
  for (const p of bundle.parts) {
    const a = byPlayer.get(p.playerId) ?? { n: 0, pl: 0, w: 0 };
    a.n++;
    a.pl += p.placement;
    a.w += p.win;
    byPlayer.set(p.playerId, a);
  }
  const minGames = 3;
  rankOf('placement', 'Ø Platz-Score', new Map([...byPlayer].filter(([, a]) => a.n >= minGames).map(([id, a]) => [id, a.pl / a.n])));
  rankOf('winRate', 'Winrate', new Map([...byPlayer].filter(([, a]) => a.n >= minGames).map(([id, a]) => [id, (a.w / a.n) * 100])));
  if (eloW) rankOf('eloW', 'Wizard-Elo', new Map([...prep.eloWizard.ratings].filter(([id]) => id === playerId || active(id))));
  if (eloC) rankOf('eloC', 'Canasta-Elo', new Map([...prep.eloCanasta.ratings].filter(([id]) => id === playerId || active(id))));
  if (eloX && eloW && eloC) rankOf('eloX', 'Combo-Elo', new Map([...prep.eloCombo.ratings].filter(([id]) => id === playerId || active(id))));
  rankOf('hit', 'Hit-Rate', new Map(bundle.wizard.players.filter((p) => p.rounds >= 30).map((p) => [p.playerId, p.hit.rate])));
  rankOf('wpa', 'WPA / Partie', new Map(bundle.wizard.players.filter((p) => p.games >= minGames).map((p) => [p.playerId, p.wpa.perGame])));
  rankOf('pph', 'Pkt. / Hand', new Map(bundle.canasta.players.filter((p) => p.hands >= 20).map((p) => [p.playerId, p.avgPerHand])));
  rankOf('titles', 'Abend-Titel', new Map(extras.nightRows.filter((r) => r.nights > 0).map((r) => [r.playerId, r.titles])));
  ranks.sort((a, b) => a.rank / a.of - b.rank / b.of || a.rank - b.rank);

  // Persönliche Rekorde
  const facts = collectFacts(prep, bundle.set).get(playerId) ?? newFacts();
  const wizStats = bundle.wizard.players.find((p) => p.playerId === playerId) ?? null;
  const canStats = bundle.canasta.players.find((p) => p.playerId === playerId) ?? null;
  const records: PersonalRecord[] = [];
  const rec = (key: string, label: string, type: PersonalRecord['type'], x: { v: number; ref: Ref } | null, display: (v: number) => string, sub?: string) => {
    if (x) records.push({ key, label, type, value: x.v, display: display(x.v), sub, gameId: x.ref.gameId, t: x.ref.t });
  };
  rec('wiz-high', 'Höchster Wizard-Endstand', 'wizard', facts.wizHigh, (v) => deNum(v));
  if (facts.bestRound) records.push({ key: 'wiz-round', label: 'Beste Wizard-Runde', type: 'wizard', value: facts.bestRound.v, display: `${facts.bestRound.v > 0 ? '+' : ''}${deNum(facts.bestRound.v)}`, sub: facts.bestRound.sub, gameId: facts.bestRound.ref.gameId, t: facts.bestRound.ref.t });
  if (facts.bestLate && facts.bestLate.v > 0) records.push({ key: 'wiz-late', label: 'Bestes Lategame', type: 'wizard', value: facts.bestLate.v, display: `+${deNum(facts.bestLate.v)}`, sub: facts.bestLate.sub, gameId: facts.bestLate.ref.gameId, t: facts.bestLate.ref.t });
  rec('wiz-streak', 'Längste Treffer-Serie', 'wizard', facts.hitStreak && facts.hitStreak.v > 0 ? facts.hitStreak : null, (v) => nOf(v, 'Runde', 'Runden'));
  if (wizStats?.wpa.best && wizStats.wpa.best.value > 0) {
    const b = wizStats.wpa.best;
    const e = wizById.get(b.gameId);
    records.push({ key: 'wiz-swing', label: 'Größter Sieg-Chancen-Sprung', type: 'wizard', value: b.value, display: `+${deNum(b.value * 100)} pp`, sub: `Runde ${b.round + 1}`, gameId: b.gameId, t: e?.t ?? null });
  }
  rec('wiz-comeback', 'Größtes Wizard-Comeback', 'wizard', facts.comebackW && facts.comebackW.v > 0 ? facts.comebackW : null, (v) => `${deNum(v)} Pkt. Rückstand`);
  rec('can-high', 'Höchster Canasta-Endstand', 'canasta', facts.canHigh, (v) => deNum(v));
  rec('can-hand', 'Beste Canasta-Hand', 'canasta', facts.bestHand, (v) => deNum(v));
  rec('can-comeback', 'Größtes Canasta-Comeback', 'canasta', facts.comebackC && facts.comebackC.v > 0 ? facts.comebackC : null, (v) => `${deNum(v)} Pkt. Rückstand`);
  const lw = longestRun(seq);
  if (lw > 0) {
    const at = streakReachedAt(seq, games.map((g) => ({ gameId: g.gameId, t: g.t })), lw);
    records.push({ key: 'win-streak', label: 'Längste Siegesserie', type: 'cross', value: lw, display: `${lw} ${lw === 1 ? 'Sieg' : 'Siege'}`, gameId: at?.gameId ?? null, t: at?.t ?? null });
  }
  for (const [key, label, s, type] of [
    ['elo-w', 'Elo-Peak Wizard', eloW, 'wizard'],
    ['elo-c', 'Elo-Peak Canasta', eloC, 'canasta'],
    ['elo-x', 'Elo-Peak Combo', eloX, 'cross'],
  ] as const) {
    if (!s || s.peak <= prep.eloStart) continue;
    const at = s.history.find((h) => h.after === s.peak);
    records.push({ key, label, type, value: s.peak, display: String(Math.round(s.peak)), gameId: at?.gameId ?? null, t: at?.t ?? null });
  }
  const bestNight = extras.nights
    .map((nt) => ({ nt, s: nt.standings.find((s) => s.playerId === playerId) }))
    .filter((x): x is { nt: (typeof extras.nights)[number]; s: NonNullable<typeof x.s> } => !!x.s && x.nt.games.length >= 2)
    .sort((a, b) => b.s.wins - a.s.wins || b.s.points - a.s.points)[0];
  if (bestNight && bestNight.s.wins > 0)
    records.push({ key: 'night', label: 'Bester Spielabend', type: 'cross', value: bestNight.s.wins, display: bestNight.s.wins === 1 ? '1 Sieg' : `${deNum(bestNight.s.wins, Number.isInteger(bestNight.s.wins) ? 0 : 1)} Siege`, sub: `${sessionName(bestNight.nt.label)} · ${nOf(bestNight.s.games, 'Partie', 'Partien')}`, gameId: null, t: nightDay(bestNight.nt.label, bestNight.nt.date) ? bestNight.nt.t0 : null });

  const ach = achievements ?? groupAchievements(prep, bundle, extras);

  return {
    playerId,
    games,
    record: playerRecords(bundle.set).get(playerId) ?? { canasta: null, wizard: null },
    totals: {
      games: n,
      wizard: games.filter((g) => g.type === 'wizard').length,
      canasta: games.filter((g) => g.type === 'canasta').length,
      wins,
      winRate: pct(wins, n),
      ci: wilson(wins, n),
      placement,
      adjPlacement: shrink(placement, n, groupPlacement, bayesM),
      podiums,
      podiumRate: pct(podiums, n),
      firstT: games[0]?.t ?? null,
      lastT: games[n - 1]?.t ?? null,
      nights: new Set(games.map((g) => g.nightKey ?? g.gameId)).size,
    },
    placeDist,
    wizard: wizStats,
    canasta: canStats,
    wizardGlobal: bundle.wizard.global,
    phases: bundle.wizard.phases,
    special: bundle.wizard.special.players.find((x) => x.playerId === playerId),
    canastaGlobal: bundle.canasta.global,
    elo: { wizard: eloW, canasta: eloC, combo: eloX },
    timeline,
    form,
    dna: bundle.dna.find((d) => d.playerId === playerId) ?? null,
    archetypes: bundle.archetypes.get(playerId) ?? [],
    opponents,
    nemesis: nem && nem.cell.balance < 0 ? nem : null,
    favorite: fav && fav.cell.balance > 0 ? fav : null,
    partners,
    streaks: { longestWin: lw, longestLoss: longestRun(seq.map((x) => !x)), current: curKind ? { kind: curKind, len: curLen } : null },
    momentum: extras.momentum.find((m) => m.playerId === playerId) ?? null,
    nightCurve: extras.nightCurve.find((c) => c.playerId === playerId) ?? null,
    nightRow: extras.nightRows.find((r) => r.playerId === playerId) ?? null,
    surprise: extras.forecast.surprise.find((s) => s.playerId === playerId) ?? null,
    allround: extras.allround.find((a) => a.playerId === playerId) ?? null,
    byK,
    bidDist,
    ranks,
    records,
    achievements: ach.get(playerId) ?? ACHIEVEMENTS.map((d) => ({ key: d.key, title: d.title, desc: d.desc, icon: d.icon, type: d.type, unlocked: false, progress: 0, progressText: 'noch keine Partie', gameId: null, t: null, rarity: 0 })),
  };
}
