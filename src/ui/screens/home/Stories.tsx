/** Kleine Geschichten aus den Partien: Abend-Rückblick, Topform, Formtief, Rivalität und wer kurz vor der nächsten Liga steht. */
import type { ReactNode } from 'react';
import { FORM_START, type FormRow, type H2HCell } from '../../../analytics/crossAnalytics';
import type { GameNight, Rivalry } from '../../../analytics/crossExtras';
import { count, sessionName } from '../../../analytics/format';
import type { LadderEntry } from '../../../analytics/eloViews';
import { leagueProgress } from '../../../analytics/league';
import type { Player } from '../../../domain/types';
import { Sparkline } from '../../charts/charts';
import { LeagueBar, PlayerCard } from '../../components/PlayerCard';
import { cx, fmtSigned, tint } from '../../components/ui';
import { IconFlame, IconPlayFill, IconRocket, IconSwords, IconTrend } from '../../components/icons';
import { showRecap } from '../../../store/store';
import { openPlayer } from '../../nav';

function Story({ color, icon, label, title, onClick, art, children }: { color: string; icon: ReactNode; label: string; title: ReactNode; onClick: () => void; art: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press relative isolate flex min-h-40 w-[18.5rem] shrink-0 snap-start flex-col overflow-hidden rounded-3xl p-4 text-left shadow-[inset_0_1px_0_0_rgb(255_255_255/0.13),inset_0_0_0_1px_rgb(255_255_255/0.04),0_20px_40px_-28px_#000] lg:w-full"
      style={{ background: `radial-gradient(115% 150% at 100% 10%, ${tint(color, 52)}, transparent 64%), var(--color-panel)` }}
    >
      <span className="flex items-center gap-1.5 text-xs font-semibold text-ink/85">
        {icon}
        {label}
      </span>
      <span className="display mt-1.5 max-w-[62%] text-[21px] leading-[1.1]">{title}</span>
      <span className="mt-auto block max-w-[62%] pt-3">{children}</span>
      <span className="pointer-events-none absolute -right-1 -bottom-9 -z-10">{art}</span>
    </button>
  );
}

const cardOf = (p: Player | undefined, turn = 9) => (
  <span className="block" style={{ transform: `rotate(${turn}deg)` }}>
    <PlayerCard player={p} width={112} foot={null} />
  </span>
);

/** `night`: jüngster Spielabend, für den es einen Rückblick gibt */
export function Stories({ night, form, rivalry, ladder, start, players, onDuel }: { night: GameNight | null; form: readonly FormRow[]; rivalry: Rivalry | null; ladder: readonly LadderEntry[]; start: number; players: Map<string, Player>; onDuel: (cell: H2HCell) => void }) {
  const name = (id: string) => players.get(id)?.name ?? '?';
  const color = (id: string) => players.get(id)?.color ?? '#64748B';
  const hot = [...form].filter((f) => f.status === 'hot').sort((a, b) => b.delta - a.delta)[0];
  const cold = [...form].filter((f) => f.status === 'cold').sort((a, b) => a.delta - b.delta)[0];
  const chase = ladder
    .map((r) => ({ r, p: leagueProgress(r.r, start) }))
    .filter((x) => x.p.next && x.p.missing > 0)
    .sort((a, b) => a.p.missing - b.p.missing)[0];
  const trend = (f: FormRow) => (
    <span className="flex items-end gap-3">
      <span className={cx('num text-3xl leading-none', f.delta > 0 ? 'text-pos' : 'text-neg')}>{fmtSigned(f.delta, 0)}</span>
      <Sparkline values={f.curve.map((x) => x.value)} baseline={FORM_START} color={color(f.playerId)} width={72} height={30} />
    </span>
  );
  const top = night?.standings.slice(0, 3) ?? [];
  const list = [
    night && (
      <Story
        key="recap"
        color={color(top[0]!.playerId)}
        icon={
          <span className="story-ring -my-1 flex h-6 w-6 items-center justify-center rounded-full text-white">
            <IconPlayFill size={12} />
          </span>
        }
        label="Abend-Rückblick"
        title={sessionName(night.label)}
        onClick={() => showRecap(night.key)}
        art={
          <span className="relative block h-[150px] w-[176px]">
            {/* Wer vorn liegt, liegt obenauf */}
            {[2, 1, 0].map((i) => {
              const s = top[i];
              return (
                s && (
                  <span key={s.playerId} className="absolute bottom-0" style={{ right: [46, 88, 6][i], transform: `rotate(${[0, -13, 13][i]}deg) translateY(${[-8, 6, 6][i]}px)` }}>
                    <PlayerCard player={players.get(s.playerId)} width={82} foot={null} />
                  </span>
                )
              );
            })}
          </span>
        }
      >
        <span className="text-sm leading-snug text-muted">
          {count(night.games.length, 'Partie', 'Partien')}
          <br />
          {night.standings.length} Personen
        </span>
      </Story>
    ),
    hot && (
      <Story key="hot" color={color(hot.playerId)} icon={<IconFlame size={16} className="text-pos" />} label="In Topform" title={name(hot.playerId)} onClick={() => openPlayer(hot.playerId)} art={cardOf(players.get(hot.playerId))}>
        {trend(hot)}
      </Story>
    ),
    chase && (
      <Story key="chase" color={color(chase.r.playerId)} icon={<IconRocket size={16} className="text-gold" />} label="Kurz vor dem Aufstieg" title={name(chase.r.playerId)} onClick={() => openPlayer(chase.r.playerId)} art={cardOf(players.get(chase.r.playerId), 7)}>
        <LeagueBar elo={chase.r.r} start={start} />
      </Story>
    ),
    rivalry && (
      <Story
        key="riv"
        color={color(rivalry.a)}
        icon={<IconSwords size={16} className="text-wizink" />}
        label={`Größte Rivalität · ${rivalry.n} Duelle`}
        title={
          <>
            {name(rivalry.a)} <span className="text-dim">gegen</span> {name(rivalry.b)}
          </>
        }
        onClick={() => onDuel(rivalry.cell)}
        art={
          <span className="relative block h-[150px] w-[148px]">
            <span className="absolute right-12 bottom-0" style={{ transform: 'rotate(-10deg)' }}>
              <PlayerCard player={players.get(rivalry.a)} width={86} foot={null} />
            </span>
            <span className="absolute right-0 bottom-1" style={{ transform: 'rotate(12deg)' }}>
              <PlayerCard player={players.get(rivalry.b)} width={86} foot={null} />
            </span>
          </span>
        }
      >
        <span className="num text-3xl leading-none">
          {rivalry.w}:{rivalry.l}
        </span>
        {rivalry.t > 0 && <span className="ml-2 text-xs text-muted">{rivalry.t}× gleich</span>}
      </Story>
    ),
    cold && (
      <Story key="cold" color={color(cold.playerId)} icon={<IconTrend size={16} className="-scale-y-100 text-neg" />} label="Formtief" title={name(cold.playerId)} onClick={() => openPlayer(cold.playerId)} art={cardOf(players.get(cold.playerId))}>
        {trend(cold)}
      </Story>
    ),
  ].filter(Boolean);
  if (!list.length) return null;
  return <div className="no-scrollbar -mx-3 flex snap-x scroll-px-3 gap-3 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:scroll-px-5 sm:px-5 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">{list}</div>;
}
