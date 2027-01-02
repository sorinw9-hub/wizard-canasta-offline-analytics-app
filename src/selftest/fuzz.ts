import {
  DEFAULT_CANASTA_BONUSES,
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  type CanastaGame,
  type CanastaHand,
  type CanastaSideDetail,
  type DataSnapshot,
  type Game,
  type GameSession,
  type Player,
  type Trump,
  type WizardGame,
  type WizardRound,
} from '../domain/types';
import { computeAnalytics } from '../analytics';
import { DEFAULT_FILTERS, type Filters } from '../analytics/filters';
import { prepare, type Prepared } from '../analytics/prepare';
import { playerRecords } from '../analytics/records';
import { buildReportCard } from '../analytics/report';
import { GAME_PHASES, gamePhases, PHASE_MIN_ROUNDS, plannedRounds, wizardPhases } from '../analytics/wizardPhases';
import { wizardSpecial } from '../analytics/wizardSpecial';
import { deriveCanastaHands } from '../engine/canasta';
import { bidOrder, cardsInRound, dealerOf, forbiddenBid, maxRounds } from '../engine/wizard';
import { maxOf, rng, sum } from '../engine/stats';
import { exportCsv } from '../engine/io';
import { findBadValues, findOutOfRangePercents } from './assert';

const NOW = Date.UTC(2026, 11, 6);
const DAY = 86_400_000;

export interface FuzzCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface FuzzReport {
  wizard: number;
  canasta: number;
  checks: FuzzCheck[];
  timings: Record<string, number>;
  ok: boolean;
}

