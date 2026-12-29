/**
 * Live-Übergänge im Wizard-Tracker inkl. Sonderkarten:
 * - Geber-Sperre („Stiche dürfen nicht aufgehen“) nur während der Ansage und erst ab Runde 2
 * - Wolke: Ansage ±1 relativ zur ursprünglichen Ansage
 * - Bombe: Σ Stiche ≤ k (ein Stich ohne Gewinner)
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type WizardGame } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { buildBackup, parseBackup } from '../src/engine/io';
import { deriveWizard, deriveWizardRounds, draftClosed, emptyDraft, lockActive, validateWizardRound } from '../src/engine/wizard';
import { wizGame } from '../src/selftest/unit';
import { allHit, bidNext, canCommit, commitRound, currentDealer, editRound, reopenLastRound, setBid, setCloud, setTricks, toPhase } from '../src/store/transitions';

/** Laufende Partie: `done` abgeschlossene Runden, optional offener Draft. */
const live = (done: { bids: number[]; tricks: number[] }[], over: Partial<WizardGame['config']> = {}, draft: WizardGame['draft'] = null): WizardGame => ({
  ...wizGame(['a', 'b', 'c'], done, { rounds: 20, noEvenBids: true, ...over }),
  status: 'active',
  finishedAt: null,
  draft,
});

const R1 = { bids: [1, 0, 0], tricks: [1, 0, 0] };
const R2 = { bids: [1, 1, 1], tricks: [1, 0, 1] };

describe('Geber-Sperre', () => {
  it('lockActive: erst ab Runde 2 und nur mit Regel', () => {
    expect(lockActive(true, 0)).toBe(false);
    expect(lockActive(true, 1)).toBe(true);
    expect(lockActive(false, 5)).toBe(false);
  });

  it('Runde 1 darf aufgehen, ab Runde 2 ist k − Σ gesperrt', () => {
    // Runde 1: Geber 0, Reihenfolge 1, 2, 0 · k = 1
    let g = bidNext(bidNext(live([]), 0), 0);
    g = bidNext(g, 1);
    expect(g.draft!.bids).toEqual([1, 0, 0]);
    // Runde 2: Geber 1, Reihenfolge 2, 0, 1 · k = 2 · andere sagen 1 + 1 → 0 gesperrt
    let h = bidNext(bidNext(live([R1]), 1), 1);
    expect(currentDealer(h)).toBe(1);
    expect(bidNext(h, 0)).toBe(h);
    h = bidNext(h, 2);
    expect(h.draft!.bids).toEqual([1, 2, 1]);
  });

  it('ohne Regel ist auch ab Runde 2 alles frei', () => {
    const g = bidNext(bidNext(bidNext(live([R1], { noEvenBids: false }), 1), 1), 0);
    expect(g.draft!.bids).toEqual([1, 0, 1]);
  });

  it('nach Abschluss der Ansage (Stichphase) greift die Sperre nicht mehr', () => {
    let g = bidNext(bidNext(bidNext(live([R1]), 1), 1), 1);
    g = toPhase(g, 'tricks');
    expect(draftClosed(g.draft!)).toBe(true);
    const corrected = setBid(g, 1, 0);
    expect(corrected).not.toBe(g);
    expect(corrected.draft!.bids).toEqual([1, 0, 1]);
  });

  it('eingetragene Stiche schließen die Ansage ebenfalls', () => {
    const d = { ...emptyDraft(3), bids: [1, 1, null], tricks: [0, null, null] };
    expect(draftClosed(d)).toBe(true);
    expect(draftClosed(emptyDraft(3))).toBe(false);
  });

  it('abgeleitete Runden: Runde 1 nie gesperrt', () => {
    const rs = deriveWizardRounds({ rounds: 5, noEvenBids: true, blindFirstRound: false, trackTrump: false, firstDealer: 0 }, 3, [
      { ...R1, trump: null },
      { ...R2, trump: null },
    ]);
    expect(rs.map((r) => [r.dealerConstrained, r.forbidden])).toEqual([
      [false, null],
      [true, 0],
    ]);
  });
});

