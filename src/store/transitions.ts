/** Reine Zustandsübergänge für laufende Partien (UI-entkoppelt, testbar). */
import type { CanastaGame, CanastaHand, Game, Trump, WizardGame, WizardRound } from '../domain/types';
import { deriveCanasta } from '../engine/canasta';
import {
  assignRestToLast,
  cardsInRound,
  dealerOf,
  draftClosed,
  draftComplete,
  emptyDraft,
  finalizeDraft,
  forbiddenForSeat,
  lockActive,
  nextBidder,
  validateWizardRound,
} from '../engine/wizard';

const touch = <T extends { updatedAt: number }>(g: T): T => ({ ...g, updatedAt: Date.now() });

export const currentRoundIndex = (g: WizardGame) => g.rounds.length;
export const currentK = (g: WizardGame) => cardsInRound(g.rounds.length);
export const currentDealer = (g: WizardGame) => dealerOf(g.config.firstDealer, g.seats.length, g.rounds.length);

export function ensureDraft(g: WizardGame): WizardGame {
  if (g.draft || g.rounds.length >= g.config.rounds) return g;
  return { ...g, draft: emptyDraft(g.seats.length) };
}

/**
 * Setzt (oder löscht) eine Ansage. Die Geber-Sperre gilt nur, solange die Ansage offen ist
 * (siehe `draftClosed`) und ab Runde 2. Eine direkte Ansage nimmt die Wolke dieses Sitzes zurück.
 */
export function setBid(g: WizardGame, seat: number, value: number | null): WizardGame {
  const gg = ensureDraft(g);
  const d = gg.draft!;
  const k = currentK(gg);
  const cloud = d.cloud ? { cloud: d.cloud.map((c, i) => (i === seat ? 0 : c)) } : {};
  if (value !== null) {
    if (value < 0 || value > k) return g;
    const draft = { ...d, bids: d.bids.map((b, i) => (i === seat ? value : b)), ...cloud };
    const f = draftClosed(d) ? null : forbiddenForSeat(draft, seat, gg.seats.length, currentDealer(gg), k, lockActive(gg.config.noEvenBids, gg.rounds.length));
    if (f !== null && f === value) return g;
    return touch({ ...gg, draft });
  }
  return touch({ ...gg, draft: { ...d, bids: d.bids.map((b, i) => (i === seat ? null : b)), ...cloud } });
}

/**
 * Wolke (Sonderkarte): korrigiert die Ansage eines Sitzes um `delta` ∈ {−1, 0, +1} – immer relativ
 * zur ursprünglichen Ansage (0 nimmt die Korrektur zurück). Ergäbe das eine Ansage < 0 oder > k,
 * bleibt die Partie unverändert.
 */
export function setCloud(g: WizardGame, seat: number, delta: -1 | 0 | 1): WizardGame {
  const gg = ensureDraft(g);
  const d = gg.draft;
  if (!d || seat < 0 || seat >= d.bids.length) return g;
  const cloud = d.bids.map((_, i) => d.cloud?.[i] ?? 0);
  const bid = (d.bids[seat] ?? 0) - (cloud[seat] ?? 0) + delta;
  if (bid < 0 || bid > currentK(gg)) return g;
  return touch({ ...gg, draft: { ...d, bids: d.bids.map((b, i) => (i === seat ? bid : b)), cloud: cloud.map((c, i) => (i === seat ? delta : c)) } });
}

/** Ansage für den nächsten Ansager in Reihenfolge. */
export function bidNext(g: WizardGame, value: number): WizardGame {
  const gg = ensureDraft(g);
  const seat = nextBidder(gg.draft!, gg.seats.length, currentDealer(gg));
  if (seat === null) return g;
  return setBid(gg, seat, value);
}

export function setTrump(g: WizardGame, trump: Trump | null): WizardGame {
  const gg = ensureDraft(g);
  return touch({ ...gg, draft: { ...gg.draft!, trump } });
}

export function toPhase(g: WizardGame, phase: 'bid' | 'tricks'): WizardGame {
  const gg = ensureDraft(g);
  if (phase === 'tricks' && !draftComplete(gg.draft!, 'bid')) return g;
  return touch({ ...gg, draft: { ...gg.draft!, phase } });
}

export function setTricks(g: WizardGame, seat: number, value: number | null): WizardGame {
  const gg = ensureDraft(g);
  const k = currentK(gg);
  if (value !== null && (value < 0 || value > k)) return g;
  return touch({ ...gg, draft: { ...gg.draft!, tricks: gg.draft!.tricks.map((t, i) => (i === seat ? value : t)) } });
}

export function allHit(g: WizardGame): WizardGame {
  const gg = ensureDraft(g);
  const d = gg.draft!;
  if (!draftComplete(d, 'bid')) return g;
  return touch({ ...gg, draft: { ...d, phase: 'tricks', tricks: d.bids.map((b) => b) } });
}

