import { useMemo, useRef, useState } from 'react';
import { ELO_TRACKS, eloLadder, eloMatchups, eloTimeline, type EloTrack, type LadderEntry } from '../../../analytics/eloViews';
import type { Prepared } from '../../../analytics/prepare';
import type { Player } from '../../../domain/types';
import { sideLabel } from '../../../engine/canasta';
import { Heatmap } from '../../charts/charts';
import { RatingLadder, type LadderItem } from '../../charts/elo';
import { EloRace } from '../../charts/race';
import { Avatar, Card, cx, fmtDate, fmtPct, InfoTip, usePill } from '../../components/ui';
import { openPlayer } from '../../nav';

export function TrackTabs({ value, onChange, available }: { value: EloTrack; onChange: (t: EloTrack) => void; available?: Set<EloTrack> }) {
  const box = useRef<HTMLDivElement>(null);
  const tracks = ELO_TRACKS.filter((t) => !available || available.has(t.key));
  const pill = usePill(box, '[aria-pressed="true"]', `${value}|${tracks.length}`);
  return (
    <div ref={box} className="well relative flex p-1" role="group" aria-label="Elo-Wertung wählen">
      {pill && <span className="pill absolute top-0 left-0 rounded-[0.7rem]" style={pill} aria-hidden="true" />}
      {tracks.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-pressed={value === t.key}
          aria-label={`${t.label}-Elo`}
          onClick={() => onChange(t.key)}
          className={cx('press hit-y z-[1] min-h-9 min-w-11 rounded-[0.7rem] px-2.5 text-xs font-semibold', value === t.key ? 'text-ink' : 'text-muted')}
        >
          {t.short}
        </button>
      ))}
    </div>
  );
}

/** So viele Linien bleiben im Rennen unterscheidbar */
const RACE_MAX = 9;

