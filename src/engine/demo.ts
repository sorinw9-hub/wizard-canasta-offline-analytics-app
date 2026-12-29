import { localDate } from '../analytics/format';
import {
  DEFAULT_CANASTA_BONUSES,
  SCHEMA_VERSION,
  TRUMPS,
  type CanastaGame,
  type CanastaHand,
  type CanastaSideDetail,
  type GameSession,
  type Player,
  type Trump,
  type WizardGame,
  type WizardRound,
} from '../domain/types';
import { deriveCanastaHands } from './canasta';
import { bidOrder, cardsInRound, dealerOf, forbiddenBid, maxRounds, wizardScore } from './wizard';
import { clamp, gauss, maxOf, rng } from './stats';

export const uid = (): string =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

interface Archetype {
  name: string;
  initials: string;
  color: string;
  notes: string;
  bias: number;
  add: number;
  skill: number;
  zeroSniper: boolean;
  tiltSkill: number;
  tiltBias: number;
  clutch: number;
  can: { q: number; pure: number; mixed: number; heavy: number };
}

export const DEMO_ARCHETYPES: Archetype[] = [
  { name: 'Max', initials: 'MX', color: '#338CED', notes: 'Demo · Aggressiver Overbidder', bias: 1.22, add: 0.25, skill: 0.5, zeroSniper: false, tiltSkill: 0.4, tiltBias: 1.35, clutch: 0, can: { q: 0.95, pure: 0.45, mixed: 1.1, heavy: 1.3 } },
  { name: 'Nora', initials: 'NO', color: '#E76624', notes: 'Demo · Null-Scharfschützin', bias: 0.95, add: 0, skill: 0.5, zeroSniper: true, tiltSkill: 0.5, tiltBias: 0.95, clutch: 0, can: { q: 1, pure: 0.55, mixed: 0.9, heavy: 1 } },
  { name: 'Gregor', initials: 'GR', color: '#00A888', notes: 'Demo · Konservativer Grinder', bias: 0.85, add: -0.1, skill: 0.68, zeroSniper: false, tiltSkill: 0.66, tiltBias: 0.85, clutch: 0, can: { q: 1.05, pure: 0.5, mixed: 1, heavy: 0.7 } },
  { name: 'Tina', initials: 'TI', color: '#D28E05', notes: 'Demo · Tilt-anfällig', bias: 1, add: 0, skill: 0.64, zeroSniper: false, tiltSkill: 0.0, tiltBias: 1.6, clutch: 0, can: { q: 0.95, pure: 0.5, mixed: 1, heavy: 1.1 } },
  { name: 'Clara', initials: 'CL', color: '#E24D8B', notes: 'Demo · Clutch-Finisherin', bias: 1, add: 0, skill: 0.5, zeroSniper: false, tiltSkill: 0.5, tiltBias: 1, clutch: 0.42, can: { q: 1.05, pure: 0.55, mixed: 1, heavy: 0.9 } },
  { name: 'Rainer', initials: 'RA', color: '#9887EF', notes: 'Demo · Reinstoff-Spezialist', bias: 1, add: 0.05, skill: 0.56, zeroSniper: false, tiltSkill: 0.52, tiltBias: 1.05, clutch: 0, can: { q: 1.1, pure: 1.25, mixed: 0.45, heavy: 0.9 } },
];

export interface DemoData {
  players: Player[];
  sessions: GameSession[];
  games: (WizardGame | CanastaGame)[];
}


function pick<T>(r: () => number, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length) % xs.length]!;
}

function shuffle<T>(r: () => number, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function poisson(r: () => number, lambda: number): number {
  const L = Math.exp(-Math.max(0, lambda));
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 20);
  return k - 1;
}

const round5 = (x: number) => Math.max(0, Math.round(x / 5) * 5);

