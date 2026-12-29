import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AnalyticsBundle } from '../../../analytics';
import type { Filters } from '../../../analytics/filters';
import type { FormulaKey } from '../../../analytics/formulas';
import type { Prepared } from '../../../analytics/prepare';
import type { Player } from '../../../domain/types';
import { PlaceMedal } from '../../components/art';
import { Avatar, ConfBadge, cx, InfoTip } from '../../components/ui';
import { HScroll } from '../../components/HScroll';
import { useFlip } from '../../motion';
import { openPlayer } from '../../nav';

/** Vertrag für alle Analytics-Sektionen. */
export interface SectionProps {
  bundle: AnalyticsBundle;
  prep: Prepared;
  filters: Filters;
  setFilters: (f: Filters) => void;
  players: Map<string, Player>;
  /** Öffnet die Detailansicht einer Partie */
  openGame: (id: string) => void;
}

/** In Ranglisten steht die Zeile schon in der Farbe der Person, der Kreis davor braucht dann seine volle Fläche */
const OnBoard = createContext(false);

/** `wrap`: Zusatzzeile darf umbrechen (schmale Listen), statt abgeschnitten zu werden */
export function PlayerLabel({ player, id, n, size = 26, sub, link = true, wrap = false }: { player?: Player; id: string; n?: number; size?: number; sub?: ReactNode; link?: boolean; wrap?: boolean }) {
  // Kleine Stichprobe: auf breiten Displays als Marke neben dem Namen, auf dem Handy platzsparend in der zweiten Zeile
  const few = n !== undefined && n < 5;
  const board = useContext(OnBoard);
  const body = (
    <>
      <Avatar player={player} size={board ? size + 4 : size} solid={board} />
      <span className="min-w-0">
        <span className="flex items-center truncate text-sm font-medium text-ink">
          <span className={cx('truncate', link && 'decoration-line2 underline-offset-4 group-hover/pl:underline')}>{player?.name ?? id.slice(0, 6)}</span>
          {few && (
            <span className="hidden md:inline-flex">
              <ConfBadge n={n} />
            </span>
          )}
        </span>
        {sub ? <span className={cx('block text-2xs', wrap ? 'leading-tight' : 'truncate', few ? cx('text-warn', board ? 'md:text-ink/75' : 'md:text-dim') : board ? 'text-ink/75' : 'text-dim')}>{sub}</span> : few && <span className="block text-2xs text-warn tnum md:hidden">n={n}</span>}
      </span>
    </>
  );
  if (!link || !player) return <span className="flex min-w-0 items-center gap-2">{body}</span>;
  return (
    <button
      type="button"
      aria-label={`Profil von ${player.name}`}
      onClick={(e) => {
        e.stopPropagation();
        openPlayer(id);
      }}
      className="press hit-y group/pl flex min-h-9 min-w-0 max-w-full items-center gap-2 rounded-lg text-left"
    >
      {body}
    </button>
  );
}

export interface Column<R> {
  key: string;
  label: ReactNode;
  info?: FormulaKey;
  render: (r: R) => ReactNode;
  sort?: (r: R) => number;
  /** Was ist gut? Ohne Angabe große Werte, `low`: kleine, `none`: keine Wertung (in Ranglisten dann ohne Medaillen) */
  best?: 'low' | 'none';
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** Spalte nur ab md anzeigen */
  wideOnly?: boolean;
}