type R = () => number;
const int = (r: R, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pickOne = <T,>(r: R, xs: readonly T[]): T => xs[int(r, 0, xs.length - 1)]!;

function randomTricks(r: R, n: number, k: number): number[] {
  const t = new Array<number>(n).fill(0);
  for (let i = 0; i < k; i++) t[int(r, 0, n - 1)]!++;
  return t;
}

type WizKind = 'random' | 'allMissNegative' | 'perfectZero' | 'tieTop' | 'endedEarly' | 'customRounds' | 'singleRound' | 'emptyFinished' | 'active';
const WIZ_KINDS: WizKind[] = ['random', 'random', 'random', 'allMissNegative', 'perfectZero', 'tieTop', 'endedEarly', 'customRounds', 'singleRound', 'emptyFinished', 'active'];

export function fuzzWizardGame(r: R, id: string, pool: string[], t: number, sessionId: string | null): WizardGame {
  const kind = pickOne(r, WIZ_KINDS);
  const n = kind === 'tieTop' ? 3 : int(r, 3, 6);
  const seats = [...pool].sort(() => r() - 0.5).slice(0, n);
  const max = maxRounds(n);
  let R = max;
  if (kind === 'customRounds') R = int(r, 1, max);
  if (kind === 'singleRound' || kind === 'tieTop') R = 1;
  const config = { rounds: R, noEvenBids: r() < 0.5, blindFirstRound: r() < 0.3, trackTrump: r() < 0.5, firstDealer: int(r, 0, n - 1) };
  if (kind === 'tieTop') config.noEvenBids = false;
  const played = kind === 'endedEarly' ? int(r, 1, Math.max(1, R - 1)) : kind === 'emptyFinished' ? 0 : kind === 'active' ? int(r, 0, R - 1) : R;
  const rounds: WizardRound[] = [];
  for (let rr = 0; rr < played; rr++) {
    const k = cardsInRound(rr);
    const dealer = dealerOf(config.firstDealer, n, rr);
    let tricks = randomTricks(r, n, k);
    let bids: number[];
    if (kind === 'perfectZero') {
      // Ein Spieler nimmt alle Stiche, alle anderen sagen perfekt 0
      tricks = new Array<number>(n).fill(0);
      tricks[int(r, 0, n - 1)] = k;
      bids = [...tricks];
    } else if (kind === 'tieTop') {
      bids = new Array<number>(n).fill(0);
    } else if (kind === 'allMissNegative') {
      bids = tricks.map((x) => (x === 0 ? 1 : x - 1));
    } else {
      bids = tricks.map((x) => (r() < 0.45 ? x : int(r, 0, k)));
    }
    if (config.noEvenBids) {
      const prev = sum(bids) - bids[dealer]!;
      const f = forbiddenBid(k, prev, true);
      if (f !== null && bids[dealer] === f) bids[dealer] = f + 1 <= k ? f + 1 : f - 1;
    }
    void bidOrder;
    const trump: Trump | null = config.trackTrump ? pickOne(r, ['red', 'yellow', 'green', 'blue', 'none'] as const) : null;
    const round: WizardRound = { bids, tricks, trump };
    if (kind === 'random' || kind === 'endedEarly' || kind === 'customRounds') {
      // Bombe: ein Stich ohne Gewinner
      const winner = tricks.findIndex((t) => t > 0);
      if (r() < 0.25 && winner >= 0) round.tricks = tricks.map((t, i) => (i === winner ? t - 1 : t));
      // Wolke: Die gewertete Ansage liegt um 1 neben der ursprünglichen
      const seat = int(r, 0, n - 1);
      const c = r() < 0.5 ? 1 : -1;
      if (r() < 0.2 && bids[seat]! - c >= 0 && bids[seat]! - c <= k) round.cloud = bids.map((_, i) => (i === seat ? c : 0));
      if (r() < 0.1) round.estimated = true;
    }
    rounds.push(round);
  }
  const status = kind === 'active' ? 'active' : 'finished';
  return {
    id,
    type: 'wizard',
    schema: SCHEMA_VERSION,
    createdAt: t,
    updatedAt: t + 1000,
    finishedAt: status === 'finished' ? t + 1000 : null,
    status,
    sessionId,
    seats,
    config,
    rounds,
    draft: null,
    endedEarly: kind === 'endedEarly',
  };
}

function randomDetail(r: R, S: number): CanastaSideDetail[] {
  const outSide = r() < 0.85 ? int(r, 0, S - 1) : -1;
  let reds = 4;
  return Array.from({ length: S }, (_, i) => {
    const melded = i === outSide || r() < 0.85;
    const red = Math.min(reds, int(r, 0, 2));
    reds -= red;
    return {
      out: i === outSide ? (r() < 0.2 ? 'concealed' : 'regular') : 'none',
      pure: melded ? int(r, 0, 3) : 0,
      mixed: melded ? int(r, i === outSide ? 1 : 0, 3) : 0,
      wild: r() < 0.1 ? 1 : 0,
      redThrees: red,
      melded,
      table: melded ? int(r, 0, 120) * 5 : 0,
      hand: i === outSide ? 0 : int(r, 0, 60) * 5,
    } satisfies CanastaSideDetail;
  });
}

export function fuzzCanastaGame(r: R, id: string, pool: string[], t: number, sessionId: string | null): CanastaGame {
  const variant = int(r, 0, 9);
  const teams = variant < 4;
  const n = teams ? pickOne(r, [4, 4, 6]) : int(r, 2, 6);
  const seats = [...pool].sort(() => r() - 0.5).slice(0, n);
  const sides = teams ? (n === 4 ? [[seats[0]!, seats[2]!], [seats[1]!, seats[3]!]] : [[seats[0]!, seats[2]!, seats[4]!], [seats[1]!, seats[3]!, seats[5]!]]) : seats.map((s) => [s]);
  const target = pickOne(r, [5000, 5000, 7500, 10000, null] as const);
  const config = { mode: teams ? ('teams' as const) : ('single' as const), sides, target, bonuses: { ...DEFAULT_CANASTA_BONUSES }, wildCanastas: r() < 0.2, firstDealer: 0 };
  const S = sides.length;
  const hands: CanastaHand[] = [];
  const tieGame = variant === 9;
  const negGame = variant === 8;
  const maxHands = target === null || r() < 0.2 ? int(r, 1, 12) : 60;
  let scores = new Array<number>(S).fill(0);
  while (hands.length < maxHands && (target === null || maxOf(scores) < target)) {
    if (tieGame) {
      const v = int(r, -10, 300) * 5;
      hands.push({ isDetailed: false, detail: null, quick: new Array<number>(S).fill(v) });
      if (hands.length >= 3) break;
    } else if (negGame) {
      hands.push({ isDetailed: false, detail: null, quick: Array.from({ length: S }, () => -int(r, 0, 200) * 5) });
      if (hands.length >= 4) break;
    } else if (r() < 0.35) {
      hands.push({ isDetailed: false, detail: null, quick: Array.from({ length: S }, () => int(r, -100, 800) * 5) });
    } else {
      hands.push({ isDetailed: true, detail: randomDetail(r, S), quick: null });
    }
    const d = deriveCanastaHands(config, hands);
    scores = d[d.length - 1]!.after;
  }
  return {
    id,
    type: 'canasta',
    schema: SCHEMA_VERSION,
    createdAt: t,
    updatedAt: t + 1000,
    finishedAt: t + 1000,
    status: 'finished',
    sessionId,
    seats,
    config,
    hands,
    endedEarly: target !== null && maxOf(scores) < target,
  };
}

export function generateFuzzData(seed: number, nWiz: number, nCan: number): DataSnapshot {
  const r = rng(seed);
  const players: Player[] = Array.from({ length: 12 }, (_, i) => ({ id: `fz-p${i}`, name: `P${i}`, initials: `P${i}`, color: '#6366F1', createdAt: 0 }));
  const pool = players.map((p) => p.id);
  const sessions: GameSession[] = Array.from({ length: 8 }, (_, i) => ({ id: `fz-s${i}`, name: `S${i}`, date: '2026-01-01', season: i < 4 ? 'A' : 'B', createdAt: 0 }));
  const games: Game[] = [];
  for (let i = 0; i < nWiz; i++) games.push(fuzzWizardGame(r, `fz-w${i}`, pool, NOW - int(r, 0, 400) * DAY, r() < 0.7 ? pickOne(r, sessions).id : null));
  for (let i = 0; i < nCan; i++) games.push(fuzzCanastaGame(r, `fz-c${i}`, pool, NOW - int(r, 0, 400) * DAY, r() < 0.7 ? pickOne(r, sessions).id : null));
  return { players, sessions, games, settings: DEFAULT_SETTINGS };
}

const FILTER_VARIANTS: Partial<Filters>[] = [
  { type: 'wizard' },
  { type: 'canasta' },
  { type: 'cross' },
  { type: 'cross', bayes: true, minN: 5 },
  { type: 'wizard', players: 4, rule: 'noEven' },
  { type: 'wizard', rule: 'free', time: '90d' },
  { type: 'canasta', mode: 'teams' },
  { type: 'canasta', mode: 'single', players: 3 },
  { type: 'cross', time: '30d', season: 'A' },
  { type: 'cross', sessionId: 'fz-s3' },
  { type: 'wizard', players: 6, time: '30d', season: 'B' },
];

function checkInvariants(prep: Prepared, snap: DataSnapshot, label: string, checks: FuzzCheck[], timings: Record<string, number>) {
  // Elo-Nullsumme der Grundänderung (ohne Einspielphase); Lernfaktor λ ∈ [1, 3]
  let worstElo = 0;
  let lamMin = Infinity;
  let lamMax = -Infinity;
  let boosted = 0;
  for (const res of [prep.eloWizard, prep.eloCanasta, prep.eloCombo])
    for (const pg of res.perGame.values()) {
      let s = 0;
      for (const e of pg.values()) {
        s += e.delta - e.parts.boost;
        lamMin = Math.min(lamMin, e.parts.lambda);
        lamMax = Math.max(lamMax, e.parts.lambda);
        if (e.parts.lambda > 1 + 1e-9) boosted++;
      }
      worstElo = Math.max(worstElo, Math.abs(s));
    }
  const lamOk = lamMin >= 1 - 1e-12 && lamMax <= 1 + prep.eloParams.boost + 1e-12;
  checks.push({
    name: `${label}: Elo-Grundänderung Nullsumme |Σ| < 1e-9, Einspielphase λ ∈ [1, 3]`,
    ok: worstElo < 1e-9 && lamOk,
    detail: `max |Σ Grund-ΔElo| = ${worstElo.toExponential(2)} über ${prep.eloWizard.gameSums.size + prep.eloCanasta.gameSums.size + prep.eloCombo.gameSums.size} Wertungs-Partien (inkl. Combo) · λ ${Number.isFinite(lamMin) ? `${lamMin.toFixed(2)}–${lamMax.toFixed(2)}` : '–'} · ${boosted} Einträge in der Einspielphase`,
  });
  // σ im erlaubten Bereich, Combo = Wizard + Canasta
  let sigmaOk = true;
  for (const res of [prep.eloWizard, prep.eloCanasta, prep.eloCombo])
    for (const h of res.history.values()) for (const e of h) if (!(e.rdAfter >= res.params.rdMin - 1e-9 && e.rdBefore <= res.params.rd0 + 1e-9 && Number.isFinite(e.after))) sigmaOk = false;
  const comboOk = [...prep.eloCombo.games].every(([pid, n]) => n === (prep.eloWizard.games.get(pid) ?? 0) + (prep.eloCanasta.games.get(pid) ?? 0));
  checks.push({ name: `${label}: Elo σ ∈ [σ_min, σ₀], Combo = Wizard + Canasta`, ok: sigmaOk && comboOk, detail: `${prep.eloCombo.games.size} Spieler im Combo-Elo` });
  // Platz vor Elo: Alleiniger Erster gewinnt, alleiniger Letzter verliert, und jeder Gegner hinter einem bringt Elo
  let wrong = 0;
  let soloFirst = 0;
  for (const res of [prep.eloWizard, prep.eloCanasta, prep.eloCombo])
    for (const pg of res.perGame.values())
      for (const e of pg.values()) {
        const ps = e.parts.pairs;
        if (ps.some((x) => (x.H === 1 && !(x.S > x.E)) || (x.H === 0 && !(x.S < x.E)))) wrong++;
        if (ps.every((x) => x.H === 1)) {
          soloFirst++;
          if (!(e.delta > 0)) wrong++;
        }
        if (ps.every((x) => x.H === 0) && !(e.delta < 0)) wrong++;
      }
  checks.push({ name: `${label}: Erster gewinnt Elo, Letzter verliert Elo`, ok: wrong === 0, detail: `${soloFirst} alleinige Siege geprüft · ${wrong} Ausnahmen` });
  // Elo-Beleg: Platz + Abstand + Gegner + Partner + Anteil + Einspielphase = ΔElo, Rating − Start = Σ ΔElo
  let worstBeleg = 0;
  let worstTotal = 0;
  let entries = 0;
  for (const res of [prep.eloWizard, prep.eloCanasta, prep.eloCombo])
    for (const [pid, h] of res.history) {
      let total = 0;
      for (const e of h) {
        const b = e.parts;
        worstBeleg = Math.max(worstBeleg, Math.abs(b.win + b.margin + b.opp + b.partner + b.shareAdj + b.boost - e.delta));
        total += e.delta;
        entries++;
      }
      worstTotal = Math.max(worstTotal, Math.abs((res.ratings.get(pid) ?? prep.eloStart) - prep.eloStart - total));
    }
  checks.push({
    name: `${label}: Elo-Beleg Σ Posten = ΔElo, Rating − Start = Σ ΔElo`,
    ok: worstBeleg < 1e-9 && worstTotal < 1e-6,
    detail: `${entries} Belege · max |Σ Posten − Δ| = ${worstBeleg.toExponential(2)} · max |R − R₀ − ΣΔ| = ${worstTotal.toExponential(2)}`,
  });

  // Summenerhaltung
  const errs: string[] = [];
  for (const e of prep.wizard) {
    e.d.rounds.forEach((rd) => {
      if (sum(rd.tricks) > rd.k) errs.push(`${e.g.id} R${rd.r}: Σ Stiche > k`);
    });
    e.g.seats.forEach((_, s) => {
      if (sum(e.d.rounds.map((rd) => rd.points[s]!)) !== e.d.totals[s]) errs.push(`${e.g.id}: Σ Rundenpunkte ≠ Endstand`);
    });
    if (Math.abs(sum(e.d.winShares) - 1) > 1e-12) errs.push(`${e.g.id}: Σ Sieganteile ≠ 1`);
  }
  for (const e of prep.canasta) {
    e.g.config.sides.forEach((_, si) => {
      if (sum(e.d.hands.map((h) => h.scores[si]!)) !== e.d.totals[si]) errs.push(`${e.g.id}: Σ Hände ≠ Endstand`);
    });
    e.d.hands.forEach((h) => h.breakdown?.forEach((b, si) => b.total !== h.scores[si] && errs.push(`${e.g.id}: Breakdown ≠ Score`)));
    if (Math.abs(sum(e.d.winShares) - 1) > 1e-12) errs.push(`${e.g.id}: Σ Sieganteile ≠ 1`);
  }
  // Record: Jedes gewonnene Duell ist woanders ein verlorenes, und jede Partie steht genau einmal darin
  const records = playerRecords(prep);
  const wizRecs = [...records.values()].flatMap((r) => (r.wizard ? [r.wizard] : []));
  if (sum(wizRecs.map((r) => r.w)) !== sum(wizRecs.map((r) => r.l))) errs.push('Record: gewonnene ≠ verlorene Duelle');
  if (sum(wizRecs.map((r) => r.games)) !== sum(prep.wizard.map((e) => e.g.seats.length))) errs.push('Record: Wizard-Partien fehlen');
  for (const [pid, { wizard, canasta }] of records) {
    if (wizard && wizard.tables.some((t) => sum(t.places) !== t.games || t.w + t.l + t.t !== t.games * (t.n - 1))) errs.push(`${pid}: Plätze oder Duelle ≠ Partien`);
    if (canasta && canasta.w + canasta.l + canasta.t !== canasta.games) errs.push(`${pid}: Canasta-Record ≠ Partien`);
  }
  checks.push({ name: `${label}: Summenerhaltung (Stiche, Punkte, Siege, Anatomie, Records)`, ok: errs.length === 0, detail: errs.slice(0, 5).join('; ') || 'alle Summen konsistent' });

  // Spielphasen: zerlegen jede Partie restlos, Vorsprung am Tisch 0, Siegchancen-Bewegung addiert sich auf
  const pe: string[] = [];
  let phased = 0;
  for (const e of prep.wizard) {
    const planned = plannedRounds(e.g);
    if (planned < PHASE_MIN_ROUNDS) continue;
    phased++;
    const ph = gamePhases(e.d, planned);
    if (sum(ph.map((p) => p.rounds)) !== e.d.rounds.length) pe.push(`${e.g.id}: Runden fehlen`);
    e.g.seats.forEach((_, s) => sum(ph.map((p) => p.points[s]!)) !== e.d.totals[s] && pe.push(`${e.g.id}: Σ Phasenpunkte ≠ Endstand`));
    if (ph.some((p) => Math.abs(sum(p.lead)) > 1e-6)) pe.push(`${e.g.id}: Σ Vorsprung ≠ 0`);
  }
  const phases = wizardPhases(prep, prep.wizard);
  for (const [pid, pl] of phases.players) {
    let total = 0;
    for (const e of prep.wizard) if (plannedRounds(e.g) >= PHASE_MIN_ROUNDS && e.g.seats.includes(pid)) total += sum(prep.wpaWizard(e).map((row) => row[e.g.seats.indexOf(pid)] ?? 0));
    if (Math.abs(sum(GAME_PHASES.map((p) => pl.phase[p].wpa)) - total / pl.games) > 1e-9) pe.push(`${pid}: Σ Phasen-WPA ≠ WPA je Partie`);
  }
  const special = wizardSpecial(prep.wizard);
  if (sum(special.byPhase.map((p) => p.bombs)) !== special.bombs || special.cloud.n !== special.events.length) pe.push('Bomben oder Wolken doppelt oder nicht gezählt');
  checks.push({ name: `${label}: Spielphasen, Bomben und Wolken vollständig`, ok: pe.length === 0, detail: pe.slice(0, 5).join('; ') || `${phased} Partien in Phasen · ${special.bombs} Bomben · ${special.cloud.n} Wolken` });

  // WP-Normierung
  const t0 = performance.now();
  let wpErr = 0;
  let wpRows = 0;
  for (const e of prep.wizard)
    for (const row of prep.wpWizard(e)) {
      wpRows++;
      wpErr = Math.max(wpErr, Math.abs(sum(row) - 1), ...row.map((p) => (p < 0 || p > 1 ? 1 : 0)));
    }
  for (const e of prep.canasta)
    for (const row of prep.wpCanasta(e)) {
      wpRows++;
      wpErr = Math.max(wpErr, Math.abs(sum(row) - 1), ...row.map((p) => (p < 0 || p > 1 ? 1 : 0)));
    }
  timings[`${label}: WP-Modell`] = performance.now() - t0;
  checks.push({ name: `${label}: Win-Probability Σ = 1 und ∈ [0, 1]`, ok: wpErr < 1e-9, detail: `${wpRows} WP-Vektoren, max. Fehler ${wpErr.toExponential(2)}` });

  // Analytics über Filter-Varianten
  const bad: string[] = [];
  const range: string[] = [];
  let worstMs = 0;
  for (const fv of FILTER_VARIANTS) {
    const f = { ...DEFAULT_FILTERS, ...fv };
    const b = computeAnalytics(prep, f, snap.settings.bayesM, NOW);
    worstMs = Math.max(worstMs, b.ms);
    findBadValues(b, `[${JSON.stringify(fv)}]`, bad);
    findOutOfRangePercents(b, `[${JSON.stringify(fv)}]`, range);
  }
  timings[`${label}: Analytics (max. je Filter)`] = worstMs;
  checks.push({ name: `${label}: kein NaN / Infinity / undefined (${FILTER_VARIANTS.length} Filter-Kombinationen)`, ok: bad.length === 0, detail: bad.slice(0, 5).join('; ') || 'sauber' });
  checks.push({ name: `${label}: alle Quoten ∈ [0, 100]`, ok: range.length === 0, detail: range.slice(0, 5).join('; ') || 'sauber' });

  // Report-Cards & CSV
  const t1 = performance.now();
  const rbad: string[] = [];
  for (const e of [...prep.wizard, ...prep.canasta]) findBadValues(buildReportCard(e.g, prep), e.g.id, rbad);
  const csv = exportCsv(snap.games, prep);
  if (/NaN|Infinity|undefined/.test(csv.matches + csv.rounds)) rbad.push('CSV enthält NaN/Infinity/undefined');
  timings[`${label}: Report-Cards + CSV`] = performance.now() - t1;
  checks.push({ name: `${label}: Report-Cards & CSV sauber`, ok: rbad.length === 0, detail: rbad.slice(0, 5).join('; ') || `${prep.wizard.length + prep.canasta.length} Report-Cards` });
}

export function runFuzz(seed = 1337, nWiz = 300, nCan = 200): FuzzReport {
  const checks: FuzzCheck[] = [];
  const timings: Record<string, number> = {};
  let t = performance.now();
  const snap = generateFuzzData(seed, nWiz, nCan);
  timings['Generierung'] = performance.now() - t;
  t = performance.now();
  const prep = prepare(snap);
  timings['Aufbereitung (Derive + Elo)'] = performance.now() - t;
  checkInvariants(prep, snap, `${nWiz + nCan} Partien`, checks, timings);

  // Randfälle: 0 Spiele, 1 Spiel
  const empty: DataSnapshot = { players: snap.players, sessions: [], games: [], settings: DEFAULT_SETTINGS };
  checkInvariants(prepare(empty), empty, '0 Spiele', checks, timings);
  const oneW: DataSnapshot = { ...empty, games: [snap.games.find((g) => g.type === 'wizard' && g.status === 'finished' && g.rounds.length > 0)!] };
  checkInvariants(prepare(oneW), oneW, '1 Wizard-Spiel', checks, timings);
  const oneC: DataSnapshot = { ...empty, games: [snap.games.find((g) => g.type === 'canasta' && g.hands.length > 0)!] };
  checkInvariants(prepare(oneC), oneC, '1 Canasta-Spiel', checks, timings);

  const total = Object.entries(timings).filter(([k]) => k.startsWith(`${nWiz + nCan}`) || k === 'Aufbereitung (Derive + Elo)');
  const perf = total.reduce((s, [, v]) => s + v, 0);
  checks.push({ name: 'Performance-Budget (Aufbereitung + WP + Analytics < 4 s)', ok: perf < 4000, detail: `${perf.toFixed(0)} ms` });
  return { wizard: nWiz, canasta: nCan, checks, timings, ok: checks.every((c) => c.ok) };
}
