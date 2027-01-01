import { maxOf, mean, median, percentileRank, safeDiv } from '../engine/stats';
import { count, deNum } from './format';
import type { CanastaAnalytics, CanastaPlayerStats } from './canastaAnalytics';
import { maxDeficit } from './canastaAnalytics';
import type { FilteredSet } from './filters';
import type { Prepared } from './prepare';
import type { WizardAnalytics, WizardPlayerStats } from './wizardAnalytics';
import { completePhases, plannedRounds } from './wizardPhases';
import { longestRun } from '../engine/stats';

/* ------------------------------------------------------ Teilnahmen */

export interface Participation {
  playerId: string;
  gameId: string;
  type: 'wizard' | 'canasta';
  t: number;
  side: number;
  rank: number;
  score: number;
  placement: number;
  win: number;
}

export function participations(set: FilteredSet): Participation[] {
  const out: Participation[] = [];
  for (const e of set.wizard)
    e.g.seats.forEach((p, s) =>
      out.push({ playerId: p, gameId: e.g.id, type: 'wizard', t: e.t, side: s, rank: e.d.ranks[s]!, score: e.d.totals[s]!, placement: e.d.placement[s]!, win: e.d.winShares[s]! }),
    );
  for (const e of set.canasta)
    e.g.config.sides.forEach((side, si) =>
      side.forEach((p) =>
        out.push({ playerId: p, gameId: e.g.id, type: 'canasta', t: e.t, side: si, rank: e.d.ranks[si]!, score: e.d.totals[si]!, placement: e.d.placement[si]!, win: e.d.winShares[si]! }),
      ),
    );
  return out.sort((a, b) => a.t - b.t || a.gameId.localeCompare(b.gameId));
}

/* ------------------------------------------------------------- H2H */

export interface H2HGame {
  gameId: string;
  type: 'wizard' | 'canasta';
  t: number;
  /** aus Sicht von a: 1 Sieg, 0 Remis, −1 Niederlage */
  result: 1 | 0 | -1;
  diff: number;
}

export interface H2HCell {
  a: string;
  b: string;
  n: number;
  w: number;
  t: number;
  l: number;
  /** (W − L) / n in [−1, 1] */
  balance: number;
  diffWizard: { n: number; avg: number };
  diffCanasta: { n: number; avg: number };
  streak: { kind: 'W' | 'T' | 'L' | '–'; len: number };
  games: H2HGame[];
}

export function headToHead(parts: readonly Participation[]): Map<string, H2HCell> {
  const byGame = new Map<string, Participation[]>();
  for (const p of parts) {
    const arr = byGame.get(p.gameId) ?? [];
    arr.push(p);
    byGame.set(p.gameId, arr);
  }
  const cells = new Map<string, H2HCell>();
  const cell = (a: string, b: string) => {
    const key = `${a}|${b}`;
    let c = cells.get(key);
    if (!c) {
      c = { a, b, n: 0, w: 0, t: 0, l: 0, balance: 0, diffWizard: { n: 0, avg: 0 }, diffCanasta: { n: 0, avg: 0 }, streak: { kind: '–', len: 0 }, games: [] };
      cells.set(key, c);
    }
    return c;
  };
  for (const ps of byGame.values()) {
    for (const x of ps)
      for (const y of ps) {
        if (x.playerId === y.playerId || x.side === y.side) continue; // Teamkollegen ausgeschlossen
        const c = cell(x.playerId, y.playerId);
        const result: 1 | 0 | -1 = x.rank < y.rank ? 1 : x.rank > y.rank ? -1 : 0;
        c.games.push({ gameId: x.gameId, type: x.type, t: x.t, result, diff: x.score - y.score });
      }
  }
  for (const c of cells.values()) {
    c.games.sort((p, q) => p.t - q.t);
    c.n = c.games.length;
    c.w = c.games.filter((g) => g.result === 1).length;
    c.l = c.games.filter((g) => g.result === -1).length;
    c.t = c.n - c.w - c.l;
    c.balance = safeDiv(c.w - c.l, c.n);
    const wz = c.games.filter((g) => g.type === 'wizard');
    const cn = c.games.filter((g) => g.type === 'canasta');
    c.diffWizard = { n: wz.length, avg: mean(wz.map((g) => g.diff)) };
    c.diffCanasta = { n: cn.length, avg: mean(cn.map((g) => g.diff)) };
    const last = c.games[c.games.length - 1];
    if (last) {
      let len = 0;
      for (let i = c.games.length - 1; i >= 0 && c.games[i]!.result === last.result; i--) len++;
      c.streak = { kind: last.result === 1 ? 'W' : last.result === -1 ? 'L' : 'T', len };
    }
  }
  return cells;
}