export function restToLast(g: WizardGame): WizardGame {
  const gg = ensureDraft(g);
  const t = assignRestToLast(gg.draft!, gg.seats.length, currentDealer(gg), currentK(gg));
  return t ? touch({ ...gg, draft: { ...gg.draft!, tricks: t } }) : g;
}

export function canCommit(g: WizardGame): { ok: boolean; errors: string[] } {
  if (!g.draft) return { ok: false, errors: ['Keine offene Runde'] };
  const r = finalizeDraft(g.draft);
  if (!r) return { ok: false, errors: ['Eingaben unvollständig'] };
  return validateWizardRound(r, currentK(g), g.seats.length);
}

/** Schließt die Runde ab. Rückgabe: neue Partie + ob die Partie damit beendet ist. */
export function commitRound(g: WizardGame): { game: WizardGame; finished: boolean } | null {
  if (!canCommit(g).ok) return null;
  const round = finalizeDraft(g.draft!)!;
  const rounds = [...g.rounds, round];
  const finished = rounds.length >= g.config.rounds;
  return { game: touch({ ...g, rounds, draft: finished ? null : emptyDraft(g.seats.length) }), finished };
}

/** Hängt eine fertige Runde an (Nachtrag vom Zettel). Die Geber-Sperre gilt hier nicht: Gespielt ist gespielt. */
export function appendRound(g: WizardGame, round: WizardRound): { game: WizardGame; finished: boolean } | { errors: string[] } {
  if (g.status === 'finished' || g.rounds.length >= g.config.rounds) return { errors: ['Alle Runden sind schon eingetragen'] };
  const v = validateWizardRound(round, currentK(g), g.seats.length);
  if (!v.ok) return { errors: v.errors };
  const rounds = [...g.rounds, round];
  const finished = rounds.length >= g.config.rounds;
  return { game: touch({ ...g, rounds, draft: finished ? null : emptyDraft(g.seats.length) }), finished };
}

/** Nachträgliche Korrektur einer Runde (mit Validierung). */
export function editRound(g: WizardGame, index: number, round: WizardRound): { game: WizardGame } | { errors: string[] } {
  const k = cardsInRound(index);
  const v = validateWizardRound(round, k, g.seats.length);
  if (!v.ok) return { errors: v.errors };
  return { game: touch({ ...g, rounds: g.rounds.map((r, i) => (i === index ? round : r)) }) };
}

/**
 * Beendete Partie wieder öffnen. War sie zu Ende gespielt (oder ein Nachtrag vom Zettel), behält sie ihren Zeitpunkt:
 * Wer Tage später korrigiert, verschiebt sie sonst im Verlauf und in der Elo-Reihenfolge. Eine vorzeitig beendete
 * Partie, die weitergeht, zählt dagegen ab dem neuen Ende.
 */
function unfinish<T extends Game>(g: T): T {
  if (g.status !== 'finished') return g;
  const { endedEarly, ...rest } = g;
  const keepDate = g.finishedAt !== null && (!endedEarly || (g.type === 'wizard' && !!g.fromSheet));
  return { ...rest, status: 'active', finishedAt: null, ...(keepDate ? { playedAt: g.finishedAt } : {}) } as T;
}

/** Fehlt einer beendeten Partie noch etwas (Runden bzw. das Punkteziel)? Dann kann sie weiterlaufen. */
export function canResume(g: Game): boolean {
  if (g.status !== 'finished') return false;
  return g.type === 'wizard' ? g.rounds.length < g.config.rounds : !deriveCanasta(g).targetReached;
}

export function resumeGame<T extends Game>(g: T): T {
  if (!canResume(g)) return g;
  const open = unfinish(g);
  return touch(open.type === 'wizard' ? { ...open, draft: emptyDraft(open.seats.length) } : open);
}

/** Letzte abgeschlossene Runde wieder öffnen (z. B. zum Korrigieren). */
export function reopenLastRound(g: WizardGame): WizardGame {
  const last = g.rounds[g.rounds.length - 1];
  if (!last) return g;
  return touch({
    ...unfinish(g),
    rounds: g.rounds.slice(0, -1),
    draft: { phase: 'tricks', bids: [...last.bids], tricks: [...last.tricks], trump: last.trump, ...(last.cloud ? { cloud: [...last.cloud] } : {}) },
  });
}

/* ---------------------------------------------------------- Canasta */

export function addHand(g: CanastaGame, hand: CanastaHand): { game: CanastaGame; finished: boolean } {
  const game = touch({ ...g, hands: [...g.hands, hand] });
  return { game, finished: deriveCanasta(game).targetReached };
}

export function editHand(g: CanastaGame, index: number, hand: CanastaHand): CanastaGame {
  return touch({ ...g, hands: g.hands.map((h, i) => (i === index ? hand : h)) });
}

/** Hand löschen. Eine beendete Partie läuft danach weiter. */
export function removeHand(g: CanastaGame, index: number): CanastaGame {
  return touch({ ...unfinish(g), hands: g.hands.filter((_, i) => i !== index) });
}
