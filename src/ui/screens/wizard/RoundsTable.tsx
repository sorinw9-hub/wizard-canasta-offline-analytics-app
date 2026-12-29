/** Alle Runden einer Partie wie auf dem Zettel: je Spieler Punkte (oder Gesamtstand), darunter Ansage/Stiche. */
import { Fragment, useState } from 'react';
import { derivedWizard } from '../../../analytics/prepare';
import { gamePhaseOf, PHASE_MIN_ROUNDS, PHASE_NAME, phaseRanges, plannedRounds } from '../../../analytics/wizardPhases';
import type { Player, WizardGame } from '../../../domain/types';
import { HScroll } from '../../components/HScroll';
import { Card, cx, fmtInt, fmtSigned, Segmented } from '../../components/ui';
import { IconBomb, IconCloud } from '../../components/icons';
import { TRUMP_META } from './parts';

export function RoundsTable({ game, players, onEditRound }: { game: WizardGame; players: Map<string, Player>; onEditRound?: (i: number) => void }) {
  const [view, setView] = useState<'round' | 'total'>('round');
  const d = derivedWizard(game);
  const planned = plannedRounds(game);
  const ranges = phaseRanges(planned);
  const rounds = [...d.rounds].reverse();
  const cloud = d.rounds.some((rd) => rd.cloud);
  const bomb = d.rounds.some((rd) => rd.noWinner > 0);
  const est = d.rounds.some((rd) => rd.estimated);
  if (!rounds.length) return null;
  return (
    <Card
      title="Runden"
      subtitle={onEditRound ? 'Tippen zum Korrigieren' : undefined}
      bodyClass="p-0"
      actions={
        <Segmented
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { value: 'round', label: 'Punkte' },
            { value: 'total', label: 'Gesamtstand' },
          ]}
        />
      }
    >
      <HScroll>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-2xs text-dim">
              <th className="sticky-col h-9 pr-1 pl-3 text-left font-semibold sm:pl-4">R</th>
              {game.seats.map((pid) => (
                <th key={pid} className="min-w-11 px-1 text-center font-semibold" title={players.get(pid)?.name}>
                  <span className="sm:hidden">{players.get(pid)?.initials ?? '?'}</span>
                  <span className="hidden sm:inline">{players.get(pid)?.name ?? '?'}</span>
                </th>
              ))}
              <th className="pr-3 pl-1 text-right font-semibold sm:pr-4">Tisch</th>
            </tr>
          </thead>
          <tbody>
            {rounds.map((rd, i) => {
              const phase = planned >= PHASE_MIN_ROUNDS ? gamePhaseOf(rd.r, planned) : null;
              const first = phase !== null && (i === 0 || gamePhaseOf(rounds[i - 1]!.r, planned) !== phase);
              const range = first ? ranges.find((x) => x.phase === phase) : undefined;
              return (
                <Fragment key={rd.r}>
                  {range && (
                    <tr>
                      <td colSpan={game.seats.length + 2} className="bg-surface px-3 py-1 text-2xs font-semibold text-dim sm:px-4">
                        {PHASE_NAME[range.phase]} · Runde {range.from}–{range.to}
                      </td>
                    </tr>
                  )}
                  <tr
                    onClick={onEditRound ? () => onEditRound(rd.r) : undefined}
                    className={cx('border-t border-white/[0.055] transition-colors', onEditRound && 'cursor-pointer hover:bg-white/[0.04]')}
                  >
                    <td className="sticky-col h-12 pr-1 pl-3 text-muted tnum sm:pl-4">
                      <span className="flex items-center gap-1">
                        <span className="min-w-4 font-semibold">{rd.r + 1}</span>
                        {rd.trump && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TRUMP_META[rd.trump].color }} title={TRUMP_META[rd.trump].label} />}
                        {rd.noWinner > 0 && (
                          <span title={rd.noWinner === 1 ? 'Bombe: ein Stich ohne Gewinner' : `${rd.noWinner} Stiche ohne Gewinner`} className={rd.noWinner > 1 ? 'text-warn' : undefined}>
                            <IconBomb size={13} />
                          </span>
                        )}
                      </span>
                    </td>
                    {game.seats.map((pid, s) => {
                      const c = rd.cloud?.[s] ?? 0;
                      const tone = rd.hits[s] ? 'text-pos' : 'text-neg';
                      return (
                        <td key={pid} className="px-0.5 py-1 text-center leading-tight tnum">
                          <span className={cx('block font-semibold', view === 'round' ? tone : 'text-ink')}>{view === 'round' ? fmtSigned(rd.points[s]!) : fmtInt(rd.cumulative[s]!)}</span>
                          <span className="flex items-center justify-center gap-0.5 text-2xs text-dim" title={c ? `angesagt ${rd.bids[s]! - c}, durch die Wolke ${rd.bids[s]}` : undefined}>
                            {view === 'round' ? (
                              <>
                                {rd.bids[s]}/{rd.tricks[s]}
                                {rd.estimated && '*'}
                                {c !== 0 && <IconCloud size={11} />}
                              </>
                            ) : (
                              <span className={tone}>{fmtSigned(rd.points[s]!)}</span>
                            )}
                          </span>
                        </td>
                      );
                    })}
                    <td className={cx('pr-3 pl-1 text-right text-xs tnum sm:pr-4', rd.tableDelta > 0 ? 'text-warn' : rd.tableDelta < 0 ? 'text-can' : 'text-pos')}>{fmtSigned(rd.tableDelta)}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </HScroll>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 pt-2.5 pb-3 text-2xs leading-snug text-dim sm:px-4">
        <span>{view === 'round' ? 'Klein: Ansage/Stiche' : 'Klein: Punkte der Runde'}</span>
        <span>Tisch: Summe der Ansagen minus Karten</span>
        {bomb && (
          <span className="inline-flex items-center gap-1">
            <IconBomb size={12} /> Bombe
          </span>
        )}
        {cloud && view === 'round' && (
          <span className="inline-flex items-center gap-1">
            <IconCloud size={12} /> Ansage durch Wolke geändert
          </span>
        )}
        {est && view === 'round' && <span>* Stiche vom Zettel geschätzt</span>}
      </p>
    </Card>
  );
}
