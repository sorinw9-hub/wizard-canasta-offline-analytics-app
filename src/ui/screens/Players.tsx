import { useMemo, useState } from 'react';
import { suggestInitials } from '../../domain/initials';
import { eloLadder } from '../../analytics/eloViews';
import { playerRecords, type Tally } from '../../analytics/records';
import type { Player } from '../../domain/types';
import { addPlayer, deletePlayer, EXTRA_COLORS, nextPlayerColor, PLAYER_COLORS, updatePlayer, useStore } from '../../store/store';
import { Content, Page } from '../components/layout';
import { Medal, Sunburst } from '../components/art';
import { PlayerCard } from '../components/PlayerCard';
import { RecordLine } from '../components/Record';
import { Badge, Button, cx, Empty, fmtElo, fmtNum, IconButton, Segmented, Sheet, TextField, toast } from '../components/ui';
import { IconCheck, IconEdit, IconFlame, IconPlus, IconTrash, IconUsers } from '../components/icons';
import { useCrossBundle, usePlayerList } from '../hooks';
import { useFlip } from '../motion';
import { openPlayer } from '../nav';
import { Sparkline } from '../charts/charts';
import { useSize } from '../charts/core';

export function PlayerEditor({ player, onClose }: { player: Player | null; onClose: () => void }) {
  const players = useStore((s) => s.players);
  const [name, setName] = useState(player?.name ?? '');
  const [initials, setInitials] = useState(player?.initials ?? '');
  const [color, setColor] = useState(player?.color ?? nextPlayerColor(players));
  const [notes, setNotes] = useState(player?.notes ?? '');
  const others = players.filter((p) => p.id !== player?.id);
  const free = suggestInitials(name, others.map((p) => p.initials));
  const ini = (initials.trim() || free).toUpperCase().slice(0, 3);
  const sameIni = others.find((p) => p.initials.toUpperCase() === ini);
  const dupe = players.some((p) => p.id !== player?.id && p.name.trim().toLowerCase() === name.trim().toLowerCase());
  const valid = name.trim().length > 0 && ini.length >= 2 && !dupe;
  const save = () => {
    if (!valid) return;
    if (player) updatePlayer(player.id, { name: name.trim(), initials: ini, color, notes: notes.trim() || undefined });
    else addPlayer({ name, initials: ini, color, notes });
    toast(player ? 'Spieler gespeichert' : 'Spieler angelegt', 'pos');
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={player ? 'Spieler bearbeiten' : 'Neuer Spieler'}
      footer={
        <>
          {player && (
            <Button
              variant="danger"
              icon={<IconTrash size={18} />}
              onClick={() => {
                const r = deletePlayer(player.id);
                toast(r === 'deleted' ? 'Spieler gelöscht' : 'Spieler archiviert (hat Partien)');
                onClose();
              }}
            >
              {player.archived ? 'Löschen' : 'Löschen / Archiv'}
            </Button>
          )}
          {player?.archived && (
            <Button
              onClick={() => {
                updatePlayer(player.id, { archived: false });
                onClose();
              }}
            >
              Reaktivieren
            </Button>
          )}
          <Button variant="primary" disabled={!valid} onClick={save}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="relative isolate flex h-52 items-center justify-center overflow-hidden rounded-3xl bg-black/20">
          <Sunburst color={color} className="spin-slow -z-10 opacity-60" style={{ left: '50%', top: '50%', width: 420, height: 420 }} />
          <PlayerCard player={{ id: player?.id ?? 'neu', name: name.trim() || 'Name', initials: ini || '?', color }} width={124} foot={null} tilt className="transition-[background] duration-500" />
        </div>
        <TextField label="Name" value={name} onChange={setName} maxLength={24} placeholder="z. B. Anna" />
        {dupe && <p className="text-xs text-warn">Name existiert bereits.</p>}
        <TextField label="Initialen (2–3 Zeichen)" value={initials} onChange={(v) => setInitials(v.toUpperCase().slice(0, 3))} placeholder={free} maxLength={3} />
        {sameIni && name.trim() !== '' && (
          <p className="-mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span>
              „{ini}“ hat auch {sameIni.name}. In Diagrammen bekommen beide automatisch eigene Kürzel.
            </span>
            {free !== ini && (
              <Button size="sm" variant="ghost" onClick={() => setInitials(free)}>
                {free} nehmen
              </Button>
            )}
          </p>
        )}
        <div>
          <div className="mb-1.5 text-xs text-muted">Kartenfarbe (die ersten 8 sind auch bei Farbsehschwäche gut zu unterscheiden)</div>
          <div className="flex flex-wrap gap-2">
            {[...PLAYER_COLORS, ...EXTRA_COLORS].map((c, i) => (
              <button
                key={c}
                type="button"
                aria-label={`Farbe ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cx('press flex h-12 w-12 items-center justify-center rounded-full', i === PLAYER_COLORS.length && 'ml-3')}
                style={{ background: c, boxShadow: color === c ? '0 0 0 3px var(--color-panel), 0 0 0 5px #fff' : 'inset 0 1px 0 rgb(255 255 255 / 0.35)' }}
              >
                {color === c && <IconCheck size={20} className="text-white drop-shadow" />}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">Notizen (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="well p-3 text-ink outline-none focus:border-wiz/60" />
        </label>
      </div>
    </Sheet>
  );
}

type Order = 'elo' | 'games' | 'name';

/** Platz im Album: große Karte, darunter Bilanz und Wertungen */
function Slot({
  p,
  width,
  rank,
  elo,
  start,
  provisional,
  tracks,
  line,
  wins,
  games,
  medals,
  hot,
  delay,
  onEdit,
}: {
  p: Player;
  width: number;
  rank: number | null;
  elo: number | undefined;
  start: number;
  provisional: boolean;
  tracks: { key: 'wizard' | 'canasta'; elo: number; rec: Tally }[];
  line: number[];
  wins: number;
  games: number;
  medals: number;
  hot: 'hot' | 'cold' | 'neutral' | undefined;
  delay: number;
  onEdit: () => void;
}) {
  return (
    <div data-flip={p.id} className="rise-in relative min-w-0" style={{ width, animationDelay: `${delay}ms` }}>
      <button type="button" onClick={() => openPlayer(p.id)} className="press group block w-full text-left" aria-label={`Profil von ${p.name} öffnen`}>
        <span className="relative block" data-avatar={p.id}>
          <PlayerCard player={p} width={width} elo={elo} start={start} provisional={provisional} corner={rank ?? undefined} foot={elo === undefined ? <span className="text-[13px] opacity-85">noch ohne Elo</span> : undefined} tilt className={p.archived ? 'opacity-50 saturate-50' : undefined} />
          {hot === 'hot' && (
            <span className="pop-in absolute -right-1.5 -bottom-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-[#ffd36b] to-[#f0751f] text-[#3a1500] shadow-[0_6px_14px_-4px_#000,0_0_0_3px_var(--color-bg)]" title="In Topform">
              <IconFlame size={19} strokeWidth={2.4} />
            </span>
          )}
        </span>
        <span className="mt-2.5 block pr-10 text-[13px] leading-snug text-muted tnum">
          {games > 0 ? (
            <>
              <b className="text-ink">{fmtNum(wins, Number.isInteger(wins) ? 0 : 1)}</b> {wins === 1 ? 'Sieg' : 'Siege'} · {games} {games === 1 ? 'Partie' : 'Partien'}
            </>
          ) : (
            'noch keine Partie'
          )}
        </span>
        {tracks.length > 0 && (
          <span className="mt-1.5 flex flex-col gap-1">
            {tracks.map((t) => (
              <RecordLine key={t.key} type={t.key} r={t.rec} elo={fmtElo(t.elo)} />
            ))}
          </span>
        )}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted tnum">
          {medals > 0 && (
            <span className="inline-flex items-center gap-1" title={`${medals} ${medals === 1 ? 'Erfolg' : 'Erfolge'}`}>
              <Medal tier="gold" size={15}>
                <span />
              </Medal>
              {medals}
            </span>
          )}
          {p.isDemo && <Badge tone="muted">Demo</Badge>}
          {p.archived && <Badge tone="muted">Archiv</Badge>}
        </span>
        {line.length >= 4 && (
          <span className="mt-1.5 block" aria-hidden="true">
            <Sparkline values={line} baseline={start} color={p.color} width={Math.round(width * 0.9)} height={30} />
          </span>
        )}
      </button>
      <span className="absolute right-0" style={{ top: width * 1.4 + 2 }}>
        <IconButton label={`${p.name} bearbeiten`} onClick={onEdit} className="!border-transparent !bg-transparent !shadow-none text-dim hover:text-ink">
          <IconEdit size={18} />
        </IconButton>
      </span>
    </div>
  );
}

export function Players() {
  const players = usePlayerList();
  const stored = useStore((s) => s.players);
  const { prep, bundle, ach } = useCrossBundle();
  const [edit, setEdit] = useState<Player | null | 'new'>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [order, setOrder] = useState<Order>('elo');
  const [box, w] = useSize<HTMLDivElement>();
  const stats = useMemo(() => {
    const m = new Map<string, { n: number; wins: number }>();
    for (const x of bundle.parts) {
      const a = m.get(x.playerId) ?? { n: 0, wins: 0 };
      a.n++;
      a.wins += x.win;
      m.set(x.playerId, a);
    }
    return m;
  }, [bundle]);
  const formOf = useMemo(() => new Map(bundle.form.map((f) => [f.playerId, f])), [bundle]);
  const ladder = useMemo(() => new Map(eloLadder(prep, 'combo', bundle.now, (id) => !players.find((p) => p.id === id)?.archived).map((l) => [l.playerId, l])), [prep, bundle.now, players]);
  const n = (id: string) => stats.get(id)?.n ?? 0;
  const list = players
    .filter((p) => showArchived || !p.archived)
    .sort(
      (a, b) =>
        Number(!!a.archived) - Number(!!b.archived) ||
        (order === 'elo' ? (ladder.get(a.id)?.rank ?? 999) - (ladder.get(b.id)?.rank ?? 999) : order === 'games' ? n(b.id) - n(a.id) : 0) ||
        a.name.localeCompare(b.name, 'de'),
    );
  const grid = useFlip<HTMLDivElement>(list.map((p) => p.id).join());
  const gap = w >= 640 ? 24 : 16;
  const cols = w >= 1100 ? 6 : w >= 860 ? 5 : w >= 660 ? 4 : w >= 500 ? 3 : 2;
  const card = Math.floor(((w || 358) - gap * (cols - 1)) / cols);
  const records = useMemo(() => playerRecords(bundle.set), [bundle]);
  const tracksOf = (id: string) =>
    (
      [
        ['wizard', prep.eloWizard],
        ['canasta', prep.eloCanasta],
      ] as const
    ).flatMap(([key, e]) => {
      const rec = records.get(id)?.[key];
      return rec ? [{ key, elo: e.ratings.get(id)!, rec }] : [];
    });
  return (
    <Page
      title="Spieler"
      subtitle={`${players.filter((p) => !p.archived).length} Karten im Album · antippen für das Profil`}
      actions={
        <Button variant="primary" size="sm" icon={<IconPlus size={18} />} onClick={() => setEdit('new')}>
          Neu
        </Button>
      }
    >
      <Content className="max-w-6xl">
        {players.length > 1 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Segmented
              value={order}
              onChange={setOrder}
              options={[
                { value: 'elo', label: 'Elo' },
                { value: 'games', label: 'Partien' },
                { value: 'name', label: 'Name' },
              ]}
            />
            {players.some((p) => p.archived) && (
              <Button size="sm" variant="ghost" onClick={() => setShowArchived((v) => !v)}>
                {showArchived ? 'Archiv ausblenden' : 'Archiv anzeigen'}
              </Button>
            )}
          </div>
        )}
        <div ref={box}>
          {list.length === 0 ? (
            <Empty icon={<IconUsers size={32} />} title="Noch keine Spieler" action={<Button variant="primary" onClick={() => setEdit('new')}>Ersten Spieler anlegen</Button>} />
          ) : (
            <div ref={grid} className="relative flex flex-wrap" style={{ gap, rowGap: gap + 6 }}>
              {list.map((p, i) => {
                const st = stats.get(p.id);
                const l = ladder.get(p.id);
                return (
                  <Slot
                    key={p.id}
                    p={p}
                    width={card}
                    rank={l?.rank ?? null}
                    elo={prep.eloCombo.history.has(p.id) ? prep.eloCombo.ratings.get(p.id) : undefined}
                    start={prep.eloStart}
                    provisional={l?.provisional ?? false}
                    tracks={tracksOf(p.id)}
                    line={[prep.eloStart, ...(prep.eloCombo.history.get(p.id) ?? []).map((h) => h.after)]}
                    wins={st?.wins ?? 0}
                    games={st?.n ?? 0}
                    medals={(ach.get(p.id) ?? []).filter((x) => x.unlocked).length}
                    hot={formOf.get(p.id)?.status}
                    delay={Math.min(i, 12) * 55}
                    onEdit={() => setEdit(p)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </Content>
      {edit !== null && <PlayerEditor player={edit === 'new' ? null : (stored.find((p) => p.id === edit.id) ?? edit)} onClose={() => setEdit(null)} />}
    </Page>
  );
}
