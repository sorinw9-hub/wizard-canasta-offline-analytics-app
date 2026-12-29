import { useEffect, useMemo, useState } from 'react';
import { buildReportCard, type ReportCard as RC, type ReportHighlight } from '../../analytics/report';
import type { Game } from '../../domain/types';
import { showCeremony, showReport, useStore } from '../../store/store';
import { WinProbHistory } from '../charts/charts';
import { Cover, Medal, type MedalTier } from '../components/art';
import { Podium, Versus, type PodiumItem } from '../components/Podium';
import { Avatar, Badge, Button, cx, fmtInt, fmtSigned, IconButton, InfoTip, Sheet, signTone, toast } from '../components/ui';
import { IconBolt, IconCopy, IconCrown, IconImage, IconPlayFill, IconSpark, IconTarget } from '../components/icons';
import { usePlayerMap, usePrepared } from '../hooks';
import { Num } from '../motion';
import { navigate, openPlayer } from '../nav';
import { copyText, haptic, shareFiles } from '../platform';
import { reportImage } from '../shareImage';
import { openStudio } from '../solid';

function Highlight({ h, icon, tier }: { h: ReportHighlight | null; icon: React.ReactNode; tier: MedalTier }) {
  if (!h) return null;
  return (
    <div className="well flex min-w-0 items-center gap-3 p-3">
      <Medal tier={tier} size={44}>
        {icon}
      </Medal>
      <div className="min-w-0">
        <div className="label">{h.title}</div>
        <div className="truncate font-bold">{h.label}</div>
        <div className="text-xs leading-snug text-muted tnum">{h.detail}</div>
      </div>
    </div>
  );
}

