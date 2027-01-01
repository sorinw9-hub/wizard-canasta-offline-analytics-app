/**
 * Elo 4.0: größere Ausschläge, Platz vor Abstand, Gegnerstärke nur abgeschwächt. Kern ist eine Garantie ohne Ausnahme:
 * Wer allein gewinnt, verliert nie Elo; wer allein Letzter wird, gewinnt nie welche.
 * Dazu das Lesen gespeicherter Einstellungen (Lernrate K älterer Versionen).
 */
import { eloBeleg } from '../src/analytics/eloBeleg';
import { prepare } from '../src/analytics/prepare';
import { ELO_K, readSettings } from '../src/domain/settings';
import { DEFAULT_SETTINGS, ELO_V } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { CLASSIC_K, computeClassicElo, eloGame, eloParams, expectedResult, OPP_SHARE, PLACE_SHARE, resultValue, type SideState } from '../src/engine/elo';
import { buildBackup, parseBackup } from '../src/engine/io';

const NOW = Date.UTC(2026, 11, 6, 18);
const p = eloParams(DEFAULT_SETTINGS.eloK, 1500);

/** Kleiner, fester Zufallsgenerator (mulberry32) */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('Platz vor Elo', () => {
  it('Der Platz zählt mehr, als die Erwartung je ausmachen kann', () => {
    expect(PLACE_SHARE).toBeGreaterThan(OPP_SHARE);
    // knappster Sieg gegen stärkste Erwartung
    expect(resultValue(1.0001, 1, 300)).toBeGreaterThan(expectedResult(1e6, 0));
  });

  it('3000 zufällige Partien: Erster gewinnt, Letzter verliert, jeder Gegner hinter dir bringt Elo', () => {
    const r = rng(4);
    for (let k = 0; k < 3000; k++) {
      const T = 2 + Math.floor(r() * 5);
      const size = T === 2 && r() < 0.5 ? 2 : 1;
      const wide = r() < 0.2 ? 6000 : 500;
      const sides: SideState[][] = Array.from({ length: T }, () => Array.from({ length: size }, () => ({ r: 1500 + (r() - 0.5) * 2 * wide, rd: 140 + r() * 210 })));
      const scores = Array.from({ length: T }, () => Math.round(r() * (r() < 0.3 ? 20 : 700)));
      const res = eloGame(sides, scores, p, 20 + r() * 600);
      const top = Math.max(...scores);
      const low = Math.min(...scores);
      res.forEach((side, t) => {
        for (const m of side) {
          for (const x of m.parts.pairs) {
            if (x.H === 1) expect(x.S).toBeGreaterThan(x.E);
            if (x.H === 0) expect(x.S).toBeLessThan(x.E);
          }
          if (scores[t] === top && scores.filter((s) => s === top).length === 1) expect(m.delta).toBeGreaterThan(0);
          if (scores[t] === low && scores.filter((s) => s === low).length === 1) expect(m.delta).toBeLessThan(0);
        }
      });
    }
  });

  it('kleine Elo-Unterschiede drehen nichts um: vorn liegend immer Plus, hinten immer Minus', () => {
    // Wizard zu dritt kurz vor Schluss, die Person mit der höchsten Elo führt knapp
    const sides = [[{ r: 1620, rd: 165 }], [{ r: 1520, rd: 165 }], [{ r: 1360, rd: 160 }]];
    const [a, b, c] = eloGame(sides, [600, 570, 550], p, 270).map((s) => s[0]!.delta);
    expect(a!).toBeGreaterThan(15);
    expect(c!).toBeLessThan(-15);
    expect(Math.abs(b!)).toBeLessThan(Math.abs(c!));
  });

  it('Abstand: klar gewonnen bringt mehr als knapp, aber höchstens ein gutes Drittel mehr', () => {
    const at = (lead: number) => eloGame([[{ r: 1500, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }]], [lead, 0], p, 250)[0]![0]!.delta;
    expect(at(400)).toBeGreaterThan(at(50));
    expect(at(50)).toBeGreaterThan(at(1));
    expect(at(5000) / at(1)).toBeLessThan(1.45);
  });
});

