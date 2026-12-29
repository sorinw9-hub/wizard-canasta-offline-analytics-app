import { useMemo, useRef, useState } from 'react';
import { derivedCanasta, derivedWizard, gameTime } from '../../analytics/prepare';
import { count, namedByDate, seasonName, sessionLine, sessionName } from '../../analytics/format';
import { nightDate } from '../../analytics/crossExtras';
import type { CanastaGame, Game, GameSession, Player } from '../../domain/types';
import { sideLabel } from '../../engine/canasta';
import { competitionPlaces } from '../../engine/stats';
import { deleteGame, resumeFinished, setGameStatus, showCeremony, showRecap, showReport, updateGame, useStore } from '../../store/store';
import { canResume } from '../../store/transitions';
import { LineChart } from '../charts/charts';
import { EloBelegCard } from '../charts/eloBeleg';
import { Cover, Crown, DayTile, PlaceMedal } from '../components/art';
import { GameDateSheet } from '../components/GameDate';
import { Content, Page } from '../components/layout';
import { PlayerCard } from '../components/PlayerCard';
import { PLAY, Plays, type PlayOption } from '../components/Plays';
import { SessionSheet } from '../components/SessionSheet';
import { Avatar, Badge, Button, Card, cx, Empty, fmtDateTime, fmtInt, fmtNum, fmtSigned, IconButton, Segmented, Sheet, toast } from '../components/ui';
import { IconCalendar, IconCards, IconChevronRight, IconEdit, IconHistory, IconLayers, IconPencil, IconPlay, IconPlayFill, IconPlus, IconTrash, IconTrophy, IconWand } from '../components/icons';
import { useCrossBundle, usePlayerMap } from '../hooks';
import { LIGHTS, useArrival } from '../ambient';
import { Num } from '../motion';
import { goBack, navigate, openPlayer, swap } from '../nav';
import { useWide } from '../platform';
import { gameOrder, GameRow, gameProgress } from './Home';
import { CanastaWinProbCard } from './canasta/WinProbCard';
import { WizardTelemetry } from './wizard/Telemetry';

/** Zusatz zum Namen des Abends: Datum nur, wenn es nicht schon im Namen steckt; Saison nur, wenn sie mehr sagt als das Jahr */
function eveningSub(s: GameSession, day: Date): string {
  const valid = !Number.isNaN(day.getTime());
  const when = !valid
    ? s.date
    : namedByDate(s) && day.getFullYear() === new Date().getFullYear()
      ? day.toLocaleDateString('de-DE', { weekday: 'long' })
      : day.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' });
  return s.season && s.season.trim() !== s.date.slice(0, 4) ? `${when} · ${seasonName(s.season)}` : when;
}

/** Offene Partien: aufgefächerte Karten, vorn das Abspielzeichen */
function OpenTile() {
  return (
    <svg viewBox="0 0 54 62" width={54} height={62} className="shrink-0 overflow-visible drop-shadow-[0_8px_10px_rgb(0_0_0/0.5)]" aria-hidden="true">
      <rect x="13" y="9" width="28" height="41" rx="6.5" fill="#0c4d39" transform="rotate(-19 27 56)" />
      <rect x="13" y="9" width="28" height="41" rx="6.5" fill="#148058" transform="rotate(-5 27 56)" />
      <g transform="rotate(10 27 56)">
        <rect x="13" y="9" width="28" height="41" rx="6.5" fill="#2fd08c" />
        <rect x="15.2" y="11.2" width="23.6" height="36.6" rx="4.6" fill="none" stroke="#fff" strokeOpacity="0.5" />
        <path d="M23.600 23.300v12.400a1.300 1.300 0 0 0 2 1.100l9.400-6.200a1.300 1.300 0 0 0 0-2.200l-9.400-6.200a1.300 1.300 0 0 0-2 1.100Z" fill="#04160d" />
      </g>
    </svg>
  );
}