/** onPlayer: Zeilen mit genau einem Spieler werden zum Link aufs Spielerprofil. */
export function ReportCardView({ card, onPlayer, onReplay }: { card: RC; onPlayer?: (id: string) => void; onReplay?: () => void }) {
  const players = usePlayerMap();
  const wiz = card.type === 'wizard';
  const duel = card.standings.length === 2;
  const elo = (d: number | null) => (d === null ? null : fmtSigned(d, 0));
  const items = card.standings.map<PodiumItem>((s) => ({
    key: s.playerIds.join('+'),
    ids: s.playerIds,
    place: s.place,
    label: s.label,
    main: <Num value={s.score} format={fmtInt} intro ms={1000} />,
    sub: s.eloDelta === null ? undefined : `Elo ${elo(s.eloDelta)}`,
    aria: `Platz ${s.place}: ${s.label}, ${fmtInt(s.score)} Punkte`,
  }));
  const top = card.standings.slice(0, 3);
  const maxAbs = Math.max(1, ...card.standings.map((s) => Math.abs(s.score)));
  return (
    <div className="overflow-hidden">
      <div className="relative isolate overflow-hidden px-5 pt-4 pb-16">
        <Cover type={card.type} className="-z-10" bare />
        <span className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-panel to-transparent" aria-hidden="true" />
        <div className="display text-[26px] text-white">{card.title}</div>
        <div className="mt-0.5 text-[13px] leading-snug text-white/85">
          {card.date}
          <br />
          {card.subtitle}
        </div>
        {onReplay && (
          <button type="button" onClick={onReplay} className="press hit absolute top-3.5 right-3.5 flex min-h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-xs font-semibold text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.2)]">
            <IconPlayFill size={14} /> Siegerehrung
          </button>
        )}
      </div>
      <div className="relative -mt-12 px-3">
        {duel ? (
          <Versus a={items[0]!} b={items[1]!} players={players} gap={`Δ ${fmtInt(Math.abs(card.standings[0]!.score - card.standings[1]!.score))}`} />
        ) : (
          <Podium items={items.slice(0, 3)} players={players} />
        )}
      </div>
      <div className="mt-4 flex flex-col px-3 pb-3">
        {!duel && (
          <div className="flex items-end gap-2 px-2 pb-1 text-right text-2xs text-dim" aria-hidden="true">
            <span className="flex-1" />
            <span className="w-11">Elo</span>
            <span className="w-11">Combo</span>
            <span className="w-13">Punkte</span>
          </div>
        )}
        {(duel ? [] : card.standings).map((s, i) => {
          const solo = onPlayer && s.playerIds.length === 1 ? s.playerIds[0]! : null;
          const body = (
            <>
              <span className="absolute inset-y-1 left-0 -z-10 rounded-lg opacity-20 bar-grow" style={{ width: `${Math.max(3, (Math.max(0, s.score) / maxAbs) * 100)}%`, background: `linear-gradient(90deg, transparent, ${s.color})`, animationDelay: `${i * 70}ms` }} aria-hidden="true" />
              <span className="num w-6 text-center text-[15px] text-muted">{s.place}</span>
              <span className="flex -space-x-2">
                {s.playerIds.map((id) => (
                  <Avatar key={id} player={players.get(id)} size={30} solid className="ring-2 ring-panel" />
                ))}
              </span>
              <span className={cx('min-w-0 flex-1 truncate', s.place === 1 ? 'font-bold' : 'font-medium')}>{s.label}</span>
              <span className={cx('w-11 text-right text-sm font-semibold tnum', s.eloDelta === null ? 'text-dim' : signTone(Math.round(s.eloDelta)))}>{elo(s.eloDelta) ?? '–'}</span>
              <span className={cx('w-11 text-right text-sm tnum', s.comboDelta === null ? 'text-dim' : 'text-muted')}>{elo(s.comboDelta) ?? '–'}</span>
              <span className="num w-13 text-right text-lg">{fmtInt(s.score)}</span>
            </>
          );
          const cls = 'relative isolate flex min-h-13 items-center gap-2 rounded-xl px-2 rise-in';
          return solo ? (
            <button key={i} type="button" onClick={() => onPlayer!(solo)} aria-label={`Profil von ${s.label}`} className={cx(cls, 'press w-full text-left')} style={{ animationDelay: `${i * 60}ms` }}>
              {body}
            </button>
          ) : (
            <div key={i} className={cls} style={{ animationDelay: `${i * 60}ms` }}>
              {body}
            </div>
          );
        })}
        {duel && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {top.flatMap((s) =>
              s.playerIds.map((id) => (
                <button key={id} type="button" disabled={!onPlayer} onClick={() => onPlayer?.(id)} aria-label={`Profil von ${players.get(id)?.name ?? '?'}`} className="chip press">
                  <Avatar player={players.get(id)} size={30} solid /> {players.get(id)?.name ?? '?'}
                </button>
              )),
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2 px-3 pb-3 sm:grid-cols-2">
        <Highlight h={card.mvp} icon={<IconCrown size={22} />} tier="gold" />
        <Highlight h={card.keyRound} icon={<IconBolt size={22} />} tier="silber" />
        <Highlight h={card.comeback} icon={<IconSpark size={22} />} tier="bronze" />
        <Highlight h={card.sharpest} icon={<IconTarget size={22} />} tier="silber" />
      </div>
      {card.phases.length > 0 && (
        <div className="px-3 pt-2 pb-3">
          <div className="label mb-1.5 flex items-center gap-1 px-1">
            Phasensieger <InfoTip k="phases" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {card.phases.map((p) => (
              <div key={p.label} className="well flex min-w-0 flex-col items-center gap-1.5 p-2.5 text-center">
                <span className="text-xs font-semibold text-muted">
                  {p.label} <span className="font-normal text-dim tnum">R{p.rounds}</span>
                </span>
                <span className="flex -space-x-2">
                  {p.winnerIds.slice(0, 3).map((id) => (
                    <Avatar key={id} player={players.get(id)} size={38} solid className="ring-2 ring-surface" />
                  ))}
                </span>
                <span className="max-w-full truncate text-sm font-semibold">{p.winners.length === 1 ? p.winners[0] : `${p.winners.length} gleichauf`}</span>
                <span className="text-xs text-muted tnum">{fmtInt(p.points)} Punkte</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {card.wp.length > 1 && (
        <div className="px-3 pt-1 pb-2">
          <div className="label mb-1 px-1">Siegchance im Verlauf</div>
          <WinProbHistory
            ariaLabel="Siegwahrscheinlichkeit im Verlauf"
            height={180}
            history={card.wp}
            xLabel={(i) => (i === 0 ? 'Start' : `${wiz ? 'R' : 'H'}${i}`)}
            tipTitle={(i) => (i === 0 ? 'Start' : wiz ? `Nach Runde ${i}` : `Nach Hand ${i}`)}
            items={card.sideLabels.map((l, i) => ({ id: String(i), label: l, short: (card.sideIds[i] ?? []).map((id) => players.get(id)?.initials ?? '?').join('/'), color: card.sideColors[i] ?? '#64748B' }))}
          />
        </div>
      )}
    </div>
  );
}

export function ReportOverlay() {
  const reportFor = useStore((s) => s.reportFor);
  const celebrating = useStore((s) => s.celebrate !== null);
  const game = useStore((s) => (s.reportFor ? s.games.find((g) => g.id === s.reportFor) : undefined));
  const prep = usePrepared();
  const players = usePlayerMap();
  const [busy, setBusy] = useState(false);
  const card = useMemo(() => (game ? buildReportCard(game as Game, prep) : null), [game, prep]);
  // Studio für den Pokal schon öffnen, solange gelesen wird: Dann ist „Als Bild“ sofort fertig
  const shown = !!card && !celebrating;
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => void openStudio().catch(() => null), 900);
    return () => clearTimeout(id);
  }, [shown]);
  if (!reportFor || !card || !game || celebrating) return null;
  const image = async () => {
    setBusy(true);
    const file = await reportImage(card, players).catch(() => null);
    const r = file ? await shareFiles([file], `${card.title} · ${card.date}`) : null;
    setBusy(false);
    if (!file) toast('Das Bild ließ sich nicht erstellen', 'neg');
    else if (r === 'failed') toast('Speichern ist in dieser Ansicht nicht möglich', 'neg');
    else if (r !== 'cancelled') toast(r === 'shared' ? 'Bild geteilt' : 'Bild gespeichert', 'pos');
  };
  return (
    <Sheet
      open
      wide
      onClose={() => showReport(null)}
      title={
        <span className="flex items-center gap-2">
          Post-Match-Report <Badge tone={card.type === 'wizard' ? 'wiz' : 'can'}>{card.title}</Badge>
        </span>
      }
      flush
      footer={
        <div className="flex w-full gap-2 sm:w-auto">
          <IconButton
            label="Text kopieren"
            onClick={async () => {
              const ok = await copyText(card.text);
              haptic(ok ? 'success' : 'error');
              toast(ok ? 'Für den Gruppenchat kopiert' : 'Kopieren nicht möglich', ok ? 'pos' : 'neg');
            }}
          >
            <IconCopy />
          </IconButton>
          <Button icon={<IconImage size={19} />} disabled={busy} onClick={image} className="flex-1 sm:flex-none">
            Als Bild
          </Button>
          <Button
            variant="primary"
            className="flex-1 sm:flex-none"
            onClick={() => {
              showReport(null);
              navigate({ name: 'game', id: card.gameId });
            }}
          >
            Details
          </Button>
        </div>
      }
    >
      <ReportCardView
        card={card}
        onReplay={() => showCeremony(card.gameId)}
        onPlayer={(id) => {
          showReport(null);
          openPlayer(id);
        }}
      />
    </Sheet>
  );
}