/* ------------------------------------------------------------ Form */

/** Alle starten in der Mitte: 50 = spielt genau so gut, wie die Elo erwarten lässt */
export const FORM_START = 50;
/** Jede Partie zieht die Form um diesen Anteil zu ihrer Leistung hin */
export const FORM_ALPHA = 0.25;
/** Status erst ab so vielen Partien und so viel Abstand zur Mitte (Simulation: 5–18 % Fehlalarme bei gleicher Stärke) */
export const FORM_MIN = 3;
export const FORM_DELTA = 15;

export interface FormPoint {
  /** null = Startpunkt vor der ersten Partie */
  gameId: string | null;
  t: number | null;
  /** Form nach dieser Partie (0–100) */
  value: number;
  /** Leistung in dieser Partie (0–100, 50 = wie erwartet) */
  perf: number | null;
}

export interface FormRow {
  playerId: string;
  n: number;
  /** Form jetzt */
  now: number;
  /** Abstand zur Mitte */
  delta: number;
  status: 'hot' | 'cold' | 'neutral';
  /** genug Partien für „heiß“ oder „kalt“ */
  ready: boolean;
  /** Punkt 0 ist der Start bei 50, danach ein Punkt je Partie */
  curve: FormPoint[];
}

/**
 * Leistung in einer Partie, 0–100: 50 = genau wie von der Combo-Elo erwartet. Anders als in der Elo zählt hier nur der Abstand
 * (knapp verloren ≈ 45) und die Stärke der Gegner, nicht der Platz. Ohne Elo-Eintrag bleibt es bei 50.
 */
export function performanceOf(prep: Pick<Prepared, 'eloCombo'>, p: Pick<Participation, 'gameId' | 'playerId'>): number {
  const e = prep.eloCombo.perGame.get(p.gameId)?.get(p.playerId);
  return e ? Math.max(0, Math.min(100, FORM_START + 100 * (e.score - e.exp))) : FORM_START;
}

export function formCurves(parts: readonly Participation[], perf: (p: Participation) => number): FormRow[] {
  const by = new Map<string, Participation[]>();
  for (const p of parts) {
    const arr = by.get(p.playerId) ?? [];
    arr.push(p);
    by.set(p.playerId, arr);
  }
  const rows: FormRow[] = [];
  for (const [pid, ps] of by) {
    let now = FORM_START;
    const curve: FormPoint[] = [{ gameId: null, t: null, value: now, perf: null }];
    for (const p of ps) {
      const x = perf(p);
      now += FORM_ALPHA * (x - now);
      curve.push({ gameId: p.gameId, t: p.t, value: now, perf: x });
    }
    const delta = now - FORM_START;
    const ready = ps.length >= FORM_MIN;
    rows.push({ playerId: pid, n: ps.length, now, delta, ready, status: ready && delta >= FORM_DELTA ? 'hot' : ready && delta <= -FORM_DELTA ? 'cold' : 'neutral', curve });
  }
  return rows.sort((a, b) => b.delta - a.delta);
}

/* ------------------------------------------------------------- DNA */

