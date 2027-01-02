/** Bühne der laufenden Partie auf der Startseite: Stand, Siegchance und mit einem Tipp zurück ins Spiel. */
import { useMemo } from 'react';
import { derivedCanasta, derivedWizard, liveCanastaWp, liveWizardWpNow, type Prepared } from '../../../analytics/prepare';
import type { Game, Player } from '../../../domain/types';
import { sideLabel } from '../../../engine/canasta';
import { competitionPlaces } from '../../../engine/stats';
import { setGameStatus } from '../../../store/store';
import { WinProbBar } from '../../charts/charts';
import { Cover } from '../../components/art';
import { Avatar, cx, fmtInt, fmtProb } from '../../components/ui';
import { IconPlayFill } from '../../components/icons';
import { Num, useFlip } from '../../motion';
import { navigate } from '../../nav';

interface Row {
  key: string;
  ids: string[];
  label: string;
  color: string;
  total: number;
  place: number;
  wp: number;
}

function standings(g: Game, prep: Prepared, players: Map<string, Player>): Row[] {
  const name = (id: string) => players.get(id)?.name ?? '?';
  const color = (id: string | undefined) => (id ? players.get(id)?.color : undefined) ?? '#64748B';
  if (g.type === 'wizard') {
    const d = derivedWizard(g);
    const wp = liveWizardWpNow(g, prep.wizWp).wp;
    const places = competitionPlaces(d.totals);
    return g.seats.map((id, s) => ({ key: id, ids: [id], label: name(id), color: color(id), total: d.totals[s]!, place: places[s]!, wp: wp[s] ?? 0 }));
  }
  const d = derivedCanasta(g);
  const series = liveCanastaWp(g, prep.canWp);
  const wp = series[series.length - 1] ?? [];
  const places = competitionPlaces(d.totals);
  return g.config.sides.map((ids, i) => ({ key: String(i), ids, label: sideLabel(g.config, i, name), color: color(ids[0]), total: d.totals[i]!, place: places[i]!, wp: wp[i] ?? 0 }));
}

export const resumeGame = (g: Game) => {
  if (g.status === 'paused') setGameStatus(g.id, 'active');
  navigate({ name: 'live', id: g.id });
};

export function LiveStage({ g, prep, players }: { g: Game; prep: Prepared; players: Map<string, Player> }) {
  const rows = useMemo(() => standings(g, prep, players), [g, prep, players]);
  const ranked = [...rows].sort((a, b) => a.place - b.place || b.wp - a.wp);
  const list = useFlip<HTMLOListElement>(ranked.map((r) => r.key).join());
  const wiz = g.type === 'wizard';
  const done = wiz ? g.rounds.length : g.hands.length;
  const step = wiz ? `Runde ${Math.min(done + 1, g.config.rounds)}/${g.config.rounds}` : `Hand ${done + 1}`;
  const share = wiz ? done / g.config.rounds : g.config.target ? Math.max(0, Math.min(1, ranked[0]!.total / g.config.target)) : 0;
  return (
    <section className="cover-host hero-in relative isolate mb-4 overflow-hidden rounded-3xl text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.25),0_24px_48px_-28px_#000]" aria-label={`Laufende Partie: ${wiz ? 'Wizard' : 'Canasta'}, ${step}`} onClick={() => resumeGame(g)}>
      {/* Motiv oben (Handy, Tablet hochkant) bzw. links, Titel und Stand liegen auf ruhiger Fläche */}
      <span className="absolute inset-0 -z-20" style={{ background: wiz ? 'linear-gradient(155deg, #1d1352, #3a2096 55%, #6a2bb0)' : 'linear-gradient(155deg, #04303c, #0a5a68 55%, #117a68)' }} aria-hidden="true" />
      <span className="stage-art absolute inset-x-0 top-0 -z-10 h-56 [mask-image:linear-gradient(to_bottom,#000_62%,transparent)] sm:h-[66%] sm:w-[58%] sm:[mask-image:linear-gradient(to_bottom,#000_58%,transparent),linear-gradient(to_right,#000_84%,transparent)] sm:[mask-composite:intersect] lg:inset-y-0 lg:right-auto lg:h-auto lg:w-[54%] lg:[mask-image:linear-gradient(to_right,#000_86%,transparent)]" aria-hidden="true">
        <Cover type={g.type} />
      </span>
      <div className="grid cursor-pointer grid-cols-1 gap-4 p-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] sm:items-end sm:p-6">
        <div className="flex h-full flex-col">
          <span className="flex w-fit items-center gap-2 rounded-full bg-black/40 py-1.5 pr-3 pl-2.5 text-xs font-semibold">
            {g.status === 'paused' ? <span className="h-2 w-2 rounded-full bg-warn" /> : <span className="live-dot text-pos" />}
            {g.status === 'paused' ? 'pausiert' : 'läuft'}
          </span>
          <h2 className="display mt-14 text-[32px] sm:mt-auto sm:pt-16 sm:text-[42px]">{wiz ? 'Wizard' : 'Canasta'}</h2>
          <p className="mt-1 text-sm text-white/85 tnum">
            {step}
            {!wiz && ` · ${g.config.target ? `Ziel ${fmtInt(g.config.target)}` : 'Open End'}`}
          </p>
          {share > 0 && (
            <span className="mt-2.5 block h-1.5 max-w-28 overflow-hidden rounded-full bg-white/20 sm:max-w-64 lg:max-w-40 xl:max-w-64" aria-hidden="true">
              <span className="bar-grow block h-full rounded-full bg-white" style={{ width: `${Math.max(3, share * 100)}%` }} />
            </span>
          )}
        </div>
        <div className="rounded-2xl p-2.5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.16),0_16px_32px_-20px_#000]" style={{ background: wiz ? 'rgb(16 9 48 / 0.86)' : 'rgb(2 26 34 / 0.86)' }}>
          <ol ref={list} className="flex flex-col">
            {ranked.map((r) => (
              <li key={r.key} data-flip={r.key} className="flex min-h-10 items-center gap-2 px-1">
                <span className="num w-5 text-center text-sm text-white/70">{r.place}</span>
                <span className="flex -space-x-2">
                  {r.ids.map((id) => (
                    <Avatar key={id} player={players.get(id)} size={26} solid />
                  ))}
                </span>
                <span className={cx('line-clamp-2 min-w-0 flex-1 text-[15px] leading-tight', r.place === 1 ? 'font-bold' : 'font-medium text-white/90')}>{r.label}</span>
                <Num value={r.wp} format={fmtProb} className="w-12 text-right text-xs text-white/75" />
                <Num value={r.total} format={fmtInt} intro className="num min-w-12 text-right text-lg" />
              </li>
            ))}
          </ol>
          <div className="px-1 pt-2 pb-1">
            <WinProbBar compact items={rows.map((r) => ({ id: r.key, label: r.label, short: r.label, color: r.color, p: r.wp }))} />
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              resumeGame(g);
            }}
            className="btn-ink press mt-2 flex min-h-13 w-full items-center justify-center gap-2 rounded-xl text-base font-bold"
          >
            <IconPlayFill size={18} /> {g.status === 'paused' ? 'Fortsetzen' : 'Weiterspielen'}
          </button>
        </div>
      </div>
    </section>
  );
}
