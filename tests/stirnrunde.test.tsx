/** Stirnrunde als Standard, nachträglich umstellen – und echte Wizard-Karten auf dem Titelbild. */
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeAnalytics } from '../src/analytics';
import { DEFAULT_FILTERS } from '../src/analytics/filters';
import { prepare } from '../src/analytics/prepare';
import { DEFAULT_CANASTA_BONUSES, DEFAULT_SETTINGS, type WizardGame } from '../src/domain/types';
import { deriveWizard } from '../src/engine/wizard';
import { wizGame } from '../src/selftest/unit';
import { createCanastaGame, getGame, getState, importSnapshot, setStirnrunde } from '../src/store/store';
import { WIZ_SIGN } from '../src/ui/components/wizsigns';
import { Cover, SUIT } from '../src/ui/components/art';
import { NewGame } from '../src/ui/screens/NewGame';
import { Settings } from '../src/ui/screens/Settings';

const SEATS = ['a', 'b', 'c'];
const R = [
  { bids: [1, 0, 0], tricks: [1, 0, 0], trump: null },
  { bids: [1, 0, 0], tricks: [2, 0, 0], trump: null },
  { bids: [1, 1, 0], tricks: [1, 1, 1], trump: null },
];
const T = Date.UTC(2026, 10, 3, 19, 0);
const wiz = (id: string, on: boolean, more: Partial<WizardGame> = {}): WizardGame => ({ ...wizGame(SEATS, R, { rounds: 3, blindFirstRound: on }, id, T), ...more });
const flag = (id: string) => (getGame(id) as WizardGame).config.blindFirstRound;
const players = SEATS.map((id, i) => ({ id, name: `Person ${i + 1}`, initials: `P${i + 1}`, color: ['#3b82f6', '#22c55e', '#ef4444'][i]!, createdAt: T, archived: false }));
const load = (games: WizardGame[]) => importSnapshot({ players, sessions: [], games, settings: DEFAULT_SETTINGS }, 'replace');
const elo = () => JSON.stringify([...prepare(getState()).eloWizard.ratings]);
/** Schalter mit dieser Beschriftung an? */
const isOn = (html: string, label: string) => {
  const at = html.indexOf(label);
  expect(at).toBeGreaterThan(0);
  return /aria-checked="(true|false)"[^]*$/.exec(html.slice(html.lastIndexOf('role="switch"', at), at))![1] === 'true';
};

beforeEach(() => load([]));

