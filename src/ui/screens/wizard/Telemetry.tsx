/** Telemetrie einer Wizard-Partie: Stand, Siegchance, Elo, Punkteverlauf, Phasen und Rundentabelle. */
import { useMemo } from 'react';
import { derivedWizard, liveWizardWp, liveWizardWpNow } from '../../../analytics/prepare';
import type { Player, WizardGame } from '../../../domain/types';
import { competitionPlaces } from '../../../engine/stats';
import { LineChart, WinProbBar, WinProbHistory } from '../../charts/charts';
import { EloLiveCard } from '../../charts/eloBeleg';
import { GamePhaseCard } from '../../charts/phases';
import { Crown } from '../../components/art';
import { IconFlame } from '../../components/icons';
import { Avatar, Card, cx, fmtInt, fmtSigned } from '../../components/ui';
import { usePrepared } from '../../hooks';
import { Num, useFlip } from '../../motion';
import { RoundsTable } from './RoundsTable';

/** `part`: am Handy auf zwei Reiter verteilt – Stand und Runden oder die Verläufe. Ohne Angabe steht alles untereinander. */
export function WizardTelemetry({ game, players, onEditRound, compact, part }: { game: WizardGame; players: Map<string, Player>; onEditRound?: (i: number) => void; compact?: boolean; part?: 'table' | 'charts' }) {
  const prep = usePrepared();
  const d = derivedWizard(game);
  const wp = useMemo(() => liveWizardWp(game, prep.wizWp), [game, prep.wizWp]);
  const now = useMemo(() => liveWizardWpNow(game, prep.wizWp), [game, prep.wizWp]);
  const played = d.rounds.length;
  const prevWp = now.withBids > 0 ? wp[wp.length - 1] : wp[wp.length - 2];
  const wpItems = game.seats.map((pid, s) => ({ id: pid, label: players.get(pid)?.name ?? '?', short: players.get(pid)?.name ?? '?', color: players.get(pid)?.color ?? '#64748B', p: now.wp[s] ?? 0 }));
  const wpSub =
    game.status === 'finished'
      ? 'Verlauf je Runde'
      : now.withBids > 0
        ? `jetzt · inkl. ${now.withBids} von ${game.seats.length} Ansagen · ▲▼ durch die Ansagen`
        : played > 0
          ? `nach Runde ${played} · ▲▼ durch Runde ${played}`
          : 'vor Runde 1';
  const lead = Math.max(...d.totals);
  const order = game.seats.map((_, s) => s).sort((a, b) => d.ranks[a]! - d.ranks[b]!);
  const places = competitionPlaces(d.totals);
  const list = useFlip<HTMLDivElement>(order.join());
  const lastRound = d.rounds[d.rounds.length - 1];
  const hitRate = (s: number) => (d.rounds.length ? Math.round((d.rounds.filter((r) => r.hits[s]).length / d.rounds.length) * 100) : 0);
  const charts = part !== 'table';
  const tables = part !== 'charts';
  return (
    <div className="flex flex-col gap-3">
      {tables && (
        <Card
          title={game.status === 'finished' ? 'Endstand' : 'Live-Ranking'}
          subtitle={game.status === 'finished' && d.rounds.length >= game.config.rounds ? `nach ${d.rounds.length} Runden` : `nach ${d.rounds.length} von ${game.config.rounds} Runden`}
          bodyClass="p-2"
        >
          <div className="flex flex-col">
            {lastRound && (
              <div className="flex items-end gap-2 px-2 pb-1 text-right text-2xs text-dim" aria-hidden="true">
                <span className="flex-1" />
                {!compact && <span className="hidden w-12 sm:block">Treffer</span>}
                <span className="w-12">R{d.rounds.length}</span>
                <span className="w-12">Abstand</span>
                <span className="w-13">Punkte</span>
              </div>
            )}
            <div ref={list} className="flex flex-col gap-1">
              {order.map((s) => {
                const p = players.get(game.seats[s]!);
                const delta = d.totals[s]! - lead;
                const first = played > 0 && places[s] === 1;
                const reach = lead > 0 ? Math.max(0, d.totals[s]!) / lead : 0;
                return (
                  <div key={s} data-flip={String(s)} className="relative isolate flex min-h-13 items-center gap-2 overflow-hidden rounded-xl px-2">
                    <span
                      className="absolute inset-0 -z-10 origin-left rounded-xl transition-transform duration-900 ease-soft"
                      style={{ background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${p?.color ?? '#64748B'} ${first ? 36 : 22}%, transparent))`, transform: `scaleX(${Math.max(0.02, reach).toFixed(3)})` }}
                      aria-hidden="true"
                    />
                    <span className="flex w-7 justify-center">{first ? <Crown size={24} /> : <span className="num text-sm text-muted">{places[s]}</span>}</span>
                    <Avatar player={p} size={34} solid />
                    <span className="min-w-0 flex-1">
                      <span className={cx('block truncate text-[15px]', first ? 'font-bold' : 'font-medium')}>{p?.name}</span>
                      {d.hitStreak[s]! >= 2 && (
                        <span className="flex items-center gap-1 truncate text-2xs font-semibold text-pos">
                          <IconFlame size={12} /> {d.hitStreak[s]} in Folge
                        </span>
                      )}
                    </span>
                    {!compact && lastRound && <span className="hidden w-12 text-right text-xs text-muted tnum sm:block">{hitRate(s)} %</span>}
                    {lastRound && <span className={cx('w-12 text-right text-sm font-semibold tnum', lastRound.points[s]! >= 0 ? 'text-pos' : 'text-neg')}>{fmtSigned(lastRound.points[s]!)}</span>}
                    <span className="w-12 text-right text-xs text-muted tnum">{delta === 0 ? '—' : fmtSigned(delta)}</span>
                    <span className="w-13 text-right">
                      <Num value={d.totals[s]!} format={fmtInt} className="num text-xl" />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
      {charts && (
        <>
          <Card title="Siegchance" subtitle={wpSub} info="winProb" bodyClass="p-3">
            <WinProbBar items={wpItems} prev={prevWp} />
            {wp.length >= 2 && (
              <div className="mt-3 border-t border-white/[0.06] pt-2">
                <WinProbHistory
                  items={wpItems}
                  history={wp}
                  height={compact ? 160 : 180}
                  legend={false}
                  xLabel={(i) => (i === 0 ? 'Start' : `R${i}`)}
                  tipTitle={(i) => (i === 0 ? 'Vor Runde 1' : `Nach Runde ${i}`)}
                  ariaLabel="Verlauf der Siegchance je Runde"
                />
              </div>
            )}
          </Card>
          {game.status !== 'finished' && played > 0 && <EloLiveCard game={game} totals={d.totals} played={played} />}
          {played > 0 && (
            <Card title="Punkteverlauf" bodyClass="p-3">
              <LineChart
                ariaLabel="Kumulierte Punkte je Runde"
                height={compact ? 180 : 220}
                series={game.seats.map((pid, s) => ({ id: pid, label: players.get(pid)?.name ?? '?', short: players.get(pid)?.initials, color: players.get(pid)?.color ?? '#64748B', values: d.series[s]! }))}
                xLabel={(i) => (i === 0 ? 'Start' : `R${i}`)}
                tipTitle={(i) => (i === 0 ? 'Start' : `Nach Runde ${i}`)}
                refLines={[{ y: 0 }]}
              />
            </Card>
          )}
          {played > 0 && <GamePhaseCard game={game} players={players} />}
        </>
      )}
      {tables && <RoundsTable game={game} players={players} onEditRound={onEditRound} />}
    </div>
  );
}