export const DNA_AXES = [
  { key: 'placement', label: 'Platzierung', hint: 'Ø normalisierter Platzierungs-Score (alle Spiele)' },
  { key: 'precision', label: 'Präzision', hint: 'Wizard Hit-Rate' },
  { key: 'aggression', label: 'Aggressivität', hint: 'Wizard Bid-Share-Index' },
  { key: 'consistency', label: 'Konstanz', hint: 'Inverse Wizard-Volatilität' },
  { key: 'clutch', label: 'Clutch', hint: 'Wizard Hit-Rate in den letzten 3 Runden' },
  { key: 'canasta', label: 'Canasta-Power', hint: 'Canasta Ø Punkte / Hand' },
] as const;

export interface DnaRow {
  playerId: string;
  /** Perzentile 0–100 bzw. null (keine Daten) */
  values: (number | null)[];
  raw: (number | null)[];
}

export function playerDna(parts: readonly Participation[], wiz: WizardAnalytics, can: CanastaAnalytics): DnaRow[] {
  const ids = new Set<string>(parts.map((p) => p.playerId));
  const wm = new Map(wiz.players.map((p) => [p.playerId, p]));
  const cm = new Map(can.players.map((p) => [p.playerId, p]));
  const placement = new Map<string, number>();
  for (const id of ids) placement.set(id, mean(parts.filter((p) => p.playerId === id).map((p) => p.placement)));
  const rawOf = (id: string): (number | null)[] => {
    const w = wm.get(id);
    const c = cm.get(id);
    return [
      placement.get(id) ?? null,
      w && w.rounds ? w.hit.rate : null,
      w && w.rounds ? w.aggression : null,
      w && w.rounds >= 2 ? -w.volatility : null,
      w && w.clutch.n ? w.clutch.rate : null,
      c && c.hands ? c.avgPerHand : null,
    ];
  };
  const raws = new Map([...ids].map((id) => [id, rawOf(id)]));
  const rows: DnaRow[] = [];
  for (const id of ids) {
    const raw = raws.get(id)!;
    const values = raw.map((v, ax) => {
      if (v === null) return null;
      const group = [...raws.values()].map((r) => r[ax]).filter((x): x is number => x !== null && x !== undefined);
      return percentileRank(v, group);
    });
    rows.push({ playerId: id, values, raw: raw.map((v, ax) => (v !== null && ax === 3 ? -v : v)) });
  }
  return rows;
}

/* ------------------------------------------------------ Archetypen */

export interface Archetype {
  key: string;
  title: string;
  reason: string;
  strength: number;
}

