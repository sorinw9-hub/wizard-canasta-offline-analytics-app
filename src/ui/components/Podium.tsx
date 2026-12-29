/** Siegertreppe aus Sammelkarten (ab drei Parteien) und Gegenüberstellung (zwei Parteien). */
import type { ReactNode } from 'react';
import type { Player } from '../../domain/types';
import { useSize } from '../charts/core';
import { Crown, Sunburst } from './art';
import { PlayerCard } from './PlayerCard';
import { cx } from './ui';

export interface PodiumItem {
  key: string;
  ids: string[];
  place: number;
  label: string;
  /** große Zahl auf der Stufe */
  main: ReactNode;
  /** kleine Zeile darunter */
  sub?: ReactNode;
  /** Vorlesetext und Klick */
  aria?: string;
  elo?: number;
  provisional?: boolean;
}

const METAL: Record<number, [string, string, string]> = {
  1: ['#ffe9a8', '#e9b440', '#8a5a0c'],
  2: ['#f4f7fc', '#aab6c9', '#4d5b74'],
  3: ['#ffd9bd', '#cb7d48', '#6b3413'],
};
const metal = (p: number) => METAL[p] ?? ['#cbd3e1', '#66728a', '#2c3446'];

function Fan({ ids, players, width, corner, elo, start, provisional, tilt, live }: { ids: string[]; players: Map<string, Player>; width: number; corner: ReactNode; elo?: number; start?: number; provisional?: boolean; tilt?: boolean; live?: boolean }) {
  const mid = (ids.length - 1) / 2;
  return (
    <span className="relative flex justify-center" style={{ height: width * 1.4 }}>
      {ids.map((id, i) => (
        <span key={id} className="relative block" style={{ marginLeft: i ? -width * 0.36 : 0, transform: ids.length > 1 ? `rotate(${(i - mid) * 9}deg) translateY(${Math.abs(i - mid) * width * 0.05}px)` : undefined, zIndex: i }}>
          <PlayerCard player={players.get(id)} width={width} corner={corner} elo={elo} start={start} provisional={provisional} foot={null} tilt={tilt} live={live} />
        </span>
      ))}
    </span>
  );
}