/** Elo-Rennen zum Abspielen: Alle starten bei 1500 und fahren Partie für Partie auseinander. */
export function EloRaceCard({ prep, players, isActive, className, autoplay }: { prep: Prepared; players: Map<string, Player>; isActive: (id: string) => boolean; className?: string; autoplay?: boolean }) {
  const [track, setTrack] = useState<EloTrack>('combo');
  const available = useMemo(() => new Set(ELO_TRACKS.filter((t) => eloTimeline(prep, t.key).games.length > 0).map((t) => t.key)), [prep]);
  const timeline = useMemo(() => {
    const all = eloTimeline(prep, track);
    const paths = all.paths
      .filter((x) => isActive(x.playerId))
      .map((x) => ({ x, n: x.played.filter(Boolean).length }))
      .sort((a, b) => b.n - a.n)
      .slice(0, RACE_MAX)
      .map(({ x }) => x);
    return { ...all, paths };
  }, [prep, track, players]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = useMemo(() => {
    const m = new Map<string, { game: string; win: string }>();
    const name = (id: string) => players.get(id)?.name ?? '?';
    for (const e of prep.wizard) m.set(e.g.id, { game: 'Wizard', win: e.g.seats.filter((_, s) => e.d.ranks[s] === Math.min(...e.d.ranks)).map(name).join(' & ') });
    for (const e of prep.canasta) m.set(e.g.id, { game: 'Canasta', win: e.g.config.sides.map((_, i) => i).filter((i) => e.d.ranks[i] === Math.min(...e.d.ranks)).map((i) => sideLabel(e.g.config, i, name)).join(' & ') });
    return m;
  }, [prep, players]);
  const n = timeline.games.length;
  if (n < 2 || timeline.paths.length < 2) return null;
  return (
    <Card className={className} jump="Elo-Rennen" title="Elo-Rennen" info={ELO_TRACKS.find((t) => t.key === track)!.info} n={n} subtitle={`Alle starten bei ${timeline.start}, Partie für Partie zum Abspielen`} actions={available.size > 1 ? <TrackTabs value={track} onChange={setTrack} available={available} /> : undefined}>
      <EloRace
        key={track}
        timeline={timeline}
        players={players}
        autoplay={autoplay}
        onSelect={(id) => openPlayer(id)}
        caption={(i) => {
          const g = timeline.games[i - 1];
          const x = g && info.get(g.gameId);
          return g ? (
            <>
              <span className="block truncate font-semibold text-ink">{x ? `Sieg: ${x.win}` : `Partie ${i}`}</span>
              <span className="block truncate tnum">
                Partie {i} von {n} · {x ? `${x.game} · ` : ''}
                {fmtDate(g.t)}
              </span>
            </>
          ) : (
            <>
              <span className="block font-semibold text-ink">Start</span>
              <span className="block">Alle stehen bei {timeline.start}</span>
            </>
          );
        }}
      />
    </Card>
  );
}

export const ladderItems = (rows: readonly LadderEntry[], players: Map<string, Player>): LadderItem[] =>
  rows.map((r) => ({
    id: r.playerId,
    player: players.get(r.playerId),
    name: players.get(r.playerId)?.name ?? '?',
    color: players.get(r.playerId)?.color ?? '#64748B',
    r: r.r,
    rd: r.rd,
    lo95: r.lo95,
    hi95: r.hi95,
    games: r.games,
    provisional: r.provisional,
    rank: r.rank,
    nextName: r.nextId ? (players.get(r.nextId)?.name ?? '?') : null,
    pNext: r.pNext,
  }));

/**
 * Elo 4.0: Rangliste mit Unsicherheit + Matchup-Matrix (P(Zeile vor Spalte), P(wirklich stärker)).
 */
export function EloLadderCard({
  prep,
  players,
  now,
  eligibleIds,
  className,
  onPair,
}: {
  prep: Prepared;
  players: Map<string, Player>;
  now: number;
  eligibleIds?: Set<string>;
  className?: string;
  /** Antippen einer Matrix-Zelle (z. B. Head-to-Head öffnen) */
  onPair?: (a: string, b: string) => void;
}) {
  const [track, setTrack] = useState<EloTrack>('combo');
  const active = (id: string) => !!players.get(id) && !players.get(id)!.archived && (!eligibleIds || eligibleIds.has(id));
  const rows = useMemo(() => eloLadder(prep, track, now, active), [prep, track, now, players, eligibleIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const matchups = useMemo(() => eloMatchups(rows), [rows]);
  const items = ladderItems(rows, players);
  const info = ELO_TRACKS.find((t) => t.key === track)!.info;
  const provisional = rows.filter((r) => r.provisional).length;
  const matrixRows = rows.slice(0, 8);
  return (
    <>
      <Card
        className={cx('md:col-span-2', className)}
        jump="Elo"
        title="Elo-Rangliste"
        info="eloSigma"
        n={rows.length}
        subtitle={`${ELO_TRACKS.find((t) => t.key === track)!.label}-Elo mit Unsicherheit${provisional ? ` · ${provisional} vorläufig` : ''}`}
        actions={<TrackTabs value={track} onChange={setTrack} />}
      >
        <RatingLadder items={items} start={prep.eloStart} onSelect={(id) => openPlayer(id)} ariaLabel={`Elo-Rangliste ${track} mit Unsicherheitsbereichen`} />
        <p className="mt-3 text-xs leading-relaxed text-dim">
          Überlappen sich die Berge stark, ist die Reihenfolge noch nicht belastbar. Wie sicher jemand wirklich stärker ist als die nächste Person, zeigt das Spielerprofil (antippen; mit Maus auch der Hover-Tipp). So wird das {ELO_TRACKS.find((t) => t.key === track)!.label}-Elo berechnet:{' '}
          <span className="inline-block align-middle">
            <InfoTip k={info} n={rows.length} />
          </span>
        </p>
      </Card>
      <Card className="md:col-span-2 xl:col-span-1" title="Matchup-Matrix" info="eloMatchup" n={matrixRows.length} subtitle="groß: Chance Zeile vor Spalte · klein: Zeile wirklich stärker" actions={<TrackTabs value={track} onChange={setTrack} />}>
        {matrixRows.length >= 2 ? (
          <Heatmap
            rows={matrixRows.map((r) => ({
              id: r.playerId,
              label: (
                <span className="flex items-center justify-end gap-1.5">
                  <span className="max-w-[72px] truncate">{players.get(r.playerId)?.name ?? '?'}</span>
                  <Avatar player={players.get(r.playerId)} size={22} />
                </span>
              ),
            }))}
            cols={matrixRows.map((r) => ({ id: r.playerId, label: <Avatar player={players.get(r.playerId)} size={24} /> }))}
            cell={(a, b) => {
              const m = matchups.get(`${a}|${b}`);
              return m ? { value: (m.ahead - 0.5) * 4, text: fmtPct(m.ahead * 100, 0), sub: fmtPct(m.stronger * 100, 0) } : null;
            }}
            onCell={(a, b) => (onPair ? onPair(a, b) : openPlayer(a))}
            ariaLabel="Matchup-Matrix: Chance, dass die Zeile vor der Spalte landet, und Sicherheit, dass sie wirklich stärker ist"
          />
        ) : (
          <p className="py-6 text-center text-sm text-dim">Mindestens zwei Spieler mit Partien nötig</p>
        )}
        {rows.length > matrixRows.length && <p className="mt-2 text-xs text-dim">Die 8 bestbewerteten Spieler.</p>}
      </Card>
    </>
  );
}