describe('Wolke', () => {
  const tricksPhase = () => live([R1, R2], {}, { phase: 'tricks', bids: [1, 0, 2], tricks: [2, 0, 1], trump: null });

  it('±1 immer relativ zur ursprünglichen Ansage, 0 nimmt zurück', () => {
    const g = tricksPhase();
    let t = setCloud(g, 0, 1);
    expect(t.draft!.bids).toEqual([2, 0, 2]);
    expect(t.draft!.cloud).toEqual([1, 0, 0]);
    t = setCloud(t, 0, -1);
    expect(t.draft!.bids).toEqual([0, 0, 2]);
    expect(t.draft!.cloud).toEqual([-1, 0, 0]);
    t = setCloud(t, 0, 0);
    expect(t.draft!.bids).toEqual([1, 0, 2]);
    expect(t.draft!.cloud).toEqual([0, 0, 0]);
  });

  it('Grenzen 0 und k: ungültige Korrektur ändert nichts', () => {
    const g = tricksPhase();
    expect(setCloud(g, 1, -1)).toBe(g);
    const atMax = live([R1, R2], {}, { phase: 'tricks', bids: [3, 0, 0], tricks: [null, null, null], trump: null });
    expect(setCloud(atMax, 0, 1)).toBe(atMax);
    expect(setCloud(g, 7, 1)).toBe(g);
    expect(setCloud(g, -1, 1)).toBe(g);
  });

  it('direkte Ansage oder Löschen setzt die Wolke des Sitzes zurück, andere bleiben', () => {
    const g = setCloud(setCloud(tricksPhase(), 0, 1), 2, -1);
    expect(g.draft!.cloud).toEqual([1, 0, -1]);
    expect(setBid(g, 0, 3).draft!.cloud).toEqual([0, 0, -1]);
    const cleared = setBid(g, 2, null).draft!;
    expect(cleared.cloud).toEqual([1, 0, 0]);
    expect(cleared.bids).toEqual([2, 0, null]);
  });

  it('alte Drafts ohne cloud-Feld bekommen keins durch normale Ansagen', () => {
    const g = live([R1, R2], {}, emptyDraft(3));
    expect('cloud' in setBid(g, 0, 1).draft!).toBe(false);
    expect(setCloud(g, 0, 1).draft!.cloud).toEqual([1, 0, 0]);
  });

  it('Eigenschaft: ursprüngliche Ansage bleibt bei beliebigen Wolken-Folgen erhalten', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const g0 = live([R1, R2], {}, { phase: 'tricks', bids: [0, 3, 1], tricks: [null, null, null], trump: null });
    const orig = [0, 3, 1];
    let g = g0;
    for (let i = 0; i < 300; i++) {
      const seat = Math.floor(rnd() * 3);
      const d = ([-1, 0, 1] as const)[Math.floor(rnd() * 3)]!;
      g = setCloud(g, seat, d);
      const dr = g.draft!;
      const cloud = dr.cloud ?? [0, 0, 0];
      for (let s = 0; s < 3; s++) {
        expect(dr.bids[s]! - cloud[s]!).toBe(orig[s]);
        expect(dr.bids[s]).toBeGreaterThanOrEqual(0);
        expect(dr.bids[s]).toBeLessThanOrEqual(3);
        expect([-1, 0, 1]).toContain(cloud[s]);
      }
    }
  });

  it('gewertet wird die korrigierte Ansage', () => {
    let g = setCloud(tricksPhase(), 1, 1); // b: 0 → 1
    g = setTricks(setTricks(setTricks(g, 0, 1), 1, 1), 2, 1);
    const res = commitRound(g)!;
    expect(res.game.rounds[2]!.bids).toEqual([1, 1, 2]);
    expect(deriveWizard(res.game).rounds[2]!.points).toEqual([30, 30, -10]);
    expect(res.game.draft!.cloud).toBeUndefined();
  });
});

describe('Bombe', () => {
  const full = (tricks: number[]) => live([R1, R2], {}, { phase: 'tricks', bids: [1, 0, 2], tricks, trump: null });

  it('Σ Stiche < k erlaubt, Σ > k abgelehnt', () => {
    expect(canCommit(full([1, 0, 1])).ok).toBe(true);
    expect(canCommit(full([1, 0, 2])).ok).toBe(true);
    const over = canCommit(full([2, 0, 2]));
    expect(over.ok).toBe(false);
    expect(over.errors.join()).toContain('maximal 3');
    expect(validateWizardRound({ bids: [0, 0, 0], tricks: [0, 0, 0] }, 3, 3).ok).toBe(true);
  });

  it('unvollständige Eingaben bleiben unvollständig', () => {
    expect(canCommit(full([1, null as unknown as number, 1])).errors).toEqual(['Eingaben unvollständig']);
  });

  it('Runde mit Bombe abschließen und korrigieren', () => {
    const res = commitRound(full([1, 0, 1]))!;
    expect(res.finished).toBe(false);
    expect(res.game.rounds).toHaveLength(3);
    const ok = editRound(res.game, 2, { bids: [1, 0, 2], tricks: [0, 0, 2], trump: null });
    expect('game' in ok).toBe(true);
    const bad = editRound(res.game, 2, { bids: [1, 0, 2], tricks: [2, 0, 2], trump: null });
    expect('errors' in bad && bad.errors[0]).toContain('maximal 3');
  });

  it('„Alle getroffen“ nutzt die (korrigierten) Ansagen', () => {
    const g = live([R1, R2], {}, { phase: 'bid', bids: [1, 0, 2], tricks: [null, null, null], trump: null });
    expect(allHit(g).draft!.tricks).toEqual([1, 0, 2]);
  });

  it('Wiedereröffnen der letzten Runde öffnet sie im Stich-Modus ohne Wolke', () => {
    const g = reopenLastRound(live([R1, R2]));
    expect(g.rounds).toHaveLength(1);
    expect(g.draft).toEqual({ phase: 'tricks', bids: [1, 1, 1], tricks: [1, 0, 1], trump: null });
  });
});

describe('Backup', () => {
  it('offener Draft mit Wolke und Runde mit Bombe überstehen Export → Import', () => {
    const demo = generateDemo(1, Date.UTC(2026, 11, 6));
    const ids = demo.players.slice(0, 3).map((p) => p.id);
    const g: WizardGame = {
      ...wizGame(ids, [R1, { bids: [1, 1, 1], tricks: [1, 0, 0] }], { rounds: 20, noEvenBids: true }, 'bk'),
      status: 'active',
      finishedAt: null,
      draft: { phase: 'tricks', bids: [2, 0, 2], tricks: [null, null, null], trump: null, cloud: [1, 0, 0] },
    };
    const res = parseBackup(JSON.stringify(buildBackup({ players: demo.players, sessions: [], games: [g], settings: DEFAULT_SETTINGS })));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const back = res.data.games[0] as WizardGame;
    expect(back.draft).toEqual(g.draft);
    expect(back.rounds[1]!.tricks).toEqual([1, 0, 0]);
    expect(deriveWizard(back).totals).toEqual(deriveWizard(g).totals);
  });
});
