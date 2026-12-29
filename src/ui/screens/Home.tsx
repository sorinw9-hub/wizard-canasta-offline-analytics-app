import { useMemo, useState } from 'react';
import type { H2HCell } from '../../analytics/crossAnalytics';
import type { GameNight } from '../../analytics/crossExtras';
import { derivedCanasta, derivedWizard, gameTime, type Prepared } from '../../analytics/prepare';
import { ELO_TRACKS, eloLadder, type EloTrack } from '../../analytics/eloViews';
import type { Game, Player } from '../../domain/types';
import { count, nightDay, sessionName } from '../../analytics/format';
import { showReport, updateSettings, useStore } from '../../store/store';
import { Content, Page } from '../components/layout';
import { Avatar, Badge, Button, Card, cx, Empty, fmtDate, fmtDateTime, fmtElo, fmtInt, fmtNum, SectionTitle, Sheet } from '../components/ui';
import { Cover, Crown, GameTile, LeagueCrest, Logo, Medal, medalTier, Rosette } from '../components/art';
import { Podium, type PodiumItem } from '../components/Podium';
import { leagueOf } from '../../analytics/league';
import { EloRaceCard, TrackTabs } from './analytics/EloCards';
import { H2HDetail } from '../components/Duel';
import { ACH_ICON } from './PlayerProfile';
import { IconChevronRight, IconPencil, IconPlay, IconShare, IconTrophy, IconUsers } from '../components/icons';
import { useBackupDue, useBackupThreshold, useCrossBundle, usePlayerMap, useUnexportedCount } from '../hooks';
import { Num } from '../motion';
import { navigate, openPlayer } from '../nav';
import { LiveStage, resumeGame } from './home/LiveStage';
import { Stories } from './home/Stories';

export function gameProgress(g: Game): string {
  if (g.type === 'wizard') return g.status === 'finished' ? count(g.rounds.length, 'Runde', 'Runden') : `Runde ${Math.min(g.rounds.length + 1, g.config.rounds)}/${g.config.rounds}`;
  return `${count(g.hands.length, 'Hand', 'Hände')}${g.config.target ? ` · Ziel\u00A0${fmtInt(g.config.target)}` : ' · Open End'}`;
}

/** Parteien einer Partie, beste zuerst; leer, solange nichts gespielt ist */
export function gameOrder(g: Game): { ids: string[]; score: number; rank: number }[] {
  if (g.type === 'wizard') {
    if (!g.rounds.length) return [];
    const d = derivedWizard(g);
    return g.seats.map((id, s) => ({ ids: [id], score: d.totals[s]!, rank: d.ranks[s]! })).sort((a, b) => b.score - a.score);
  }
  if (!g.hands.length) return [];
  const d = derivedCanasta(g);
  return g.config.sides.map((ids, i) => ({ ids, score: d.totals[i]!, rank: d.ranks[i]! })).sort((a, b) => b.score - a.score);
}

/** Führende(r) bzw. Sieger einer Partie als Text */
export function leaderText(g: Game, players: Map<string, Player>): { label: string; score: number; ids: string[] } | null {
  const order = gameOrder(g);
  if (!order.length) return null;
  const nameOf = (id: string) => players.get(id)?.name ?? '?';
  const top = order.filter((x) => x.score === order[0]!.score);
  return { label: top.map((x) => x.ids.map(nameOf).join(' & ')).join(g.type === 'wizard' ? ' & ' : ' / '), score: order[0]!.score, ids: top.flatMap((x) => x.ids) };
}

