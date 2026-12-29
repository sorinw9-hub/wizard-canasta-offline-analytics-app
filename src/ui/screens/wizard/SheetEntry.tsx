/**
 * Runde vom Zettel eintragen: je Spieler die notierte Ansage und die Punkte antippen.
 * Die Stiche (samt Wolke und Bombe) rechnet engine/sheet.ts daraus aus.
 */
import { useMemo, type ReactNode } from 'react';
import type { Player, WizardGame, WizardRound } from '../../../domain/types';
import { count } from '../../../analytics/format';
import { derivedWizard } from '../../../analytics/prepare';
import { sheetCandidates, sheetOptions, sheetRound, solveSheetRound, type SheetProblem, type SheetSolution } from '../../../engine/sheet';
import { cardsInRound, dealerOf, lockActive } from '../../../engine/wizard';
import { Avatar, Badge, Button, cx, fmtInt, fmtSigned } from '../../components/ui';
import { IconBomb, IconCheck, IconCloud } from '../../components/icons';
import { haptic } from '../../platform';
import { NumberPad } from './parts';

export interface SheetCell {
  bid: number | null;
  points: number | null;
}
export interface SheetState {
  cells: SheetCell[];
  /** ausgewähltes Feld; null = das erste leere */
  sel: { seat: number; slot: 'bid' | 'points' } | null;
  /** gewählte Stichverteilung, wenn mehrere passen; null = Vorschlag der App */
  pick: number | null;
  /** auch seltene, sehr hohe Fehlschläge anbieten */
  more: boolean;
}

export const emptySheet = (n: number): SheetState => ({ cells: Array.from({ length: n }, () => ({ bid: null, points: null })), sel: null, pick: null, more: false });

/** Fertige Runde aus der Eingabe – null, solange etwas fehlt oder nicht zusammenpasst. */
export function sheetToRound(st: SheetState, k: number): WizardRound | null {
  if (st.cells.some((c) => c.bid === null || c.points === null)) return null;
  const { solutions } = solveSheetRound(st.cells as { bid: number; points: number }[], k);
  const s = solutions[st.pick ?? 0];
  return s ? sheetRound(s, solutions.length > 1 && st.pick === null) : null;
}

/** Fehlschläge bis zu dieser Höhe stehen sofort zur Wahl, höhere erst nach „mehr“. */
const MISS_SHOWN = 5;

interface SheetProps {
  game: WizardGame;
  players: Map<string, Player>;
  state: SheetState;
  onChange: (s: SheetState) => void;
}

const isFull = (st: SheetState) => st.cells.every((c) => c.bid !== null && c.points !== null);

/** Feld, das gerade abgefragt wird: das angetippte, sonst das erste leere */
function activeCell(st: SheetState): SheetState['sel'] {
  if (st.sel) return st.sel;
  for (let seat = 0; seat < st.cells.length; seat++) {
    if (st.cells[seat]!.bid === null) return { seat, slot: 'bid' };
    if (st.cells[seat]!.points === null) return { seat, slot: 'points' };
  }
  return null;
}