/** Stufen in der Reihenfolge 2 · 1 · 3; weitere Plätze gehören in eine Liste darunter. */
export function Podium({ items, players, start, onSelect, className, tilt = true }: { items: PodiumItem[]; players: Map<string, Player>; start?: number; onSelect?: (item: PodiumItem) => void; className?: string; tilt?: boolean }) {
  const [box, w0] = useSize<HTMLDivElement>();
  const w = w0 || 340;
  const order = [items[1], items[0], items[2]];
  const team = items.some((x) => x.ids.length > 1);
  const big = Math.round(Math.min(168, w * (team ? 0.215 : 0.325)));
  const mid = Math.round(big * 0.83);
  const STEP = [54, 82, 38];
  return (
    <div ref={box} className={cx('relative isolate flex items-end justify-center', className)} style={{ gap: Math.max(4, w * 0.014) }}>
      {items[0] && (
        <>
          <span className="pointer-events-none absolute left-1/2 -z-10 -translate-x-1/2" style={{ width: big * 3.3, height: big * 3.3, bottom: STEP[1]! + big * 0.75 - big * 1.65 }} aria-hidden="true">
            <Sunburst color={players.get(items[0].ids[0] ?? '')?.color ?? '#64748B'} className="h-full w-full" />
          </span>
          {/* Scheinwerfer von oben und Glanz auf dem Boden */}
          <span className="pointer-events-none absolute inset-x-0 -top-10 bottom-0 -z-10 overflow-hidden" aria-hidden="true">
            {[-17, 0, 17].map((deg, i) => (
              <i key={deg} className="spot" style={{ '--b0': `${deg - 5}deg`, '--b1': `${deg + 5}deg`, animationDelay: `${i * -2.1}s`, opacity: i === 1 ? 0.9 : 0.6 } as React.CSSProperties} />
            ))}
          </span>
          <span className="podium-floor" aria-hidden="true" />
        </>
      )}
      {order.map((x, i) => {
        if (!x) return items.length > 1 ? <span key={i} style={{ width: mid * 1.12 }} /> : null;
        const lead = i === 1;
        const cw = lead ? big : mid;
        const [hi, base, lo] = metal(x.place);
        const colW = Math.round(cw * (team ? 1.66 : 1.13));
        const inner = (
          <>
            <span className="hero-in relative block" style={{ animationDelay: `${lead ? 260 : i === 0 ? 130 : 0}ms`, paddingTop: lead ? cw * 0.24 : 0 }}>
              {lead && (
                <span className="crown-in absolute left-1/2 z-10" style={{ top: 0, marginLeft: -cw * 0.19 }}>
                  <Crown size={cw * 0.38} />
                </span>
              )}
              <Fan ids={x.ids} players={players} width={cw} corner={x.place} elo={x.elo} start={start} provisional={x.provisional} tilt={tilt && !team} live={lead} />
            </span>
            {/* Stufe: helle Oberseite, gebürstete Front, darauf der Widerschein der Karte */}
            <span className="step bar-rise" style={{ animationDelay: `${lead ? 120 : i === 0 ? 60 : 0}ms`, '--hi': hi, '--mid': base, '--lo': lo, '--c': players.get(x.ids[0] ?? '')?.color ?? '#64748B' } as React.CSSProperties}>
              <span className="step-top" aria-hidden="true" />
              <span className="step-front" style={{ height: STEP[i] }}>
                <span className={cx('num relative leading-none text-white', lead ? 'text-[27px]' : 'text-[20px]')}>{x.main}</span>
                {x.sub && STEP[i]! >= 50 && <span className="relative mt-1 max-w-full truncate text-2xs leading-tight text-white/95 tnum">{x.sub}</span>}
              </span>
              {x.sub && STEP[i]! < 50 && <span className="mt-1 block max-w-full truncate text-center text-2xs leading-tight text-muted tnum">{x.sub}</span>}
            </span>
          </>
        );
        const cls = 'relative flex min-w-0 shrink-0 flex-col items-center text-left';
        return onSelect ? (
          <button key={x.key} type="button" onClick={() => onSelect(x)} aria-label={x.aria ?? x.label} className={cx('press', cls)} style={{ width: colW, zIndex: lead ? 2 : 1 }}>
            {inner}
          </button>
        ) : (
          <div key={x.key} className={cls} style={{ width: colW, zIndex: lead ? 2 : 1 }}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

/** Zwei Parteien gegenüber: Karten, Zahlen und der Abstand in der Mitte */
export function Versus({ a, b, players, gap, className }: { a: PodiumItem; b: PodiumItem; players: Map<string, Player>; gap?: ReactNode; className?: string }) {
  const [box, w0] = useSize<HTMLDivElement>();
  const w = w0 || 340;
  const n = Math.max(a.ids.length, b.ids.length);
  const cw = Math.round(Math.min(148, (w - 56) / 2 / (1 + (n - 1) * 0.64 + (n > 1 ? 0.06 : 0))));
  return (
    <div ref={box} className={cx('grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2', className)}>
      {[a, b].map((x, i) => {
        const won = x.place === 1;
        const color = players.get(x.ids[0] ?? '')?.color ?? '#64748B';
        return (
          <div key={x.key} className={cx('relative flex min-w-0 flex-col items-center', i === 0 ? 'col-start-1' : 'col-start-3 row-start-1')}>
            {won && (
              <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ top: cw * 0.95, width: cw * 2.8, height: cw * 2.8 }} aria-hidden="true">
                <Sunburst color={color} className="h-full w-full" />
              </span>
            )}
            <div className="hero-in relative" style={{ paddingTop: cw * 0.26, animationDelay: `${i * 120}ms` }}>
              {won && (
                <span className="crown-in absolute left-1/2 z-10" style={{ top: 0, marginLeft: -cw * 0.2 }}>
                  <Crown size={cw * 0.4} />
                </span>
              )}
              <div className={cx(!won && 'opacity-85')}>
                <Fan ids={x.ids} players={players} width={cw} corner={x.place} />
              </div>
            </div>
            <div className="relative mt-2.5 w-full text-center">
              <div className="line-clamp-2 text-[13px] leading-tight font-semibold text-balance">{x.label}</div>
              <div className={cx('num mt-0.5 text-[26px] leading-none', won ? 'text-ink' : 'text-muted')}>{x.main}</div>
              {x.sub && <div className="mt-1 text-2xs text-muted tnum">{x.sub}</div>}
            </div>
          </div>
        );
      })}
      <div className="relative z-[1] col-start-2 row-start-1 flex flex-col items-center gap-1">
        <span className="display flex h-11 w-11 items-center justify-center rounded-full bg-raised text-sm shadow-[inset_0_1px_0_0_oklch(1_0_0/0.18),0_8px_18px_-8px_#000]">vs</span>
        {gap && <span className="text-center text-2xs leading-tight text-muted tnum">{gap}</span>}
      </div>
    </div>
  );
}