/** Partie in einer Liste: Sieger groß, alle anderen klein daneben. `timeOnly`: unter einem Spielabend steht das Datum schon darüber. */
export function GameRow({ g, players, onClick, right, timeOnly }: { g: Game; players: Map<string, Player>; onClick: () => void; right?: React.ReactNode; timeOnly?: boolean }) {
  const order = gameOrder(g);
  const lead = leaderText(g, players);
  const done = g.status === 'finished';
  const when = timeOnly ? new Date(gameTime(g)).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : fmtDateTime(gameTime(g));
  const others = (order.length ? order.flatMap((x) => x.ids) : g.seats).filter((id) => !lead || !lead.ids.includes(id));
  // Licht in der Farbe der Person, die gewonnen hat, bei Teams in beiden Farben
  const [c0, c1] = lead && done ? lead.ids.map((id) => players.get(id)?.color) : [];
  return (
    <button type="button" onClick={onClick} className={cx('press well group relative isolate flex min-h-18 w-full items-center gap-3 overflow-hidden py-2.5 pr-3 pl-2.5 text-left', c0 && 'row-lit')} style={c0 ? ({ '--c': c0, '--c2': c1 ?? c0 } as React.CSSProperties) : undefined}>
      {c0 && lead && (
        <span className="absolute inset-y-0 right-0 -z-10 w-1/2 overflow-hidden [mask-image:linear-gradient(to_left,#000,transparent)]" aria-hidden="true">
          <Rosette id={lead.ids[0]!} className="row-rosette -right-10 top-1/2 aspect-square w-56 -translate-y-1/2" />
        </span>
      )}
      <GameTile type={g.type} size={46} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          {lead ? (
            <>
              <span className="flex shrink-0 -space-x-1.5">
                {lead.ids.slice(0, 4).map((id) => (
                  <Avatar key={id} player={players.get(id)} size={24} solid className="ring-2 ring-surface" />
                ))}
              </span>
              <span className="truncate text-[15px] font-bold">{lead.label}</span>
              {done && <Crown size={17} />}
            </>
          ) : (
            <span className="truncate text-[15px] font-bold">{g.type === 'wizard' ? 'Wizard' : 'Canasta'}</span>
          )}
          {g.status === 'paused' && <Badge tone="warn">pausiert</Badge>}
          {g.status === 'active' && <Badge tone="pos">läuft</Badge>}
          {g.isDemo && <Badge tone="muted">Demo</Badge>}
        </span>
        <span className="mt-1 flex items-center gap-2 text-xs text-muted">
          <span className="truncate tnum">
            {lead ? `${g.type === 'wizard' ? 'Wizard' : 'Canasta'} · ` : ''}
            {done && g.type === 'canasta' ? count(g.hands.length, 'Hand', 'Hände') : gameProgress(g)}
            {g.endedEarly ? ' · vorzeitig beendet' : ''} · {when}
            {timeOnly && <span className="max-[379px]:hidden"> Uhr</span>}
          </span>
          <span className="ml-auto hidden shrink-0 gap-1 pr-1 sm:flex">
            {others.slice(0, 6).map((id) => (
              <Avatar key={id} player={players.get(id)} size={22} solid className="opacity-75" />
            ))}
          </span>
        </span>
      </span>
      {right ?? (lead && <span className="num shrink-0 text-xl">{fmtInt(lead.score)}</span>)}
      <IconChevronRight size={18} className={cx('shrink-0 text-dim transition-transform duration-300 group-hover:translate-x-0.5', !!right && 'max-sm:hidden')} />
    </button>
  );
}

/** Einstieg für Partien, die schon gespielt sind (z. B. mit Zettel und Stift) */
export function BackfillRow({ className }: { className?: string }) {
  return (
    <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 card py-2 pr-2 pl-4', className)}>
      <span className="flex min-w-0 flex-1 basis-52 items-center gap-2.5 text-sm">
        <IconPencil size={18} className="shrink-0 text-dim" />
        <span className="min-w-0">
          <span className="font-semibold text-ink">Schon gespielt?</span> <span className="text-muted">Vom Zettel nachtragen</span>
        </span>
      </span>
      <span className="flex gap-1.5">
        <Button size="sm" onClick={() => navigate({ name: 'new', type: 'wizard', back: true })}>
          Wizard
        </Button>
        <Button size="sm" onClick={() => navigate({ name: 'new', type: 'canasta', back: true })}>
          Canasta
        </Button>
      </span>
    </div>
  );
}

/** Titelbild als Startknopf */
function GameCover({ type, name, sub }: { type: 'wizard' | 'canasta'; name: string; sub: string }) {
  return (
    <button
      type="button"
      data-cover={type}
      onClick={() => navigate({ name: 'new', type })}
      className="cover-host press @container relative isolate flex h-50 flex-col justify-end overflow-hidden rounded-3xl p-3.5 text-left text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.28),0_24px_44px_-28px_#000] sm:h-56 sm:p-5"
      style={{ background: type === 'wizard' ? '#170d3f' : '#032a35' }}
    >
      {/* Schmal steht das Motiv oben und der Text darunter, breit liegt der Text links daneben */}
      <span className="cover-art absolute inset-x-0 top-0 -z-10 h-[67%] [mask-image:linear-gradient(to_bottom,#000_66%,transparent)] @[400px]:h-full @[400px]:[mask-image:none]" aria-hidden="true">
        <Cover type={type} />
      </span>
      <span className="display text-[clamp(17px,4.9vw,20px)] whitespace-nowrap @[270px]:text-[25px] @[560px]:text-[32px]">
        <span className="block text-[0.68em] font-semibold tracking-normal text-white/85">Neues </span>
        {name}
      </span>
      <span className="mt-1 text-xs leading-snug text-white/80 @[270px]:text-sm @[400px]:max-w-[44%]">{sub}</span>
    </button>
  );
}