/** Liste der Spieler mit Ansage und Punkten, darunter das Ergebnis der Stich-Rechnung. */
export function SheetRows({ game, players, state, onChange }: SheetProps) {
  const n = game.seats.length;
  const r = game.rounds.length;
  const k = cardsInRound(r);
  const totals = derivedWizard(game).totals;
  const { cells } = state;
  const name = (s: number) => players.get(game.seats[s]!)?.name ?? '?';
  const dealer = dealerOf(game.config.firstDealer, n, r);
  const active = activeCell(state);
  // Zweites Antippen schließt das Feld wieder, ohne etwas zu ändern
  const pick = (seat: number, slot: 'bid' | 'points') => onChange({ ...state, sel: state.sel?.seat === seat && state.sel.slot === slot ? null : { seat, slot }, more: false });

  const complete = isFull(state);
  const res = useMemo(() => (complete ? solveSheetRound(cells as { bid: number; points: number }[], k) : null), [complete, cells, k]);
  const bids = cells.map((c) => c.bid);
  const evenOut = bids.every((b) => b !== null) && lockActive(game.config.noEvenBids, r) && bids.reduce<number>((a, b) => a + b!, 0) === k;

  return (
    <div className="flex flex-col gap-3">
      {r === 0 && (
        <p className="px-1 text-sm leading-relaxed text-muted">
          Trage je Spieler die Ansage und die Punkte dieser Runde ein, so wie sie auf dem Zettel stehen. Die Stiche rechnet die App aus. Steht dort der Gesamtstand, wähle die Punkte, bei denen er herauskommt.
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        {game.seats.map((pid, s) => {
          const c = cells[s]!;
          const on = active?.seat === s;
          return (
            <div
              key={pid}
              data-here={on ? '' : undefined}
              className="flex min-h-15 items-center gap-2 rounded-2xl py-1 pr-1.5 pl-2.5 transition-shadow duration-300"
              style={{
                background: `linear-gradient(90deg, color-mix(in oklab, ${players.get(pid)?.color ?? '#64748B'} ${on ? 36 : 20}%, var(--color-surface)), var(--color-surface) 66%)`,
                boxShadow: on ? 'inset 0 0 0 2px var(--color-wiz), 0 10px 24px -14px #000' : 'inset 0 1px 0 0 rgb(255 255 255 / 0.08)',
              }}
            >
              <Avatar player={players.get(pid)} size={34} solid />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[15px] font-medium">
                  <span className="truncate">{name(s)}</span>
                  {s === dealer && <Badge tone="wiz">Geber</Badge>}
                </span>
                <span className="block truncate text-xs text-dim tnum">
                  {fmtInt(totals[s]!)}
                  {c.points !== null && <span className="text-ink"> → {fmtInt(totals[s]! + c.points)}</span>}
                </span>
              </span>
              <Slot label="Ansage" on={on && active!.slot === 'bid'} onClick={() => pick(s, 'bid')} name={name(s)}>
                {c.bid ?? '–'}
              </Slot>
              <Slot label="Punkte" wide disabled={c.bid === null} on={on && active!.slot === 'points'} onClick={() => pick(s, 'points')} name={name(s)}>
                <span className={c.points === null ? undefined : c.points > 0 ? 'text-pos' : 'text-neg'}>{c.points === null ? '–' : fmtSigned(c.points)}</span>
              </Slot>
            </div>
          );
        })}
      </div>

      {evenOut && (
        <div className="notice" style={{ '--c': 'var(--color-warn)' } as React.CSSProperties}>
          Die Ansagen ergeben zusammen genau {k}. Das verbietet eure Regel „Stiche dürfen nicht aufgehen“ – stimmen alle Ansagen? Übernehmen kannst du die Runde trotzdem.
        </div>
      )}
      {res && (res.problem ? <Problem p={res.problem} k={k} name={name} /> : <Solved solutions={res.solutions} pick={state.pick} onPick={(pickAt) => onChange({ ...state, pick: pickAt })} name={name} />)}
    </div>
  );
}

/** Eingabefeld am unteren Rand: Zahlen oder mögliche Punkte, danach der Knopf zum Übernehmen. */
export function SheetPad({ game, players, state, onChange, onCommit }: SheetProps & { onCommit: () => void }) {
  const r = game.rounds.length;
  const k = cardsInRound(r);
  const { cells } = state;
  const active = activeCell(state);

  if (!active) {
    const ready = sheetToRound(state, k) !== null;
    return (
      <Button variant="wizard" size="lg" block className="go" disabled={!ready} onClick={onCommit}>
        {ready ? `Runde ${r + 1} übernehmen` : 'Passt noch nicht'}
      </Button>
    );
  }

  const setCell = (seat: number, patch: Partial<SheetCell>) => {
    const next = cells.map((c, i) => (i === seat ? { ...c, ...patch } : c));
    const c = next[seat]!;
    // Andere Ansage, unmögliche Punkte: neu fragen statt still einen Widerspruch zu behalten
    if (patch.bid !== undefined && patch.bid !== null && c.points !== null && !sheetCandidates({ bid: patch.bid, points: c.points }, k).length) next[seat] = { ...c, points: null };
    const sel: SheetState['sel'] = patch.bid !== undefined && next[seat]!.points === null ? { seat, slot: 'points' } : null;
    onChange({ ...state, cells: next, sel, pick: null, more: false });
  };
  const cell = cells[active.seat]!;
  const total = derivedWizard(game).totals[active.seat]!;
  const opts = active.slot === 'points' && cell.bid !== null ? sheetOptions(cell.bid, k) : [];
  const misses = opts.filter((o) => o.kind === 'miss');
  const shown = opts.filter((o) => o.kind !== 'miss' || state.more || -o.points / 10 <= MISS_SHOWN || o.points === cell.points);
  const open = cells.reduce((a, c) => a + (c.bid === null ? 1 : 0) + (c.points === null ? 1 : 0), 0);
  return (
    <div>
      <div className="mb-2 flex items-baseline gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">
          <span className="text-muted">{active.slot === 'bid' ? 'Ansage laut Zettel für' : 'Punkte laut Zettel für'}</span> <span className="font-semibold">{players.get(game.seats[active.seat]!)?.name ?? '?'}</span>
        </span>
        {open > 0 && <span className="shrink-0 text-xs text-dim">noch {count(open, 'Feld', 'Felder')}</span>}
      </div>
      {active.slot === 'bid' ? (
        <NumberPad k={k} value={cell.bid} forbidden={null} onPick={(v) => setCell(active.seat, { bid: v })} />
      ) : (
        <div className="scroll-y grid max-h-[46dvh] grid-cols-3 gap-1.5 sm:grid-cols-5">
          {shown.map((o) => (
            <button
              key={`${o.kind}${o.points}`}
              type="button"
              aria-pressed={cell.points === o.points}
              aria-label={`${o.points} Punkte, neuer Stand ${total + o.points}${o.kind === 'cloud' ? `, mit Wolke als Ansage ${o.bid} gewertet` : ''}`}
              onClick={() => {
                haptic('tap');
                setCell(active.seat, { points: o.points });
              }}
              className={cx(
                'press opt flex min-h-14 flex-col items-center justify-center px-1 leading-tight tnum',
                cell.points === o.points ? 'opt-on' : 'text-ink',
              )}
              style={{ '--c': cell.points === o.points || o.kind === 'cloud' ? 'var(--color-wiz)' : o.kind === 'hit' ? 'var(--color-pos)' : 'var(--color-line2)' } as React.CSSProperties}
            >
              <span className="flex items-center gap-1 text-base font-semibold">
                {o.kind === 'hit' && <IconCheck size={14} />}
                {o.kind === 'cloud' && <IconCloud size={14} />}
                {fmtSigned(o.points)}
              </span>
              <span className="text-2xs opacity-80">{o.kind === 'cloud' ? `als ${o.bid} · ` : ''}= {fmtInt(total + o.points)}</span>
            </button>
          ))}
          {!state.more && misses.length > MISS_SHOWN && (
            <button type="button" onClick={() => onChange({ ...state, sel: active, more: true })} className="press well min-h-14 text-sm text-muted">
              mehr …
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Slot({ label, children, on, wide, disabled, onClick, name }: { label: string; children: ReactNode; on: boolean; wide?: boolean; disabled?: boolean; onClick: () => void; name: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={on}
      aria-label={`${label} von ${name}`}
      onClick={() => {
        haptic('tap');
        onClick();
      }}
      className={cx('press opt flex h-13 shrink-0 flex-col items-center justify-center leading-tight disabled:opacity-40', wide ? 'w-17' : 'w-14', on && 'opt-on')}
      style={{ '--c': on ? 'var(--color-wiz)' : 'var(--color-line2)' } as React.CSSProperties}
    >
      <span className={cx('text-2xs', on ? 'text-white/85' : 'text-dim')}>{label}</span>
      <span className="num text-lg">{children}</span>
    </button>
  );
}

/** Stiche je Spieler in einer Zeile, mit Wolke und Bombe */
function Tricks({ s, name }: { s: SheetSolution; name: (i: number) => string }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {s.tricks.map((t, i) => (
        <span key={i} className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="text-muted">{name(i)}</span> <b className="text-ink tnum">{t}</b>
          {s.cloud[i] !== 0 && (
            <span className="inline-flex items-center gap-0.5 text-xs text-muted">
              <IconCloud size={13} /> {s.bids[i]! - s.cloud[i]!} → {s.bids[i]}
            </span>
          )}
        </span>
      ))}
      {s.bomb && (
        <span className="inline-flex items-center gap-1 text-muted">
          <IconBomb size={14} /> ein Stich
        </span>
      )}
    </span>
  );
}

function Solved({ solutions, pick, onPick, name }: { solutions: SheetSolution[]; pick: number | null; onPick: (i: number) => void; name: (i: number) => string }) {
  if (solutions.length === 1)
    return (
      <div className="notice rise-in" style={{ '--c': 'var(--color-pos)' } as React.CSSProperties}>
        <p className="mb-1 font-semibold">Passt genau. So lagen die Stiche:</p>
        <Tricks s={solutions[0]!} name={name} />
      </div>
    );
  return (
    <div className="card rounded-xl p-3 text-sm">
      <p className="font-semibold">{solutions.length} Stichverteilungen passen zu diesen Punkten</p>
      <p className="mt-0.5 mb-2 text-xs leading-relaxed text-dim">Wisst ihr es noch, tippt sie an. Sonst gilt der erste Vorschlag und wird als geschätzt markiert. Punkte, Platzierung und Elo sind in jedem Fall gleich.</p>
      <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Stichverteilung">
        {solutions.slice(0, 8).map((s, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={(pick ?? 0) === i}
            onClick={() => {
              haptic('tap');
              onPick(i);
            }}
            className={cx('press flex min-h-12 items-center gap-2.5 px-3 py-2 text-left', (pick ?? 0) === i ? 'opt' : 'well')}
            style={{ '--c': 'var(--color-wiz)' } as React.CSSProperties}
          >
            <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', (pick ?? 0) === i ? 'bg-wiz text-white' : 'bg-raised')}>{(pick ?? 0) === i && <IconCheck size={14} strokeWidth={3} className="pop-in" />}</span>
            <Tricks s={s} name={name} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function problemText(p: SheetProblem, k: number, name: (i: number) => string): string {
  if (p.kind === 'points') return `Diese Punkte sind mit der Ansage von ${name(p.seat)} nicht möglich.`;
  if (p.kind === 'clouds') return `Das ginge nur mit mehr als einer Wolke: Bei ${p.seats.map(name).join(' und ')} liegt der Treffer um 1 neben der Ansage.`;
  if (p.kind === 'sum') return p.min > k ? `So hätte es mindestens ${p.min} Stiche gegeben, es waren aber nur ${k}.` : `So kommen höchstens ${p.max} Stiche zusammen, es waren aber ${k}${k > 1 ? ` (mit Bombe ${k - 1})` : ''}.`;
  return `Mit diesen Punkten gehen die ${k} Stiche nicht auf.`;
}

function Problem({ p, k, name }: { p: SheetProblem; k: number; name: (i: number) => string }) {
  return (
    <div className="notice rise-in" style={{ '--c': 'var(--color-neg)' } as React.CSSProperties} role="alert">
      <p className="font-semibold">Ansagen und Punkte passen nicht zusammen.</p>
      <p className="mt-0.5">{problemText(p, k, name)} Tippe das falsche Feld an, um es zu ändern.</p>
    </div>
  );
}
