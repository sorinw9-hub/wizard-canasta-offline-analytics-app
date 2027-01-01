/**
 * Glücks-Streuung σ_Paar: So viel Punktabstand entsteht allein durch die Karten. Elo („Abstand“), Elo-Beleg,
 * Elo-Einsatz und die Spielphasen teilen Abstände durch diesen Wert, deshalb muss er stimmen:
 * - ohne eigene Daten so wie im Modell der Siegchance,
 * - mit Daten so, dass gleich starke Personen im Schnitt genau um diesen Wert auseinanderliegen.
 */
import { marginClass, typicalPairLuck } from '../src/analytics/eloBeleg';
import { prepare } from '../src/analytics/prepare';
import { DEFAULT_SETTINGS } from '../src/domain/types';
import { DEMO_ARCHETYPES, simulateWizardRound } from '../src/engine/demo';
import { mean, rng, sum } from '../src/engine/stats';
import { cardsInRound, dealerOf, maxRounds, wizardScore } from '../src/engine/wizard';
import { buildCanastaDiffSd, buildWizardDiffModel, CANASTA_PRIOR_DIFF_SD, canastaHandsTo5000, wizardPairLuck, type SqAcc } from '../src/engine/wpa';
import { buildWizardWpModel, hitBidDist, hitRate, missDist } from '../src/engine/wpWizard';

const ks = (n: number) => Array.from({ length: n }, (_, i) => cardsInRound(i));

describe('Glücks-Streuung des Abstands', () => {
  it('Startwert Wizard: passt zur Rundenverteilung der Siegchance (3 bis 6 Personen)', () => {
    const m = buildWizardWpModel([]);
    const start = buildWizardDiffModel(new Map());
    for (const n of [3, 4, 5, 6]) {
      // zwei Personen, unabhängige Runden: E[Δ²] = 2 · Var(Rundenpunkte)
      const model = Math.sqrt(
        sum(
          ks(maxRounds(n)).map((k) => {
            const h = hitRate(m, k, n);
            const pts: [number, number][] = [
              ...[...hitBidDist(m, k, n)].map((p, b): [number, number] => [h * p, 20 + 10 * b]),
              ...[...missDist(m, k, n)].map((p, x): [number, number] => [(1 - h) * p, -10 * x]),
            ];
            const mu = sum(pts.map(([p, x]) => p * x));
            return 2 * sum(pts.map(([p, x]) => p * (x - mu) ** 2));
          }),
        ),
      );
      const ratio = wizardPairLuck(start, ks(maxRounds(n))) / model;
      expect(ratio, `${n} Personen`).toBeGreaterThan(0.85);
      expect(ratio, `${n} Personen`).toBeLessThan(1.2);
    }
  });

  it('Startwerte Canasta: rund 1180 Punkte je Hand, 5 Hände bis 5000, eigene Partien zählen mit', () => {
    expect(CANASTA_PRIOR_DIFF_SD).toBeCloseTo(1179.2, 0);
    expect(buildCanastaDiffSd({ sum: 0, n: 0 })).toBeCloseTo(CANASTA_PRIOR_DIFF_SD, 6);
    expect(buildCanastaDiffSd({ sum: 30 * 1500 ** 2, n: 30 })).toBeCloseTo(Math.sqrt((1500 ** 2 + CANASTA_PRIOR_DIFF_SD ** 2) / 2), 6);
    expect(canastaHandsTo5000([])).toBe(5);
    expect(canastaHandsTo5000([2])).toBe(4.25);
    expect(canastaHandsTo5000(new Array<number>(300).fill(8))).toBeCloseTo(8, 1);
  });

  it('gleich starke Personen liegen im Schnitt genau so weit auseinander, wie die App annimmt', () => {
    const base = DEMO_ARCHETYPES[0]!;
    const arch = { ...base, skill: 0.55, tiltSkill: 0.55, bias: 1, tiltBias: 1, add: 0.05, clutch: 0, zeroSniper: false };
    for (const n of [3, 4]) {
      const ratios: number[] = [];
      for (let group = 0; group < 40; group++) {
        const r = rng(group * 977 + n);
        const byK = new Map<number, SqAcc>();
        const totals: number[][] = [];
        for (let g = 0; g < 8; g++) {
          const t = new Array<number>(n).fill(0);
          ks(maxRounds(n)).forEach((k, x) => {
            const { bids, tricks } = simulateWizardRound(r, t.map(() => arch), k, dealerOf(g % n, n, x), true, t.map(() => false), false);
            const pts = bids.map((b, i) => wizardScore(b, tricks[i]!));
            const a = byK.get(k) ?? { sum: 0, n: 0 };
            pts.forEach((p, i) => {
              t[i]! += p;
              for (let j = 0; j < i; j++) {
                a.sum += (p - pts[j]!) ** 2;
                a.n++;
              }
            });
            byK.set(k, a);
          });
          totals.push(t);
        }
        const luck = wizardPairLuck(buildWizardDiffModel(byK), ks(maxRounds(n)));
        for (const t of totals) for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) ratios.push(((t[i]! - t[j]!) / luck) ** 2);
      }
      const fit = mean(ratios);
      expect(fit, `${n} Personen: Ø (Abstand / σ)²`).toBeGreaterThan(0.85);
      expect(fit, `${n} Personen: Ø (Abstand / σ)²`).toBeLessThan(1.2);
    }
  });

  it('typische Partie ohne eigene Daten: zu dritt rund 220 Punkte, Canasta bis 5000 rund 2640', () => {
    const prep = prepare({ players: [], sessions: [], games: [], settings: { ...DEFAULT_SETTINGS } });
    expect(typicalPairLuck(prep, { game: 'wizard' }, 3)).toBeCloseTo(218.7, 0);
    expect(typicalPairLuck(prep, { game: 'canasta', target: 5000 }, 2)).toBeCloseTo(CANASTA_PRIOR_DIFF_SD * Math.sqrt(5), 6);
    expect(typicalPairLuck(prep, { game: 'canasta', target: 10_000 }, 2)).toBeCloseTo(CANASTA_PRIOR_DIFF_SD * Math.sqrt(10), 6);
  });

  it('Worte im Beleg: „knapp“ ist, was eine einzige Runde oder Hand drehen kann', () => {
    const threePlayers = 219;
    expect(marginClass(70, threePlayers)).toBe('knapp');
    expect(marginClass(-150, threePlayers)).toBe('deutlich');
    expect(marginClass(300, threePlayers)).toBe('klar');
    const canasta = CANASTA_PRIOR_DIFF_SD * Math.sqrt(5);
    expect(marginClass(700, canasta)).toBe('knapp');
    expect(marginClass(2000, canasta)).toBe('deutlich');
    expect(marginClass(3500, canasta)).toBe('klar');
  });
});