/** Simuliert eine Wizard-Runde. */
export function simulateWizardRound(
  r: () => number,
  arch: readonly Archetype[],
  k: number,
  dealer: number,
  noEvenBids: boolean,
  tilted: readonly boolean[],
  clutch: boolean,
): { bids: number[]; tricks: number[] } {
  const n = arch.length;
  const w = arch.map(() => Math.exp(gauss(r) * 0.65));
  const ws = w.reduce((a, b) => a + b, 0);
  const e = w.map((x) => (k * x) / ws);
  const bids = new Array<number>(n).fill(0);
  let sumPrev = 0;
  const order = bidOrder(n, dealer);
  order.forEach((s, idx) => {
    const a = arch[s]!;
    const bias = tilted[s] ? a.tiltBias : a.bias;
    let b = Math.round(e[s]! * bias + a.add + gauss(r) * 0.35);
    if (a.zeroSniper && e[s]! < 0.8) b = 0;
    b = clamp(b, 0, k);
    if (idx === n - 1) {
      const f = forbiddenBid(k, sumPrev, noEvenBids);
      if (f !== null && b === f) b = b + 1 <= k && (r() < 0.5 || b === 0) ? b + 1 : b - 1;
    }
    bids[s] = b;
    sumPrev += b;
  });
  // Zielstiche: Mischung aus "Handstärke" und Ansage nach Skill
  const skill = arch.map((a, s) => clamp((tilted[s] ? a.tiltSkill : a.skill) + (clutch ? a.clutch : 0), 0, 0.97));
  const desire = arch.map((a, s) =>
    a.zeroSniper && bids[s] === 0 && r() < 0.9 ? 0 : Math.max(0, e[s]! + skill[s]! * (bids[s]! - e[s]!) + gauss(r) * (0.35 + 0.17 * k) * (1 - skill[s]!)),
  );
  const got = new Array<number>(n).fill(0);
  for (let t = 0; t < k; t++) {
    const weights = arch.map((a, s) => {
      const d = desire[s]! - got[s]!;
      const eps = a.zeroSniper && bids[s] === 0 ? 0.0025 : 0.03 * (1 - skill[s]! * 0.6);
      return Math.max(eps, d) ** 1.6;
    });
    const tot = weights.reduce((a, b) => a + b, 0);
    let x = r() * tot;
    let chosen = n - 1;
    for (let s = 0; s < n; s++) {
      x -= weights[s]!;
      if (x <= 0) {
        chosen = s;
        break;
      }
    }
    got[chosen]!++;
  }
  return { bids, tricks: got };
}

export function simulateCanastaHand(r: () => number, sides: Archetype[][], detailed: boolean, scores: number[]): CanastaHand {
  const S = sides.length;
  const q = sides.map((side) => side.reduce((a, x) => a + x.can.q, 0) / side.length + gauss(r) * 0.18);
  const ex = q.map((x) => Math.exp(x * 3));
  const exTot = ex.reduce((a, b) => a + b, 0);
  let roll = r() * exTot;
  let outSide = S - 1;
  for (let i = 0; i < S; i++) {
    roll -= ex[i]!;
    if (roll <= 0) {
      outSide = i;
      break;
    }
  }
  const redOwner: number[] = [];
  for (let i = 0; i < 4; i++) if (r() < 0.8) redOwner.push(Math.floor(r() * S));
  const det: CanastaSideDetail[] = sides.map((side, i) => {
    const pureL = side.reduce((a, x) => a + x.can.pure, 0) / side.length;
    const mixedL = side.reduce((a, x) => a + x.can.mixed, 0) / side.length;
    const heavy = side.reduce((a, x) => a + x.can.heavy, 0) / side.length;
    const isOut = i === outSide;
    const melded = isOut || r() > (scores[i]! >= 3000 ? 0.12 : 0.05);
    let pure = melded ? poisson(r, pureL * q[i]! * (isOut ? 0.95 : 0.55)) : 0;
    let mixed = melded ? poisson(r, mixedL * q[i]! * (isOut ? 0.95 : 0.55)) : 0;
    if (isOut && pure + mixed === 0) {
      if (r() < pureL / (pureL + mixedL)) pure = 1;
      else mixed = 1;
    }
    return {
      out: isOut ? (r() < 0.07 ? 'concealed' : 'regular') : 'none',
      pure,
      mixed,
      wild: 0,
      redThrees: redOwner.filter((o) => o === i).length,
      melded,
      table: melded ? round5(120 + 45 * (pure + mixed) + gauss(r) * 60) : 0,
      hand: isOut ? 0 : round5((55 + gauss(r) * 40 + (melded ? 0 : 90)) * heavy),
    };
  });
  if (detailed) return { isDetailed: true, detail: det, quick: null };
  const cfg = { bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, sides: sides.map(() => []), mode: 'single' as const, target: null, firstDealer: 0 };
  const sc = deriveCanastaHands(cfg, [{ isDetailed: true, detail: det, quick: null }])[0]!.scores;
  return { isDetailed: false, detail: null, quick: sc };
}

