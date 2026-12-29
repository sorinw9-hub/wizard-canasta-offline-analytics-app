/** Vitrine im Profil: Jeder Platz auf dem Podest steht als Pokal im Regal. Antippen holt ihn groß heraus, dort lässt er sich drehen. */
import { useMemo, useState } from 'react';
import type { ProfileGame } from '../../../analytics/playerProfile';
import type { Player } from '../../../domain/types';
import { useSize } from '../../charts/core';
import { cupLines, GAME_MARK, Showcase } from '../../components/Solid';
import { CUP_PIC } from '../../components/sprites';
import { Button, Card, cx, fmtDate, fmtInt, fmtSigned, IconButton, Sheet, signTone } from '../../components/ui';
import { IconChevronLeft, IconChevronRight } from '../../components/icons';
import { openGame } from '../../nav';

export type CupMetal = 'gold' | 'silber' | 'bronze';
export interface Cup {
  g: ProfileGame;
  metal: CupMetal;
}

/** Gold für jeden Sieg; Silber und Bronze nur, wenn dahinter noch jemand lag */
export function cupsOf(games: readonly ProfileGame[]): Cup[] {
  return [...games].reverse().flatMap((g) => {
    const metal: CupMetal | null = g.place === 1 ? 'gold' : g.place === 2 && g.sides > 2 ? 'silber' : g.place === 3 && g.sides > 3 ? 'bronze' : null;
    return metal ? [{ g, metal }] : [];
  });
}

const NAME = { wizard: 'Wizard', canasta: 'Canasta' } as const;
const CUPS: Record<CupMetal, [one: string, many: string]> = { gold: ['Sieg', 'Siege'], silber: ['zweiter Platz', 'zweite Plätze'], bronze: ['dritter Platz', 'dritte Plätze'] };

export function TrophyCard({ player, games, players, className }: { player: Player; games: readonly ProfileGame[]; players: Map<string, Player>; className?: string }) {
  const cups = useMemo(() => cupsOf(games), [games]);
  const [box, w] = useSize<HTMLDivElement>();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  if (!cups.length) return null;
  const cols = Math.max(3, Math.min(10, Math.floor((w || 334) / (w >= 700 ? 104 : 82))));
  const rows = cols > 5 ? 1 : 2;
  const shown = all ? cups : cups.slice(0, cols * rows);
  const shelves = Array.from({ length: Math.ceil(shown.length / cols) }, (_, i) => shown.slice(i * cols, (i + 1) * cols));
  const at = open === null ? null : cups[open];
  const names = (ids: readonly string[]) => ids.map((id) => players.get(id)?.name ?? '?').join(', ');
  return (
    <Card
      className={className}
      jump="Vitrine"
      title="Vitrine"
      subtitle="Gold für jeden Sieg, Silber und Bronze fürs Podest · antippen und drehen"
      actions={
        cups.length > cols * rows ? (
          <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>
            {all ? 'Weniger' : `Alle ${cups.length} zeigen`}
          </Button>
        ) : undefined
      }
    >
      <ul className="mt-1 mb-3.5 flex flex-wrap gap-x-5 gap-y-2">
        {(Object.keys(CUPS) as CupMetal[]).map((m) => {
          const n = cups.filter((c) => c.metal === m).length;
          return n ? (
            <li key={m} className="flex items-center gap-2">
              <img src={CUP_PIC[m]} alt="" width={30} height={30} decoding="sync" draggable={false} />
              <span className="num text-xl leading-none">{n}</span>
              <span className="text-[13px] text-muted">{CUPS[m][n === 1 ? 0 : 1]}</span>
            </li>
          ) : null;
        })}
      </ul>
      <div ref={box} className="vitrine" data-wide={w >= 700 || undefined}>
        {shelves.map((row, r) => (
          <ul key={r} className="shelf-row" style={{ gridTemplateColumns: cups.length < cols ? `repeat(${cups.length}, minmax(0, 132px))` : `repeat(${cols}, minmax(0, 1fr))` }}>
            {row.map(({ g, metal }, i) => (
              <li key={g.gameId}>
                <button type="button" onClick={() => setOpen(r * cols + i)} aria-label={`Pokal ansehen: Platz ${g.place}, ${NAME[g.type]}, ${fmtDate(g.t)}`} className="press shelf-cup" style={{ '--i': r * cols + i } as React.CSSProperties}>
                  <img src={CUP_PIC[metal]} alt="" decoding="sync" draggable={false} className={cx('shelf-pic', metal !== 'gold' && 'shelf-small')} />
                  <span className="shelf-tag">
                    <i style={{ background: g.type === 'wizard' ? 'var(--color-wiz)' : 'var(--color-can)' }} aria-hidden="true" />
                    {fmtDate(g.t).slice(0, 6)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ))}
      </div>
      <Sheet
        open={!!at}
        onClose={() => setOpen(null)}
        title={at ? `${at.g.place}. Platz` : ''}
        footer={
          at ? (
            <Button
              variant="primary"
              block
              onClick={() => {
                const id = at.g.gameId;
                setOpen(null);
                openGame(id);
              }}
            >
              Partie öffnen
            </Button>
          ) : undefined
        }
      >
        {at && open !== null && (
          <div className="pb-2 text-center">
            <Showcase
              key={at.g.gameId}
              height={316}
              spec={{ kind: 'cup', metal: at.metal, lines: cupLines([player.name, ...at.g.partners.map((id) => players.get(id)?.name ?? '?')]), small: at.g.place === 1 ? `${NAME[at.g.type]} · ${fmtDate(at.g.t)}` : `${at.g.place}. Platz · ${fmtDate(at.g.t)}`, mark: GAME_MARK[at.g.type] }}
              label={`Pokal für ${player.name}, drehbar`}
              a={player.color}
              b={at.g.type === 'wizard' ? '#7c4dff' : '#13b8c9'}
            >
              {cups.length > 1 && (
                <>
                  <IconButton label="Neuerer Pokal" disabled={open === 0} onClick={() => setOpen(open - 1)} className="absolute top-1/2 left-1.5 -translate-y-1/2 rounded-full bg-black/35">
                    <IconChevronLeft />
                  </IconButton>
                  <IconButton label="Älterer Pokal" disabled={open === cups.length - 1} onClick={() => setOpen(open + 1)} className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full bg-black/35">
                    <IconChevronRight />
                  </IconButton>
                  <span className="absolute right-3.5 bottom-2.5 text-xs text-white/75 tnum">
                    {open + 1} von {cups.length}
                  </span>
                </>
              )}
            </Showcase>
            <p className="mt-3.5 text-base font-semibold">
              {NAME[at.g.type]} am {fmtDate(at.g.t)}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              {at.g.partners.length > 0 && `mit ${names(at.g.partners)}, `}gegen {names(at.g.opponents)}
            </p>
            <div className="mt-3 flex justify-center gap-7">
              <span>
                <span className="num block text-2xl leading-tight">{fmtInt(at.g.score)}</span>
                <span className="text-xs text-muted">Punkte</span>
              </span>
              {at.g.eloDelta !== null && (
                <span>
                  <span className={cx('num block text-2xl leading-tight', signTone(Math.round(at.g.eloDelta)))}>{fmtSigned(at.g.eloDelta, 0)}</span>
                  <span className="text-xs text-muted">{NAME[at.g.type]}-Elo</span>
                </span>
              )}
              <span>
                <span className="num block text-2xl leading-tight">{at.g.sides}</span>
                <span className="text-xs text-muted">{at.g.partners.length ? 'Teams' : 'Personen'}</span>
              </span>
            </div>
          </div>
        )}
      </Sheet>
    </Card>
  );
}