type Which = 'all' | 'wizard' | 'canasta';
const WHICH: PlayOption<Which>[] = [{ value: 'all', label: 'Alle', color: '#2f5bd0', Icon: IconLayers }, PLAY.wizard, PLAY.canasta];

/** Farbe des Fadens an einer Partie */
const THREAD = { wizard: '#8465f7', canasta: '#1db7bf' } as const;

export function History() {
  const games = useStore((s) => s.games);
  const sessions = useStore((s) => s.sessions);
  const players = usePlayerMap();
  const [type, setType] = useState<Which>('all');
  const stage = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'all' | 'open' | 'finished'>('all');
  const [demo, setDemo] = useState(true);
  const [add, setAdd] = useState(false);
  const [sessionEdit, setSessionEdit] = useState<GameSession | null>(null);
  const hasDemo = games.some((g) => g.isDemo);
  const openN = games.filter((g) => g.status !== 'finished').length;
  const sMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const { bundle } = useCrossBundle();
  const nightOf = useMemo(() => new Map(bundle.extras.nights.flatMap((x) => x.games.map((g) => [g.gameId, x] as const))), [bundle]);
  const groups = useMemo(() => {
    const list = games
      .filter((g) => (type === 'all' || g.type === type) && (status === 'all' || (status === 'open' ? g.status !== 'finished' : g.status === 'finished')) && (demo || !hasDemo || !g.isDemo))
      .sort((a, b) => gameTime(b) - gameTime(a));
    type Group = { key: string; title: string; sub: string; date: string; games: Game[]; session?: GameSession };
    const by = new Map<string, Group>();
    // Offene Partien stehen für sich: Sie gehören zu keinem abgeschlossenen Abend und sollen ihn nicht nach oben ziehen
    const open: Group = { key: 'open', title: 'Laufend & pausiert', sub: '', date: '', games: list.filter((g) => g.status !== 'finished') };
    for (const g of list) {
      if (g.status !== 'finished') continue;
      const s = g.sessionId ? sMap.get(g.sessionId) : undefined;
      const night = nightDate(gameTime(g));
      const key = s ? s.id : `d-${night}`;
      let grp = by.get(key);
      if (!grp) {
        const date = s?.date ?? night;
        const day = new Date(`${date}T12:00:00`);
        grp = {
          key,
          title: s ? sessionName(s.name) : day.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
          sub: s ? eveningSub(s, day) : 'ohne Spielabend',
          date,
          games: [],
          session: s,
        };
        by.set(key, grp);
      }
      grp.games.push(g);
    }
    const nights = [...by.values()].sort((a, b) => b.date.localeCompare(a.date) || gameTime(b.games[0]!) - gameTime(a.games[0]!));
    return open.games.length ? [open, ...nights] : nights;
  }, [games, type, status, demo, hasDemo, sMap]);
  // Breite Fenster: zwei Spalten, jeder Abend kommt in die gerade kürzere, damit neben einem langen Abend keine Lücke bleibt
  const wide = useWide();
  const cols = useMemo(() => {
    if (!wide || groups.length < 2) return [groups];
    const out: (typeof groups)[] = [[], []];
    const len = [0, 0];
    for (const g of groups) {
      const k = len[0]! <= len[1]! ? 0 : 1;
      out[k]!.push(g);
      len[k]! += g.games.length + 1.2;
    }
    return out;
  }, [groups, wide]);
  const at = (v: Which) => WHICH.findIndex((x) => x.value === v);
  const plays = <Plays options={WHICH} value={type} onChange={(v) => swap(stage.current, at(v) > at(type) ? 'forward' : 'back', () => setType(v))} className={wide ? 'shrink-0' : 'w-full'} />;
  const more = (openN > 0 || status !== 'all' || hasDemo) && (
    <>
      {(openN > 0 || status !== 'all') && <Segmented value={status} onChange={setStatus} options={[{ value: 'all', label: 'Alle' }, { value: 'open', label: 'Offen' }, { value: 'finished', label: 'Beendet' }]} />}
      {hasDemo && <Segmented value={demo ? 'y' : 'n'} onChange={(v) => setDemo(v === 'y')} options={[{ value: 'y', label: 'mit Demo' }, { value: 'n', label: 'ohne Demo' }]} />}
    </>
  );
  return (
    <Page
      title="Verlauf"
      lights={type === 'all' ? undefined : LIGHTS[type]}
      shelf={
        games.length
          ? {
              bar: wide ? (
                <div className="mx-auto max-w-[1500px] px-5 pt-1 pb-1 safe-x">
                  <div className="rail flex w-fit max-w-full items-center gap-3 p-1.5">
                    {plays}
                    {more}
                  </div>
                </div>
              ) : (
                <div className="px-3 pt-1 pb-1.5 safe-x sm:px-5">{plays}</div>
              ),
            }
          : undefined
      }
      subtitle={`${count(games.length - openN, 'beendete Partie', 'beendete Partien')}${openN ? ` · ${openN} offen` : ''}`}
      actions={
        <Button size="sm" icon={<IconPlus size={18} />} onClick={() => setAdd(true)}>
          Nachtragen
        </Button>
      }
    >
      <Content>
        {!wide && more && <div className="mb-3 flex flex-wrap items-center gap-2">{more}</div>}
        <div ref={stage}>
          {groups.length === 0 ? (
            <Empty
              icon={<IconHistory size={32} />}
              title={games.length ? 'Keine Partie passt zum Filter' : 'Noch keine Partien'}
              hint={games.length ? undefined : 'Starte eine neue Partie über „Spielen“ oder trage eine schon gespielte nach.'}
            />
          ) : (
            <div className={cx('grid items-start gap-x-8', cols.length > 1 && 'grid-cols-2')}>
              {cols.map((col, ci) => (
                <div key={ci} className="flex min-w-0 flex-col gap-7">
                  {col.map((grp, gi) => {
                    const night = grp.key === 'open' ? undefined : nightOf.get(grp.games[0]!.id);
                    const recap = night && night.games.length > 1 ? night.key : null;
                    const champs = recap ? night!.standings.filter((x) => x.place === 1) : [];
                    return (
                      <section
                        key={grp.key}
                        className={cx('rise-in min-w-0', gi > 0 && 'thread')}
                        style={{ animationDelay: `${Math.min(gi, 8) * 60}ms`, '--gap': '28px', '--t0': THREAD[col[gi - 1]?.games.at(-1)?.type ?? 'wizard'], '--t1': '#8a4df0' } as React.CSSProperties}
                      >
                        <div className="mb-2.5 flex items-center gap-3">
                          {grp.key === 'open' ? (
                            <OpenTile />
                          ) : recap ? (
                            <button type="button" onClick={() => showRecap(recap)} className="press story-ring relative shrink-0 rounded-[18.5px] p-[4.5px]" aria-label={`Rückblick auf ${grp.title} abspielen`}>
                              <DayTile date={grp.date} className="shadow-[0_0_0_2.5px_var(--color-bg)]!" />
                              <span className="story-ring absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full text-white shadow-[0_0_0_2.5px_var(--color-bg)]" aria-hidden="true">
                                <IconPlayFill size={12} />
                              </span>
                            </button>
                          ) : (
                            <DayTile date={grp.date} />
                          )}
                          <span className="min-w-0 flex-1">
                            <h2 className="line-clamp-2 text-[17px] leading-tight font-bold text-ink">{grp.title}</h2>
                            <span className="mt-0.5 block text-xs text-muted">
                              {grp.sub && `${grp.sub} · `}
                              {count(grp.games.length, 'Partie', 'Partien')}
                            </span>
                            {champs.length > 0 && champs.length < 3 && (
                              <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-ink">
                                <Crown size={17} />
                                {champs.map((c) => (
                                  <Avatar key={c.playerId} player={players.get(c.playerId)} size={18} solid />
                                ))}
                                <span className="truncate">{champs.map((c) => players.get(c.playerId)?.name ?? '?').join(' & ')}</span>
                                <span className="font-normal whitespace-nowrap text-muted tnum">{fmtNum(champs[0]!.points, 2)} LP</span>
                              </span>
                            )}
                          </span>
                          {grp.session && (
                            <button type="button" aria-label={`${grp.title} bearbeiten`} onClick={() => setSessionEdit(grp.session!)} className="press hit flex h-10 w-10 shrink-0 items-center justify-center self-start rounded-xl text-dim hover:text-ink">
                              <IconPencil size={17} />
                            </button>
                          )}
                        </div>
                        <div className="flex flex-col gap-2">
                          {grp.games.map((g, i) => (
                            <div key={g.id} className="thread" style={{ '--t0': i ? THREAD[grp.games[i - 1]!.type] : grp.key === 'open' ? '#2fd08c' : '#8a4df0', '--t1': THREAD[g.type], '--gap': i ? '8px' : '10px' } as React.CSSProperties}>
                              <GameRow g={g} players={players} timeOnly={grp.key !== 'open' && nightDate(gameTime(g)) === grp.date} onClick={() => navigate(g.status === 'finished' ? { name: 'game', id: g.id } : { name: 'live', id: g.id })} />
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </Content>
      {sessionEdit && <SessionSheet key={sessionEdit.id} session={sessionEdit} onClose={() => setSessionEdit(null)} />}
      <Sheet open={add} onClose={() => setAdd(false)} title="Partie nachtragen">
        <p className="mb-3 text-sm leading-relaxed text-muted">Datum und Uhrzeit gibst du im nächsten Schritt an. Die Partie wird dann zeitlich richtig einsortiert, auch in der Elo-Berechnung.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="wizard" size="lg" icon={<IconWand size={20} />} onClick={() => navigate({ name: 'new', type: 'wizard', back: true })}>
            Wizard
          </Button>
          <Button variant="canasta" size="lg" icon={<IconCards size={20} />} onClick={() => navigate({ name: 'new', type: 'canasta', back: true })}>
            Canasta
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}

function CanastaDetail({ game }: { game: CanastaGame }) {
  const players = usePlayerMap();
  const d = derivedCanasta(game);
  const nameOf = (id: string) => players.get(id)?.name ?? '?';
  const labels = game.config.sides.map((_, i) => sideLabel(game.config, i, nameOf));
  const shorts = game.config.sides.map((side) => side.map((p) => players.get(p)?.initials ?? '?').join('/'));
  const colors = game.config.sides.map((s) => players.get(s[0] ?? '')?.color ?? '#64748B');
  const places = competitionPlaces(d.totals);
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Card title="Endstand" className="lg:col-span-2" bodyClass="p-2">
        {game.config.sides
          .map((_, i) => i)
          .sort((a, b) => d.ranks[a]! - d.ranks[b]!)
          .map((i) => (
            <div key={i} className="relative isolate flex min-h-15 items-center gap-2.5 overflow-hidden rounded-xl px-2">
              <span className="bar-grow absolute inset-y-1 left-0 -z-10 rounded-lg" style={{ width: `${Math.max(3, (Math.max(0, d.totals[i]!) / Math.max(1, ...d.totals)) * 100)}%`, background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${colors[i]} ${places[i] === 1 ? 42 : 24}%, transparent))` }} aria-hidden="true" />
              <PlaceMedal place={places[i]!} size={30} />
              <span className="flex -space-x-2">
                {game.config.sides[i]!.map((p) => (
                  <Avatar key={p} player={players.get(p)} size={32} solid className="shadow-[0_0_0_2px_var(--color-panel)]" />
                ))}
              </span>
              <span className={cx('min-w-0 flex-1 truncate', places[i] === 1 ? 'font-bold' : 'font-medium')}>{labels[i]}</span>
              <Num value={d.totals[i]!} format={fmtInt} intro className="num text-xl" />
            </div>
          ))}
      </Card>
      {d.hands.length > 0 && <CanastaWinProbCard game={game} labels={labels} shorts={shorts} colors={colors} height={190} />}
      <Card title="Punkteverlauf" className={d.hands.length > 0 ? undefined : 'lg:col-span-2'} bodyClass="p-3">
        <LineChart
          ariaLabel="Canasta-Punkteverlauf"
          series={labels.map((l, i) => ({ id: String(i), label: l, short: shorts[i], color: colors[i]!, values: d.series[i]! }))}
          xLabel={(i) => (i === 0 ? 'Start' : `H${i}`)}
          refLines={game.config.target ? [{ y: game.config.target, label: `Ziel ${fmtInt(game.config.target)}` }] : []}
        />
      </Card>
      <Card title="Hände" className="lg:col-span-2" bodyClass="p-0">
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] text-2xs font-medium text-dim">
                <th className="h-9 px-3 text-left">Hand</th>
                {labels.map((l, i) => (
                  <th key={l} className="px-3 text-right" title={l}>
                    <span className="sm:hidden">{shorts[i]}</span>
                    <span className="hidden sm:inline">{l}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.hands.map((h) => (
                <tr key={h.h} className="border-b border-white/[0.06]">
                  <td className="px-3 py-1.5 text-muted tnum">
                    <span className="block">{h.h + 1}</span>
                    <span className="block text-2xs font-medium text-dim">{h.isDetailed ? 'Detail' : 'Quick'}</span>
                  </td>
                  {h.scores.map((s, i) => (
                    <td key={i} className="px-3 py-1.5 text-right tnum">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        {h.outSide === i && <Badge tone="can">{h.outType === 'concealed' ? 'verdeckt' : 'aus'}</Badge>}
                        <span className={cx('font-medium', s >= 0 ? 'text-pos' : 'text-neg')}>{fmtSigned(s)}</span>
                      </span>
                      <span className="block text-xs text-dim">Σ {fmtInt(h.after[i]!)}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** Spieler-Leiste der Partie: jeder Chip öffnet das Spielerprofil (bei beendeten Partien mit Endplatz). */
/** Platz je Person (Gleichstand = gleicher Platz) */
function placesOf(game: Game): Map<string, number> {
  const placeOf = new Map<string, number>();
  if (game.type === 'wizard') {
    const pl = competitionPlaces(derivedWizard(game).totals);
    game.seats.forEach((pid, i) => placeOf.set(pid, pl[i] ?? 0));
  } else {
    const pl = competitionPlaces(derivedCanasta(game).totals);
    game.config.sides.forEach((side, i) => side.forEach((pid) => placeOf.set(pid, pl[i] ?? 0)));
  }
  return placeOf;
}

const byPlace = (game: Game, placeOf: Map<string, number>) => [...game.seats].sort((a, b) => (placeOf.get(a) ?? 99) - (placeOf.get(b) ?? 99));

function GamePlayers({ game, players }: { game: Game; players: Map<string, Player> }) {
  const placeOf = placesOf(game);
  const finished = game.status === 'finished';
  const ids = finished ? byPlace(game, placeOf) : game.seats;
  return (
    <div className="mb-3 flex flex-wrap gap-2" role="list" aria-label="Spieler dieser Partie">
      {ids.map((pid) => {
        const p = players.get(pid);
        const place = placeOf.get(pid);
        return (
          <button
            key={pid}
            type="button"
            role="listitem"
            onClick={() => openPlayer(pid)}
            aria-label={`Profil von ${p?.name ?? '?'}`}
            className="press flex min-h-12 items-center gap-2 rounded-full py-1 pr-3 pl-1.5 text-sm font-semibold shadow-[inset_0_1px_0_0_rgb(255_255_255/0.12)]"
            style={{ background: `linear-gradient(100deg, color-mix(in oklab, ${p?.color ?? '#64748B'} 36%, var(--color-panel)), color-mix(in oklab, ${p?.color ?? '#64748B'} 12%, var(--color-panel)))` }}
          >
            <Avatar player={p} size={36} solid />
            <span className="max-w-36 truncate">{p?.name ?? '?'}</span>
            {finished && place ? <PlaceMedal place={place} size={24} /> : null}
            <IconChevronRight size={14} className="text-muted" />
          </button>
        );
      })}
    </div>
  );
}

/** Kopf einer beendeten Partie: Titelbild, Siegerkarten, Endstand in einem Satz */
function GameHero({ game, players }: { game: Game; players: Map<string, Player> }) {
  const wiz = game.type === 'wizard';
  const order = gameOrder(game);
  const top = order.filter((x) => x.score === order[0]!.score);
  const winners = top.flatMap((x) => x.ids);
  const next = order.find((x) => x.score < order[0]!.score);
  const lead = top[0] && next ? top[0].score - next.score : 0;
  const arrive = useArrival<HTMLDivElement>(game.id, players.get(winners[0] ?? '')?.color);
  if (!top.length) return null;
  const several = winners.length > 1;
  return (
    <section className="cover-host hero-in relative isolate mb-4 overflow-hidden rounded-[28px] text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.3),0_30px_60px_-34px_#000]">
      <Cover type={game.type} bare className="-z-20" style={{ '--fx': several ? '112px' : '88px' } as React.CSSProperties} />
      <span className="win-light -z-10" style={{ '--c': players.get(winners[0]!)?.color ?? '#fff', right: several ? 112 : 88 } as React.CSSProperties} aria-hidden="true" />
      <div className="flex items-center gap-4 p-5 sm:p-7">
        <div className="min-w-0 flex-1">
          <span className="text-[13px] font-semibold text-white/80 tnum">
            {wiz ? 'Wizard' : 'Canasta'} · {gameProgress(game)}
          </span>
          <h2 className="display mt-1.5 text-[clamp(24px,7.4vw,34px)] break-words sm:text-[44px]">
            {winners.map((id) => players.get(id)?.name ?? '?').join(' & ')} {several ? 'gewinnen' : 'gewinnt'}
          </h2>
          <p className="mt-2 text-sm leading-snug text-white/85 tnum sm:text-base">
            <Num value={top[0]!.score} format={fmtInt} intro className="num text-lg text-white sm:text-xl" /> Punkte
            {next ? `, ${fmtInt(lead)} vor ${next.ids.map((id) => players.get(id)?.name ?? '?').join(' & ')}` : ''}
          </p>
          <Button size="sm" className="mt-4 !bg-black/35 !text-white" icon={<IconPlayFill size={14} />} onClick={() => showCeremony(game.id)}>
            Siegerehrung
          </Button>
        </div>
        <div ref={arrive} className="relative flex shrink-0 pr-1">
          {winners.slice(0, 3).map((id, i) => (
            <span key={id} className="deal-in relative" style={{ marginLeft: i ? -58 : 0, rotate: `${(i - (Math.min(3, winners.length) - 1) / 2) * 9 + (winners.length === 1 ? 5 : 0)}deg`, animationDelay: `${120 + i * 110}ms` }}>
              <PlayerCard player={players.get(id)} width={winners.length > 1 ? 96 : 108} foot={null} tilt />
            </span>
          ))}
          <span className="crown-in absolute -top-7 left-1/2 -translate-x-1/2">
            <Crown size={44} />
          </span>
        </div>
      </div>
    </section>
  );
}

export function GameDetail({ id }: { id: string }) {
  const game = useStore((s) => s.games.find((g) => g.id === id));
  const sessions = useStore((s) => s.sessions);
  const players = usePlayerMap();
  const [confirm, setConfirm] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  if (!game)
    return (
      <Page title="Partie" back={() => goBack({ name: 'history' })}>
        <Content>
          <Empty title="Partie nicht gefunden" />
        </Content>
      </Page>
    );
  const isW = game.type === 'wizard';
  return (
    <Page
      title={`${isW ? 'Wizard' : 'Canasta'} · ${fmtDateTime(gameTime(game))}`}
      subtitle={`${gameProgress(game)} · ${game.seats.length} Spieler`}
      back={() => goBack({ name: 'history' })}
      accent={isW ? 'wiz' : 'can'}
      actions={
        <IconButton label="Löschen" onClick={() => setConfirm(true)}>
          <IconTrash />
        </IconButton>
      }
    >
      <Content>
        {game.status === 'finished' && <GameHero game={game} players={players} />}
        <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {game.status === 'finished' && (
            <Button variant={isW ? 'wizard' : 'canasta'} className="col-span-2" icon={<IconTrophy size={18} />} onClick={() => showReport(game.id)}>
              Report-Card
            </Button>
          )}
          <Button
            icon={game.status === 'finished' ? <IconEdit size={18} /> : <IconPlay size={18} />}
            onClick={() => {
              if (game.status === 'paused') setGameStatus(game.id, 'active');
              navigate({ name: 'live', id: game.id });
            }}
          >
            {game.status === 'finished' ? (
              <>
                <span className="sm:hidden">Korrigieren</span>
                <span className="hidden sm:inline">Im Tracker korrigieren</span>
              </>
            ) : (
              'Fortsetzen'
            )}
          </Button>
          {canResume(game) && (
            <Button
              icon={<IconPlay size={18} />}
              onClick={() => {
                resumeFinished(game.id);
                toast('Die Partie läuft weiter und zählt erst nach ihrem Ende wieder');
                navigate({ name: 'live', id: game.id });
              }}
            >
              Weiterspielen
            </Button>
          )}
          <Button icon={<IconCalendar size={18} />} onClick={() => setDateOpen(true)}>
            Datum ändern
          </Button>
          <label className="col-span-2 flex min-h-12 min-w-0 items-center gap-2 text-sm text-muted">
            Spielabend
            <select
              value={game.sessionId ?? ''}
              onChange={(e) => {
                updateGame(game.id, (g) => ({ ...g, sessionId: e.target.value || null, updatedAt: Date.now() }), { undo: false });
                toast('Spielabend zugeordnet', 'pos');
              }}
              className="h-12 min-w-0 flex-1 well px-3 text-ink sm:max-w-72"
            >
              <option value="">– keiner –</option>
              {[...sessions]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {sessionLine(s)}
                  </option>
                ))}
            </select>
          </label>
          <div className="col-span-2 flex flex-wrap items-center gap-2 empty:hidden">
            {game.isDemo && <Badge tone="muted">Demo</Badge>}
            {game.endedEarly && <Badge tone="warn">vorzeitig beendet</Badge>}
            {game.type === 'canasta' && <Badge tone="can">{game.config.mode === 'teams' ? 'Partner' : 'Einzel'} · Ziel {game.config.target ? fmtInt(game.config.target) : 'Open End'}</Badge>}
          </div>
        </div>
        <GamePlayers game={game} players={players} />
        {game.status === 'finished' && <EloBelegCard key={game.id} game={game} order={byPlace(game, placesOf(game))} className="mb-3" />}
        {game.type === 'wizard' ? (
          <div className={cx('grid grid-cols-1 gap-3')}>
            <WizardTelemetry game={game} players={players} />
          </div>
        ) : (
          <CanastaDetail game={game} />
        )}
      </Content>
      {dateOpen && <GameDateSheet game={game} onClose={() => setDateOpen(false)} />}
      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Partie löschen?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              icon={<IconTrash size={18} />}
              onClick={() => {
                deleteGame(game.id);
                setConfirm(false);
                toast('Partie gelöscht');
                navigate({ name: 'history' });
              }}
            >
              Endgültig löschen
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Die Partie und alle zugehörigen Runden werden dauerhaft entfernt. Elo und Statistiken werden neu berechnet.</p>
      </Sheet>
    </Page>
  );
}