/** 36 Partien: 22 Wizard (3/4/5er) und 14 Canasta (2v2 & Einzel). */
export function generateDemo(seed = 20261206, now = Date.now()): DemoData {
  const r = rng(seed);
  // Kalender in Ortszeit: Spielabende beginnen um 19 Uhr (nicht „jetzt + n Tage“, sonst landen Partien mitten in der Nacht)
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const dayStart = (offset: number) => {
    const d = new Date(midnight);
    d.setDate(d.getDate() + offset);
    return d.getTime();
  };
  const t0 = dayStart(-200);
  const players: Player[] = DEMO_ARCHETYPES.map((a, i) => ({
    id: `demo-p${i + 1}`,
    name: a.name,
    initials: a.initials,
    color: a.color,
    notes: a.notes,
    createdAt: t0,
    isDemo: true,
  }));
  const archOf = new Map(players.map((p, i) => [p.id, DEMO_ARCHETYPES[i]!]));
  const sessions: GameSession[] = [];
  const SESSION_COUNT = 10;
  for (let i = 0; i < SESSION_COUNT; i++) {
    const t = dayStart(-200 + i * 19 + 3);
    const dt = new Date(t);
    const ym = dt.getMonth() < 6 ? 'H1' : 'H2';
    sessions.push({
      id: `demo-s${i + 1}`,
      name: `Spielabend ${i + 1}`,
      date: localDate(t),
      season: `Saison ${dt.getFullYear()}-${ym}`,
      createdAt: t,
      isDemo: true,
    });
  }
  // Spielplan
  type Plan = { type: 'wizard'; n: number } | { type: 'canasta'; mode: 'teams' | 'single'; n: number };
  const plan: Plan[] = [];
  const wizCounts = [3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5];
  for (const n of wizCounts) plan.push({ type: 'wizard', n });
  const canPlan: Plan[] = [
    ...Array.from({ length: 8 }, () => ({ type: 'canasta' as const, mode: 'teams' as const, n: 4 })),
    ...[2, 2, 2, 3, 3, 2].map((n) => ({ type: 'canasta' as const, mode: 'single' as const, n })),
  ];
  plan.push(...canPlan);
  const order = shuffle(r, plan);
  const games: (WizardGame | CanastaGame)[] = [];
  order.forEach((p, gi) => {
    const sess = sessions[Math.min(SESSION_COUNT - 1, Math.floor((gi * SESSION_COUNT) / order.length))]!;
    const start = sess.createdAt + 19 * 3600_000 + (gi % 4) * 50 * 60_000;
    const seats = shuffle(r, players).slice(0, p.n).map((x) => x.id);
    const id = `demo-g${gi + 1}`;
    if (p.type === 'wizard') {
      const n = p.n;
      const R = maxRounds(n);
      const config = {
        rounds: R,
        noEvenBids: r() < 0.55,
        blindFirstRound: r() < 0.3,
        trackTrump: r() < 0.65,
        firstDealer: Math.floor(r() * n),
      };
      const arch = seats.map((s) => archOf.get(s)!);
      const rounds: WizardRound[] = [];
      let lastPts = new Array<number>(n).fill(0);
      for (let rr = 0; rr < R; rr++) {
        const k = cardsInRound(rr);
        const dealer = dealerOf(config.firstDealer, n, rr);
        const tilted = lastPts.map((x) => x <= -20);
        const { bids, tricks } = simulateWizardRound(r, arch, k, dealer, config.noEvenBids, tilted, rr >= R - 3);
        const trump: Trump | null = config.trackTrump ? (r() < 0.12 ? 'none' : pick(r, TRUMPS.slice(0, 4))) : null;
        rounds.push({ bids, tricks, trump });
        lastPts = bids.map((b, s) => wizardScore(b, tricks[s]!));
      }
      const end = start + R * 3 * 60_000;
      games.push({
        id,
        type: 'wizard',
        schema: SCHEMA_VERSION,
        createdAt: start,
        updatedAt: end,
        finishedAt: end,
        status: 'finished',
        sessionId: sess.id,
        seats,
        isDemo: true,
        config,
        rounds,
        draft: null,
      });
    } else {
      const sidesIds: string[][] = p.mode === 'teams' ? [[seats[0]!, seats[2]!], [seats[1]!, seats[3]!]] : seats.map((s) => [s]);
      const sidesArch = sidesIds.map((side) => side.map((x) => archOf.get(x)!));
      const target = r() < 0.15 ? 7500 : 5000;
      const quickShare = r() < 0.35 ? 0.3 : 0;
      const hands: CanastaHand[] = [];
      let scores = new Array<number>(sidesIds.length).fill(0);
      const cfg = { mode: p.mode, sides: sidesIds, target, bonuses: { ...DEFAULT_CANASTA_BONUSES }, wildCanastas: false, firstDealer: Math.floor(r() * seats.length) };
      while (maxOf(scores) < target && hands.length < 40) {
        const hand = simulateCanastaHand(r, sidesArch, r() >= quickShare, scores);
        hands.push(hand);
        const der = deriveCanastaHands(cfg, hands);
        scores = [...der[der.length - 1]!.after];
      }
      const end = start + hands.length * 9 * 60_000;
      games.push({
        id,
        type: 'canasta',
        schema: SCHEMA_VERSION,
        createdAt: start,
        updatedAt: end,
        finishedAt: end,
        status: 'finished',
        sessionId: sess.id,
        seats,
        isDemo: true,
        config: cfg,
        hands,
      });
    }
  });
  return { players, sessions, games };
}