export function archetypes(w: WizardPlayerStats | undefined, c: CanastaPlayerStats | undefined, wiz: WizardAnalytics, can: CanastaAnalytics): Archetype[] {
  const out: Archetype[] = [];
  const f1 = (x: number) => deNum(x, 1);
  if (w && w.rounds >= 15) {
    if (w.aggression >= 112 && w.mse <= -0.2)
      out.push({ key: 'overbid', title: 'Aggressiver Overbidder', reason: `Bid-Share ${f1(w.aggression)} %, MSE ${deNum(w.mse, 2)}`, strength: w.aggression - 100 });
    const zeroMed = median(wiz.players.filter((p) => p.buckets.zero.n >= 8).map((p) => p.buckets.zero.rate));
    if (w.buckets.zero.n >= 8 && w.buckets.zero.rate >= 75 && w.buckets.zero.rate >= zeroMed + 8)
      out.push({ key: 'null', title: 'Null-Scharfschütze', reason: `0er-Hit-Rate ${f1(w.buckets.zero.rate)} % (n=${w.buckets.zero.n})`, strength: w.buckets.zero.rate - 60 });
    if (w.aggression <= 95 && w.hit.rate >= wiz.global.hitRate && w.volatility <= wiz.global.medianVol)
      out.push({ key: 'grinder', title: 'Konservativer Grinder', reason: `Hit-Rate ${f1(w.hit.rate)} %, Volatilität ${f1(w.volatility)}`, strength: 25 + (100 - w.aggression) });
    // Vergleiche mit sich selbst (Tilt, Geber-Fluch) werden erst zum Etikett, wenn sie über den Zufall hinausgehen
    const tiltMed = median(wiz.players.filter((p) => p.tilt.n >= 8).map((p) => p.tilt.delta));
    if (w.tilt.n >= 8 && w.tilt.delta <= Math.min(-10, -w.tilt.band) && w.tilt.delta <= tiltMed - 8)
      out.push({ key: 'tilt', title: 'Tilt-Anfällig', reason: `Hit-Rate nach Bad Beat ${f1(w.tilt.delta)} pp`, strength: -w.tilt.delta });
    if (w.tilt.n >= 8 && w.tilt.delta >= Math.max(5, w.tilt.band))
      out.push({ key: 'ice', title: 'Eiskalt', reason: `Hit-Rate nach Bad Beat +${f1(w.tilt.delta)} pp`, strength: w.tilt.delta });
    if (w.clutch.n >= 9 && w.clutch.rate - wiz.global.clutchRate >= 10)
      out.push({ key: 'clutch', title: 'Clutch-Finisher', reason: `Clutch-Hit-Rate ${f1(w.clutch.rate)} % vs. Tisch ${f1(wiz.global.clutchRate)} %`, strength: w.clutch.rate - wiz.global.clutchRate });
    const curseMed = median(wiz.players.filter((p) => p.dealerCurse.n >= 10).map((p) => p.dealerCurse.delta));
    if (w.dealerCurse.n >= 10 && w.dealerCurse.delta <= Math.min(-15, -w.dealerCurse.band) && w.dealerCurse.delta <= curseMed - 8)
      out.push({ key: 'curse', title: 'Geber-Fluch-Opfer', reason: `Δ ${f1(w.dealerCurse.delta)} pp als gesperrter Geber`, strength: -w.dealerCurse.delta / 2 });
    const raeTop = Math.max(...wiz.players.filter((p) => p.rounds >= 15).map((p) => p.rae));
    if (w.games >= 3 && w.rae > 0 && w.rae === raeTop)
      out.push({ key: 'machine', title: 'Konstanz-Maschine', reason: `Risk-Adj. Efficiency ${deNum(w.rae, 2)}`, strength: w.rae * 30 });
  }
  if (c && c.detailedHands >= 10) {
    const groupPurity = median(can.players.filter((p) => p.detailedHands >= 10).map((p) => p.purity));
    if (c.purity >= 50 && c.purity >= groupPurity + 10)
      out.push({ key: 'pure', title: 'Reinstoff-Spezialist', reason: `Purity Ratio ${f1(c.purity)} %`, strength: c.purity - 30 });
    const outMed = median(can.players.filter((p) => p.detailedHands >= 10).map((p) => p.goOutRate));
    if (c.goOutRate >= 35 && c.goOutRate >= outMed + 7) out.push({ key: 'closer', title: 'Canasta-Closer', reason: `Going-Out-Rate ${f1(c.goOutRate)} %`, strength: c.goOutRate - 20 });
    if (c.caughtHeavy.n >= 5 && c.caughtHeavy.avg >= 80)
      out.push({ key: 'heavy', title: 'Kartenhamster', reason: `Ø ${deNum(c.caughtHeavy.avg)} Pkt. Abzug beim Erwischtwerden`, strength: c.caughtHeavy.avg / 4 });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

/* ------------------------------------------------------- Rekordbuch */

export interface RecordItem {
  key: string;
  label: string;
  playerIds: string[];
  value: number;
  display: string;
  gameId: string | null;
}

export function recordBook(prep: Prepared, set: FilteredSet): RecordItem[] {
  const recs: RecordItem[] = [];
  const push = (r: RecordItem | null) => r && recs.push(r);
  // Wizard
  let hs: RecordItem | null = null;
  let streak: RecordItem | null = null;
  let swing: RecordItem | null = null;
  let comeback: RecordItem | null = null;
  let low: RecordItem | null = null;
  let late: RecordItem | null = null;
  for (const e of set.wizard) {
    const wpa = prep.wpaWizard(e);
    const last = completePhases(e.d, plannedRounds(e.g))?.[2];
    e.g.seats.forEach((pid, s) => {
      const lp = last?.points[s] ?? 0;
      if (lp > 0 && (!late || lp > late.value)) late = { key: 'wiz-late', label: 'Stärkstes Lategame', playerIds: [pid], value: lp, display: `+${deNum(lp)}`, gameId: e.g.id };
      const tot = e.d.totals[s]!;
      if (!hs || tot > hs.value) hs = { key: 'wiz-high', label: 'Höchster Wizard-Score', playerIds: [pid], value: tot, display: deNum(tot), gameId: e.g.id };
      if (!low || tot < low.value) low = { key: 'wiz-low', label: 'Tiefster Wizard-Score', playerIds: [pid], value: tot, display: deNum(tot), gameId: e.g.id };
      const st = longestRun(e.d.rounds.map((r) => r.hits[s]!));
      if (!streak || st > streak.value) streak = { key: 'wiz-streak', label: 'Längste Hit-Streak', playerIds: [pid], value: st, display: count(st, 'Runde', 'Runden'), gameId: e.g.id };
      wpa.forEach((row) => {
        const v = row[s] ?? 0;
        if (!swing || v > swing.value) swing = { key: 'wiz-wpa', label: 'Größter WPA-Swing', playerIds: [pid], value: v, display: `+${deNum(v * 100, 1)} pp`, gameId: e.g.id };
      });
      if (e.d.winShares[s]! > 0) {
        const def = maxDeficit(e.d.series, s);
        if (def > 0 && (!comeback || def > comeback.value))
          comeback = { key: 'wiz-comeback', label: 'Größtes Wizard-Comeback', playerIds: [pid], value: def, display: `${deNum(def)} Pkt. aufgeholt`, gameId: e.g.id };
      }
    });
  }
  push(hs);
  push(low);
  push(late);
  push(streak);
  push(swing);
  push(comeback);
  // Canasta
  let bigHand: RecordItem | null = null;
  let deduction: RecordItem | null = null;
  let cComeback: RecordItem | null = null;
  let cHigh: RecordItem | null = null;
  for (const e of set.canasta) {
    e.g.config.sides.forEach((side, si) => {
      const tot = e.d.totals[si]!;
      if (!cHigh || tot > cHigh.value) cHigh = { key: 'can-high', label: 'Höchster Canasta-Endstand', playerIds: side, value: tot, display: deNum(tot), gameId: e.g.id };
      e.d.hands.forEach((h) => {
        const v = h.scores[si]!;
        if (!bigHand || v > bigHand.value) bigHand = { key: 'can-hand', label: 'Größte Canasta-Hand', playerIds: side, value: v, display: deNum(v), gameId: e.g.id };
        const ded = h.detail?.[si]?.hand ?? 0;
        if (h.isDetailed && ded > 0 && (!deduction || ded > deduction.value))
          deduction = { key: 'can-ded', label: 'Heftigster Hand-Abzug', playerIds: side, value: ded, display: `−${deNum(ded)}`, gameId: e.g.id };
      });
      if (e.d.winShares[si]! > 0) {
        const def = maxDeficit(e.d.series, si);
        if (def > 0 && (!cComeback || def > cComeback.value))
          cComeback = { key: 'can-comeback', label: 'Größtes Canasta-Comeback', playerIds: side, value: def, display: `${deNum(def)} Pkt. aufgeholt`, gameId: e.g.id };
      }
    });
  }
  push(cHigh);
  push(bigHand);
  push(deduction);
  push(cComeback);
  // Elo-Peaks
  for (const [label, res, key] of [
    ['Elo-Peak Wizard', prep.eloWizard, 'elo-wiz'],
    ['Elo-Peak Canasta', prep.eloCanasta, 'elo-can'],
    ['Elo-Peak Combo', prep.eloCombo, 'elo-combo'],
  ] as const) {
    let best: RecordItem | null = null;
    for (const [pid, hist] of res.history) {
      const peak = maxOf(hist.map((h) => h.after), prep.eloStart);
      const at = hist.find((h) => h.after === peak);
      if (!best || peak > best.value) best = { key, label, playerIds: [pid], value: peak, display: String(Math.round(peak)), gameId: at?.gameId ?? null };
    }
    push(best);
  }
  return recs;
}