/** Siegertreppe der Elo mit allen weiteren Plätzen darunter */
function HallOfFame({ prep, players, isActive, now }: { prep: Prepared; players: Map<string, Player>; isActive: (id: string) => boolean; now: number }) {
  const [track, setTrack] = useState<EloTrack>('combo');
  const available = useMemo(() => new Set(ELO_TRACKS.filter((t) => eloLadder(prep, t.key, now, isActive).length > 0).map((t) => t.key)), [prep, now, isActive]);
  const rows = useMemo(() => eloLadder(prep, track, now, isActive), [prep, track, now, isActive]);
  const meta = ELO_TRACKS.find((t) => t.key === track)!;
  const name = (id: string) => players.get(id)?.name ?? '?';
  const items = rows.slice(0, 3).map<PodiumItem>((r) => ({
    key: r.playerId,
    ids: [r.playerId],
    place: r.rank,
    label: name(r.playerId),
    main: <Num value={r.r} format={fmtElo} intro ms={1000} />,
    sub: count(r.games, 'Partie', 'Partien'),
    aria: `Platz ${r.rank}: ${name(r.playerId)}, ${meta.label}-Elo ${fmtElo(r.r)}. Profil öffnen`,
    elo: r.r,
    provisional: r.provisional,
  }));
  return (
    <Card title="Hall of Fame" info={meta.info} n={rows.length} subtitle={`${meta.label}-Elo · antippen für das Profil`} actions={available.size > 1 ? <TrackTabs value={track} onChange={setTrack} available={available} /> : undefined} className="overflow-hidden">
      <Podium key={track} items={items} players={players} start={prep.eloStart} onSelect={(x) => openPlayer(x.key)} className="pt-1" />
      {rows.length > 3 && (
        <div className="mt-4 flex flex-col gap-1">
          {rows.slice(3, 8).map((r, i) => {
            const league = leagueOf(r.r, prep.eloStart);
            return (
              <button key={`${track}-${r.playerId}`} type="button" onClick={() => openPlayer(r.playerId)} className="press rise-in well flex min-h-12 items-center gap-2.5 px-3 text-left" style={{ animationDelay: `${i * 60}ms` }}>
                <span className="num w-5 text-center text-sm text-muted">{r.rank}</span>
                <Avatar player={players.get(r.playerId)} size={28} solid />
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{name(r.playerId)}</span>
                <span className="hidden text-xs text-dim tnum sm:block">{count(r.games, 'Partie', 'Partien')}</span>
                <LeagueCrest league={league} size={22} />
                <span className="num w-12 text-right text-[17px]">{fmtElo(r.r)}</span>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/** Letzter Spielabend mit Liga-Punkten als Balken */
function LastNight({ night, players }: { night: GameNight; players: Map<string, Player> }) {
  const max = Math.max(0.01, ...night.standings.map((x) => x.points));
  return (
    <Card
      title={sessionName(night.label)}
      info="nights"
      n={night.games.length}
      subtitle={[nightDay(night.label, night.date), night.wizard ? `${night.wizard}× Wizard` : '', night.canasta ? `${night.canasta}× Canasta` : ''].filter(Boolean).join(' · ')}
      bodyClass="px-2 pb-2"
    >
      {night.standings.slice(0, 6).map((st, i) => {
        const p = players.get(st.playerId);
        const lead = st.place === 1;
        return (
          <button key={st.playerId} type="button" onClick={() => openPlayer(st.playerId)} className={cx('press relative isolate flex w-full items-center gap-2.5 overflow-hidden rounded-xl px-2 text-left', lead ? 'min-h-15' : 'min-h-12')}>
            <span className="bar-grow absolute inset-y-1 left-0 -z-10 rounded-lg" style={{ width: `${Math.max(4, (st.points / max) * 100)}%`, background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${p?.color ?? '#64748B'} ${lead ? 42 : 24}%, transparent))`, animationDelay: `${i * 70}ms` }} aria-hidden="true" />
            <span className="flex w-7 justify-center">{lead ? <Crown size={26} /> : <span className="num text-sm text-muted">{st.place}</span>}</span>
            <Avatar player={p} size={lead ? 38 : 28} solid />
            <span className={cx('min-w-0 flex-1 truncate', lead ? 'text-base font-bold' : 'text-[15px] font-medium')}>{p?.name ?? '?'}</span>
            <span className="text-xs text-muted tnum">
              {fmtNum(st.wins, Number.isInteger(st.wins) ? 0 : 1)} {st.wins === 1 ? 'Sieg' : 'Siege'}
            </span>
            <span className="w-18 text-right">
              <span className={cx('num', lead ? 'text-xl' : 'text-[17px]')}>{fmtNum(st.points, 2)}</span> <span className="text-2xs text-muted">LP</span>
            </span>
          </button>
        );
      })}
    </Card>
  );
}

export function Home() {
  const games = useStore((s) => s.games);
  const playersList = useStore((s) => s.players);
  const players = usePlayerMap();
  const { prep, bundle, ach } = useCrossBundle();
  const backupDue = useBackupDue();
  const backupEvery = useBackupThreshold();
  const cloud = useStore((s) => s.persistence) === 'cloud';
  const unexported = useUnexportedCount();
  const [duel, setDuel] = useState<H2HCell | null>(null);
  const open = useMemo(() => games.filter((g) => g.status !== 'finished').sort((a, b) => b.updatedAt - a.updatedAt), [games]);
  const recent = useMemo(() => games.filter((g) => g.status === 'finished').sort((a, b) => gameTime(b) - gameTime(a)).slice(0, 5), [games]);
  const activePlayers = playersList.filter((p) => !p.archived);
  const isActive = useMemo(() => (id: string) => !!players.get(id) && !players.get(id)!.archived, [players]);
  // Auf die Bühne kommt die zuletzt gespielte Partie, in der schon etwas passiert ist
  const stage = open.find((g) => (g.type === 'wizard' ? g.rounds.length : g.hands.length) > 0) ?? null;
  const others = open.filter((g) => g !== stage);

  const ladder = useMemo(() => eloLadder(prep, 'combo', bundle.now, isActive), [prep, bundle.now, isActive]);
  const lastNight = bundle.extras.nights[0] ?? null;
  const rivalry = bundle.extras.rivalries.find((r) => isActive(r.a) && isActive(r.b)) ?? null;
  const form = useMemo(() => bundle.form.filter((f) => isActive(f.playerId)), [bundle, isActive]);
  const feed = useMemo(
    () =>
      [...ach.entries()]
        .flatMap(([pid, list]) => list.filter((a) => a.unlocked && a.t !== null).map((a) => ({ pid, a })))
        .filter((x) => isActive(x.pid))
        .sort((x, y) => (y.a.t ?? 0) - (x.a.t ?? 0) || x.a.rarity - y.a.rarity)
        .slice(0, 5),
    [ach, isActive],
  );
  const finished = bundle.set.wizard.length + bundle.set.canasta.length;
  const unlockedTotal = [...ach.values()].reduce((a, l) => a + l.filter((x) => x.unlocked).length, 0);
  const tallies = [
    ['Partien', finished],
    ['Spielabende', bundle.extras.nights.length],
    ['Wizard-Runden', bundle.wizard.rounds],
    ['Canasta-Hände', bundle.canasta.hands],
    ['Personen', new Set(bundle.parts.map((x) => x.playerId)).size],
    ['Erfolge', unlockedTotal],
  ] as const;

  return (
    <Page
      title={
        <span className="flex items-center gap-2.5">
          <span data-logo className="block lg:hidden">
            <Logo size={36} />
          </span>
          Stichwerk
        </span>
      }
    >
      <Content>
        {backupDue && (
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-warn/12 px-4 py-3 text-sm shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-warn)_32%,transparent)]">
            <IconShare size={20} className="shrink-0 text-warn" />
            <span className="min-w-0 flex-1 basis-56 text-ink">
              <b className="text-warn">{count(unexported, 'Partie ist', 'Partien sind')} noch ohne Backup.</b>{' '}
              {cloud ? 'Sie liegen in deinem Claude-Konto. Eine eigene Kopie schützt vor versehentlichem Löschen.' : 'Der Browser kann gespeicherte Daten löschen, zum Beispiel wenn der Platz knapp wird.'}
            </span>
            <span className="ml-auto flex gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => updateSettings({ backupSnooze: unexported + backupEvery - 1 })}>
                Später
              </Button>
              <Button size="sm" onClick={() => navigate({ name: 'settings' }, { reset: true })}>
                Jetzt sichern
              </Button>
            </span>
          </div>
        )}
        {stage && <LiveStage key={stage.id} g={stage} prep={prep} players={players} />}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          <GameCover type="wizard" name="Wizard-Spiel" sub="Ansagen und Stiche, 3 bis 6 Personen" />
          <GameCover type="canasta" name="Canasta-Spiel" sub="Einzeln oder in Teams, 2v2 und 3v3" />
        </div>
        {others.length > 0 && (
          <div className="mt-2.5 flex flex-col gap-2">
            {others.map((g) => (
              <GameRow
                key={g.id}
                g={g}
                players={players}
                onClick={() => resumeGame(g)}
                right={
                  <span className="btn flex shrink-0 items-center gap-1.5 rounded-xl bg-raised px-3 py-3 text-sm font-semibold sm:py-2">
                    <IconPlay size={15} /> <span className="max-sm:sr-only">{g.status === 'paused' ? 'Fortsetzen' : 'Öffnen'}</span>
                  </span>
                }
              />
            ))}
          </div>
        )}
        <BackfillRow className="mt-2.5" />

        {activePlayers.length === 0 && (
          <div className="mt-4">
            <Empty
              icon={<IconUsers size={32} />}
              title="Noch niemand dabei"
              hint="Lege die Mitspielenden an oder lade die Demo-Daten (36 Partien, 6 Personen), um alle Auswertungen gleich auszuprobieren."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="primary" onClick={() => navigate({ name: 'players' }, { reset: true })}>
                    Spieler anlegen
                  </Button>
                  <Button onClick={() => navigate({ name: 'settings' }, { reset: true })}>Demo-Daten</Button>
                </div>
              }
            />
          </div>
        )}

        {finished > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-x-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              {ladder.length >= 2 && <HallOfFame prep={prep} players={players} isActive={isActive} now={bundle.now} />}
              <EloRaceCard prep={prep} players={players} isActive={isActive} autoplay />
              <div>
                <SectionTitle
                  right={
                    <Button size="sm" variant="ghost" onClick={() => navigate({ name: 'history' }, { reset: true })}>
                      Alle
                    </Button>
                  }
                >
                  Letzte Partien
                </SectionTitle>
                <div className="flex flex-col gap-2">
                  {recent.map((g) => (
                    <GameRow key={g.id} g={g} players={players} onClick={() => navigate({ name: 'game', id: g.id })} />
                  ))}
                  {recent[0] && (
                    <Button block icon={<IconTrophy size={18} />} onClick={() => showReport(recent[0]!.id)}>
                      Letzte Report-Card
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <div className="flex min-w-0 flex-col max-lg:mt-8">
              <SectionTitle>Storylines</SectionTitle>
              <Stories night={bundle.extras.nights.find((n) => n.games.length > 1) ?? null} form={form} rivalry={rivalry} ladder={ladder} start={prep.eloStart} players={players} onDuel={setDuel} />
              {lastNight && (
                <>
                  <SectionTitle>Letzter Spielabend</SectionTitle>
                  <LastNight night={lastNight} players={players} />
                </>
              )}
              {feed.length > 0 && (
                <>
                  <SectionTitle>Neueste Erfolge</SectionTitle>
                  <Card bodyClass="p-2">
                    {feed.map(({ pid, a }) => {
                      const Icon = ACH_ICON[a.icon];
                      return (
                        <button key={`${pid}-${a.key}`} type="button" onClick={() => openPlayer(pid)} className="press flex min-h-16 w-full items-center gap-3 rounded-xl px-1.5 text-left hover:bg-raised/40">
                          <Medal tier={medalTier(a.rarity)} size={48}>
                            <Icon size={22} />
                          </Medal>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-bold">{a.title}</span>
                            <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
                              <Avatar player={players.get(pid)} size={18} solid /> {players.get(pid)?.name} · {a.t !== null ? fmtDate(a.t) : ''}
                            </span>
                          </span>
                          {a.rarity <= 34 && <Badge tone="warn">selten</Badge>}
                        </button>
                      );
                    })}
                  </Card>
                </>
              )}
            </div>
          </div>
        )}

        {finished > 0 && (
          <div className="card mt-6 grid grid-cols-3 gap-x-2 gap-y-4 p-4 sm:grid-cols-6">
            {tallies.map(([l, v]) => (
              <div key={l} className="flex min-w-0 flex-col items-center text-center">
                <Num value={v} format={fmtInt} intro className="num text-2xl" />
                <span className="mt-0.5 text-xs text-muted">{l}</span>
              </div>
            ))}
          </div>
        )}
      </Content>
      <Sheet open={!!duel} onClose={() => setDuel(null)} title={duel ? `${players.get(duel.a)?.name ?? '?'} vs. ${players.get(duel.b)?.name ?? '?'}` : ''} wide>
        {duel && (
          <H2HDetail
            cell={duel}
            players={players}
            openGame={(id) => {
              setDuel(null);
              navigate({ name: 'game', id });
            }}
          />
        )}
      </Sheet>
    </Page>
  );
}