describe('Stirnrunde', () => {
  it('ist bei neuen Wizard-Partien eingeschaltet', () => {
    const html = renderToString(<NewGame type="wizard" />);
    expect(isOn(html, 'Runde 1 verdeckt (Stirnrunde)')).toBe(true);
  });

  it('stellt gespeicherte Partien um, ohne Punkte, Runden oder Elo anzufassen', () => {
    load([wiz('w1', false), wiz('w2', true), wiz('w3', false, { status: 'active', finishedAt: null, rounds: R.slice(0, 2) })]);
    const c = createCanastaGame(['a', 'b'], { mode: 'single', sides: [['a'], ['b']], target: 5000, bonuses: DEFAULT_CANASTA_BONUSES, wildCanastas: false, firstDealer: 0 }, null);
    const before = new Map(getState().games.map((g) => [g.id, g]));
    const was = elo();
    setStirnrunde(['w1', 'w2', 'w3', c.id, 'gibt-es-nicht'], true);
    expect(['w1', 'w2', 'w3'].map(flag)).toEqual([true, true, true]);
    for (const id of ['w1', 'w3']) {
      const [a, b] = [before.get(id) as WizardGame, getGame(id) as WizardGame];
      expect(b.updatedAt).toBeGreaterThan(a.updatedAt);
      expect({ ...b, updatedAt: 0, config: { ...b.config, blindFirstRound: false } }).toEqual({ ...a, updatedAt: 0 });
      expect(deriveWizard(b).totals).toEqual(deriveWizard(a).totals);
    }
    // Schon passend oder Canasta: unberührt
    expect(getGame('w2')).toBe(before.get('w2'));
    expect(getGame(c.id)).toBe(before.get(c.id));
    expect(elo()).toBe(was);
    setStirnrunde(['w1'], false);
    expect(flag('w1')).toBe(false);
  });

  it('danach steht Runde 1 in der Auswertung als Stirnrunde', () => {
    load([wiz('w1', false), wiz('w2', false)]);
    const rate = () => computeAnalytics(prepare(getState()), { ...DEFAULT_FILTERS, type: 'wizard' }, getState().settings.bayesM, T).wizard!.players.map((r) => r.blind.n);
    expect(rate()).toEqual([0, 0, 0]);
    setStirnrunde(['w1', 'w2'], true);
    expect(rate()).toEqual([2, 2, 2]);
  });

  it('Einstellungen bieten das Umstellen nur an, wenn es etwas umzustellen gibt', () => {
    const text = () => renderToString(<Settings />).replace(/<!-- -->/g, '');
    expect(text()).not.toContain('Stirnrunde');
    load([wiz('w1', true), wiz('d', false, { isDemo: true })]);
    expect(text()).not.toContain('Auf Stirnrunde umstellen');
    load([wiz('w1', false), wiz('w2', true)]);
    expect(text()).toContain('1 Wizard-Partie ist ohne Stirnrunde gespeichert');
    load([wiz('w1', false), wiz('w2', false)]);
    expect(text()).toContain('2 Wizard-Partien sind ohne Stirnrunde gespeichert');
    expect(text()).toContain('Auf Stirnrunde umstellen');
  });
});

describe('Titelbild der Spiele', () => {
  it('Wizard zeigt Narr, vier Zahlen von 1 bis 13 und Zauberer, aber kein Herz, Pik, Karo oder Kreuz', () => {
    const signOf = new Map<string, string>(Object.entries(WIZ_SIGN).map(([k, [, d]]) => [d, k]));
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const html = renderToString(<Cover type="wizard" />);
      const hand = [...html.matchAll(/<svg viewBox="0 0 100 155".*?<\/svg>/gs)].map(([card]) => {
        // Alles steht in allen vier Ecken
        expect(card.match(/<use href="#[^"]*c"/g)).toHaveLength(4);
        return [...card.matchAll(/<path [^>]*?\bd="([^"]+)"/g)].map((m) => signOf.get(m[1]!)!);
      });
      expect(hand).toHaveLength(6);
      expect([hand[0], hand[5]]).toEqual([['N'], ['W']]);
      const colors = hand.slice(1, 5).map((c) => c.at(-1)!);
      expect([...colors].sort()).toEqual(['blue', 'green', 'red', 'yellow']);
      const nums = hand.slice(1, 5).map((c) => Number(c.slice(0, -1).join('')));
      expect(new Set(nums).size).toBe(4);
      for (const x of nums) expect(Number.isInteger(x) && x >= 1 && x <= 13).toBe(true);
      for (const d of Object.values(SUIT)) expect(html).not.toContain(d);
      seen.add(hand.join());
    }
    expect(seen.size).toBeGreaterThan(20);
  });

  it('Zeichen der Wizard-Karten: geschlossene Flächen in ihrem Kasten', () => {
    expect(Object.keys(WIZ_SIGN).sort()).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'N', 'W', 'blue', 'green', 'red', 'yellow']);
    for (const [w, d] of Object.values(WIZ_SIGN)) {
      expect(w).toBeGreaterThan(20);
      expect(d).toMatch(/^M[-\dMLHVQCZ. ,a-z]+[Zz]$/);
      expect(d).not.toMatch(/NaN|\.\.|e-/);
    }
  });

  it('Canasta behält seine Spielkarten', () => {
    const html = renderToString(<Cover type="canasta" />);
    for (const d of Object.values(SUIT)) expect(html).toContain(d);
  });
});