describe('Größere Ausschläge', () => {
  const demo = generateDemo(20261206, NOW);
  const prep = prepare({ ...demo, settings: DEFAULT_SETTINGS });
  it('eingespielter Sieg zu dritt gegen Gleichstarke: 25 bis 35 Elo', () => {
    const d = eloGame([[{ r: 1500, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }], [{ r: 1500, rd: p.rdMin }]], [300, 200, 100], p, 250)[0]![0]!.delta;
    expect(d).toBeGreaterThan(25);
    expect(d).toBeLessThan(35);
  });
  it('die Ratings liegen deutlich weiter auseinander als beim klassischen Elo', () => {
    const spread = (m: ReadonlyMap<string, number>) => Math.max(...m.values()) - Math.min(...m.values());
    const inputs = [...prep.eloCombo.perGame.values()];
    expect(inputs.length).toBeGreaterThan(20);
    expect(spread(prep.eloCombo.ratings)).toBeGreaterThan(2 * spread(prep.eloClassic.combo.ratings));
  });
  it('die Vergleichsbasis „klassisches Elo“ hängt nicht von der Lernrate K ab', () => {
    const other = prepare({ ...demo, settings: { ...DEFAULT_SETTINGS, eloK: 128 } });
    for (const k of ['wizard', 'canasta', 'combo'] as const) expect([...other.eloClassic[k].ratings]).toEqual([...prep.eloClassic[k].ratings]);
    expect(computeClassicElo([{ gameId: 'g', t: 1, sides: [['a'], ['b']], sideScores: [2, 1] }], CLASSIC_K, 1500).ratings.get('a')).toBe(1516);
  });
});

describe('Elo-Beleg: Begründungen', () => {
  it('jeder Posten sagt, warum – und vergleicht nie zwei gleiche Zahlen', () => {
    let n = 0;
    const team = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const d = generateDemo(seed, NOW);
      const prep = prepare({ ...d, settings: DEFAULT_SETTINGS });
      for (const e of [...prep.wizard, ...prep.canasta])
        for (const id of e.g.seats)
          for (const combo of [false, true]) {
            const v = eloBeleg(prep, e.g, id, combo)!;
            for (const l of v.lines) {
              n++;
              expect(l.detail.length, `${l.label}: ${l.detail}`).toBeGreaterThan(15);
              expect(l.detail).not.toMatch(/(\d+\s%)[^·]*statt \1/);
            }
            if (v.partners.length) v.lines.forEach((l) => l.key === 'win' && team.add(l.detail));
          }
    }
    expect(n).toBeGreaterThan(2000);
    expect([...team].sort()).toEqual(['Niederlage · zählt immer gleich viel, egal wie knapp', 'Sieg · zählt immer gleich viel, egal wie knapp']);
  });
});

describe('Gespeicherte Einstellungen lesen', () => {
  it('Lernrate K aus der Zeit vor Elo 4.0 wird im gleichen Verhältnis umgerechnet', () => {
    expect(readSettings({ ...DEFAULT_SETTINGS, eloK: 32, eloV: undefined })).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ eloK: 24 }).eloK).toBe(48);
    expect(readSettings({ eloK: 8 }).eloK).toBe(ELO_K.min);
    expect(readSettings({ eloK: 64 }).eloK).toBe(ELO_K.max);
    for (let k = 8; k <= 64; k += 4) expect((readSettings({ eloK: k }).eloK - ELO_K.min) % ELO_K.step).toBe(0);
  });
  it('neue Werte bleiben, wie sie sind – auch beim zweiten Lesen', () => {
    for (const eloK of [16, 32, 64, 128]) expect(readSettings({ ...DEFAULT_SETTINGS, eloK }).eloK).toBe(eloK);
    const once = readSettings({ eloK: 40, haptics: false });
    expect(once).toMatchObject({ eloK: 80, eloV: ELO_V, haptics: false });
    expect(readSettings(once)).toEqual(once);
  });
  it('ohne oder mit kaputten Daten: Standard', () => {
    for (const raw of [undefined, null, 'x', 7, {}]) expect(readSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });
  it('altes Backup: K wird beim Import umgerechnet, neues bleibt unverändert', () => {
    const d = generateDemo(3, NOW);
    const now = buildBackup({ ...d, settings: { ...DEFAULT_SETTINGS, eloK: 48 } });
    const back = parseBackup(JSON.stringify(now));
    expect(back.ok && back.data.settings.eloK).toBe(48);
    const { eloV: _v, ...old } = { ...DEFAULT_SETTINGS, eloK: 32 };
    const res = parseBackup(JSON.stringify({ ...now, settings: old }));
    expect(res.ok && res.data.settings).toEqual(DEFAULT_SETTINGS);
  });
});