/** Sortierbare Tabelle mit Sticky-Erstspalte, horizontal scrollbar (iPhone). */
export function DataTable<R>({
  rows,
  columns,
  rowKey,
  defaultSort,
  onRow,
  empty = 'Keine Daten im aktuellen Filter',
  dense,
  rank,
}: {
  rows: R[];
  columns: Column<R>[];
  rowKey: (r: R) => string;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  onRow?: (r: R) => void;
  empty?: ReactNode;
  dense?: boolean;
  /** Rangliste: Platz in der sortierten Spalte vor dem Namen, jede Zeile in der gelieferten Farbe */
  rank?: (r: R) => string | undefined;
}) {
  const [sort, setSort] = useState(defaultSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const s = col.sort;
    return [...rows].sort((a, b) => (sort.dir === 'asc' ? s(a) - s(b) : s(b) - s(a)));
  }, [rows, sort, columns]);
  // Platz = 1 + Zahl der besseren Werte in der sortierten Spalte; Gleichstand teilt sich den Platz
  const places = useMemo(() => {
    const col = rank ? columns.find((c) => c.key === sort?.key) : undefined;
    if (!col?.sort || col.best === 'none') return null;
    const v = sorted.map(col.sort).map((x) => (col.best === 'low' ? -x : x));
    return v.map((x) => 1 + v.filter((y) => y > x + 1e-9).length);
  }, [sorted, columns, sort, rank]);
  // Beim Umsortieren gleiten die Zeilen an ihren neuen Platz
  const body = useFlip<HTMLTableSectionElement>(sorted.map(rowKey).join());
  if (!rows.length) return <p className="py-6 text-center text-sm text-dim">{empty}</p>;
  // Auf dem Handy enge Abstände, damit mehr Spalten ohne Scrollen passen
  const pad = 'px-1 first:pl-3 last:pr-3 md:px-2 md:first:pl-4 md:last:pr-4';
  return (
    <OnBoard value={!!rank}>
    <HScroll className="-mx-4">
      <table className={cx('w-full min-w-max text-sm', rank ? 'board' : 'border-collapse')}>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th
                key={c.key}
                className={cx(
                  'h-10 label',
                  pad,
                  c.align === 'left' || i === 0 ? 'text-left' : c.align === 'center' ? 'text-center' : 'text-right',
                  i === 0 && 'sticky-col',
                  sort?.key === c.key && 'rounded-t-xl bg-white/[0.045]',
                  c.wideOnly && 'hidden md:table-cell',
                )}
              >
                <span className={cx('inline-flex items-center gap-0.5', i !== 0 && c.align !== 'left' && 'flex-row-reverse')}>
                  {c.sort ? (
                    <button
                      type="button"
                      className={cx('press hit min-h-9 min-w-9 font-semibold', sort?.key === c.key && 'text-ink')}
                      onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (s.dir === 'desc' ? 'asc' : 'desc') : c.best === 'low' ? 'asc' : 'desc' }))}
                    >
                      {c.label}
                      {sort?.key === c.key ? (sort.dir === 'desc' ? ' ↓' : ' ↑') : ''}
                    </button>
                  ) : (
                    c.label
                  )}
                  {c.info && <InfoTip k={c.info} />}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body}>
          {sorted.map((r, at) => (
            <tr
              key={rowKey(r)}
              data-flip={rowKey(r)}
              data-top={(places && places[at]! <= 3 && places[at]) || undefined}
              onClick={onRow ? () => onRow(r) : undefined}
              className={cx(!rank && 'transition-colors hover:bg-white/[0.04]', !rank && at > 0 && 'border-t border-white/[0.055]', onRow && 'cursor-pointer')}
              style={rank ? ({ '--c': rank(r) ?? '#64748B' } as React.CSSProperties) : undefined}
            >
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  className={cx(
                    'whitespace-nowrap tnum',
                    pad,
                    dense ? 'h-10' : rank ? 'h-14' : 'h-12',
                    c.align === 'left' || i === 0 ? 'text-left' : c.align === 'center' ? 'text-center' : 'text-right',
                    i === 0 && 'sticky-col',
                    sort?.key === c.key && (rank ? 'board-key' : cx('bg-white/[0.045] font-semibold', at === sorted.length - 1 && 'rounded-b-xl')),
                    c.wideOnly && 'hidden md:table-cell',
                    c.className,
                  )}
                >
                  {rank && i === 0 ? (
                    <span className="flex items-center gap-2">
                      {places ? <PlaceMedal place={places[at]!} size={28} className={places[at]! > 3 ? 'text-ink!' : undefined} /> : <span className="num w-7 shrink-0 text-center text-xs text-ink/80">{at + 1}</span>}
                      {c.render(r)}
                    </span>
                  ) : (
                    c.render(r)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </HScroll>
    </OnBoard>
  );
}

/** Spieler-Auswahl als Chip-Leiste (Mehrfachauswahl mit Obergrenze). */
export function PlayerChips({
  ids,
  players,
  selected,
  onChange,
  max = 3,
}: {
  ids: string[];
  players: Map<string, Player>;
  selected: string[];
  onChange: (ids: string[]) => void;
  max?: number;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id) => {
        const p = players.get(id);
        const on = selected.includes(id);
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              if (on) onChange(selected.filter((x) => x !== id));
              else onChange(max === 1 ? [id] : [...selected, id].slice(-max));
            }}
            aria-pressed={on}
            className={cx('press chip', on && 'chip-on')}
            style={{ '--c': p?.color } as React.CSSProperties}
          >
            <Avatar player={p} size={30} solid={on} className={cx('transition-opacity', !on && 'opacity-60')} />
            {p?.name ?? '?'}
          </button>
        );
      })}
    </div>
  );
}

/** Spieler, die die Mindest-Stichprobe erfüllen. */
export const eligible = <T extends { games: number }>(rows: T[], f: Filters) => rows.filter((r) => r.games >= f.minN);
