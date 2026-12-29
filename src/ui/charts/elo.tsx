/**
 * Elo-Grafiken: Rangliste als „Gebirge“ (Glockenkurven aus Rating ± Unsicherheit) und Siegchancen-Prognose.
 * Positionen in % der Plot-Spalte ⇒ kaum Messung nötig, voll responsiv.
 */
import { useId, useRef, type ReactNode } from 'react';
import { count } from '../../analytics/format';
import type { Player } from '../../domain/types';
import { Avatar, cx, fmtElo, fmtPct } from '../components/ui';
import { useEntered, useFlip } from '../motion';
import { CH, niceTicks, useSize } from './core';

export interface LadderItem {
  id: string;
  player?: Player;
  name: string;
  color: string;
  r: number;
  rd: number;
  lo95: number;
  hi95: number;
  games: number;
  provisional: boolean;
  rank: number;
  nextName?: string | null;
  pNext?: number | null;
}

/** Punkte der Glockenkurve in σ-Schritten: dicht am Gipfel, weit am Fuß */
const Z = [-3, -2.6, -2.2, -1.85, -1.5, -1.2, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.85, 2.2, 2.6, 3];

/**
 * Rangliste der Ratings als Gebirge: Jeder Berg ist die Glockenkurve eines Ratings. Sein Gipfel steht beim Rating,
 * seine Breite zeigt die Unsicherheit σ: hoch und schmal = sicher, flach und breit = noch offen.
 */
export function RatingLadder({
  items,
  start,
  onSelect,
  ariaLabel,
  compact,
  empty = 'Noch keine abgeschlossenen Partien',
}: {
  items: LadderItem[];
  start: number;
  onSelect?: (id: string) => void;
  ariaLabel: string;
  compact?: boolean;
  empty?: ReactNode;
}) {
  const uid = useId();
  const [axisRef, axisW] = useSize<HTMLSpanElement>();
  const box = useRef<HTMLDivElement>(null);
  const entered = useEntered(box);
  const list = useFlip<HTMLOListElement>(items.map((i) => i.id).join());
  if (!items.length) return <p className="py-6 text-center text-sm text-dim">{empty}</p>;
  const d0 = Math.floor(Math.min(start - 40, ...items.map((i) => i.r - 2.1 * i.rd)) / 50) * 50;
  const d1 = Math.ceil(Math.max(start + 40, ...items.map((i) => i.r + 2.1 * i.rd)) / 50) * 50;
  // So viele runde Zahlen, wie nebeneinander passen (≈ 44 px je Zahl)
  const maxLabels = axisW > 0 ? Math.max(2, Math.floor(axisW / 44)) : 4;
  const tickLabels = niceTicks(d0, d1, maxLabels - 1).filter((t) => t >= d0 && t <= d1);
  const raw = (v: number) => ((v - d0) / Math.max(1e-9, d1 - d0)) * 100;
  const pos = (v: number) => Math.max(0, Math.min(100, raw(v)));
  const sharp = Math.min(...items.map((i) => i.rd));
  const height = (rd: number) => Math.max(0.36, sharp / Math.max(1e-9, rd));
  const rowH = compact ? 50 : 58;
  const hillH = compact ? 62 : 80;
  const grid = compact ? 'grid-cols-[1.1rem_minmax(5.5rem,34%)_minmax(0,1fr)_3.4rem]' : 'grid-cols-[1.25rem_minmax(6.5rem,28%)_minmax(0,1fr)_3.75rem]';
  return (
    <div role="group" aria-label={ariaLabel} ref={box}>
      <ol ref={list} className="relative flex flex-col pt-2">
        {items.map((it, k) => {
          const label = `${it.rank}. ${it.name}: ${fmtElo(it.r)} ± ${fmtElo(it.rd)}${it.provisional ? ' (vorläufig)' : ''}, 95-%-Bereich ${fmtElo(it.lo95)} bis ${fmtElo(it.hi95)}, ${it.games} Partien`;
          const h = height(it.rd) * 92;
          const pts = Z.map((z) => `${(raw(it.r + z * it.rd) * 10).toFixed(1)},${(100 - h * Math.exp((-z * z) / 2)).toFixed(1)}`).join(' L');
          const body = (
            <>
              <span className={cx('num text-right text-sm', it.rank === 1 ? 'text-gold' : 'text-dim')}>{it.rank}</span>
              <span className="flex min-w-0 items-center gap-2">
                <Avatar player={it.player} size={compact ? 28 : 32} />
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm leading-tight font-semibold">{it.name}</span>
                  <span className={cx('block truncate text-2xs tnum', it.provisional ? 'text-warn' : 'text-dim')}>{it.provisional ? 'vorläufig' : count(it.games, 'Partie', 'Partien')}</span>
                </span>
              </span>
              <span className="pointer-events-none relative self-stretch" aria-hidden="true">
                <svg
                  viewBox="0 0 1000 100"
                  preserveAspectRatio="none"
                  className="absolute inset-x-0 bottom-0 w-full overflow-hidden"
                  style={{ height: hillH, transformOrigin: '50% 100%', transform: `scaleY(${entered ? 1 : 0})`, transition: `transform 900ms var(--ease-snap) ${Math.min(k, 9) * 70}ms` }}
                >
                  <defs>
                    <linearGradient id={`${uid}${k}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={it.color} stopOpacity={0.85} />
                      <stop offset="1" stopColor={it.color} stopOpacity={0.1} />
                    </linearGradient>
                  </defs>
                  {/* deckender Untergrund, damit der Berg davor den dahinter verdeckt */}
                  <path d={`M${pts} Z`} fill="var(--color-panel)" fillOpacity={0.72} />
                  <path d={`M${pts} Z`} fill={`url(#${uid}${k})`} />
                  <path d={`M${pts}`} fill="none" stroke={it.color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="absolute inset-x-0 bottom-0 h-px bg-line" />
                <span className="absolute inset-y-0 border-l border-dashed" style={{ left: `${pos(start)}%`, borderColor: CH.axis }} />
                {/* Gipfel */}
                <span
                  className="absolute h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full transition-opacity duration-500"
                  style={{
                    left: `${pos(it.r)}%`,
                    bottom: (h / 100) * hillH,
                    background: it.provisional ? 'var(--color-panel)' : '#fff',
                    boxShadow: `0 0 0 2px ${it.color}, 0 0 12px 2px color-mix(in srgb, ${it.color} 70%, transparent)`,
                    opacity: entered ? 1 : 0,
                    transitionDelay: `${400 + Math.min(k, 9) * 70}ms`,
                  }}
                />
              </span>
              <span className="text-right leading-tight">
                <span className="num block text-[17px]">{fmtElo(it.r)}</span>
                <span className="block text-2xs text-dim tnum">±{fmtElo(it.rd)}</span>
              </span>
              {!compact && (
                <span
                  className={cx(
                    'float pointer-events-none absolute right-2 z-20 hidden w-64 rounded-2xl px-3.5 py-3 text-left text-xs group-hover:block group-focus-visible:block',
                    it.rank <= 2 ? 'top-full mt-1' : 'bottom-full mb-1',
                  )}
                >
                  <span className="mb-1 block text-sm font-bold text-ink">
                    {it.rank}. {it.name}
                  </span>
                  {(
                    [
                      ['Rating', fmtElo(it.r)],
                      ['Unsicherheit σ', fmtElo(it.rd)],
                      ['95-%-Bereich', `${fmtElo(it.lo95)} – ${fmtElo(it.hi95)}`],
                      ['Partien', String(it.games)],
                    ] as const
                  ).map(([l, v]) => (
                    <span key={l} className="flex justify-between gap-2 py-px text-muted">
                      {l} <span className="font-semibold text-ink tnum">{v}</span>
                    </span>
                  ))}
                  {it.nextName && it.pNext !== null && it.pNext !== undefined && (
                    <span className="mt-1 block text-dim">
                      Wirklich stärker als {it.nextName}: <span className="font-semibold text-ink tnum">{fmtPct(it.pNext * 100, 0)}</span>
                    </span>
                  )}
                  {it.provisional && <span className="mt-1 block text-warn">Vorläufig: noch wenig Information (σ hoch)</span>}
                </span>
              )}
            </>
          );
          const cls = cx('group relative grid w-full items-center gap-2 rounded-xl px-1.5 text-left', grid);
          return (
            <li key={it.id} data-flip={it.id} style={{ height: rowH }}>
              {onSelect ? (
                <button type="button" onClick={() => onSelect(it.id)} aria-label={label} className={cx(cls, 'h-full transition-colors hover:bg-white/[0.035] focus-visible:bg-white/[0.035]')}>
                  {body}
                </button>
              ) : (
                <div className={cx(cls, 'h-full')} aria-label={label} role="listitem">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className={cx('grid gap-2 px-1.5', grid)} aria-hidden="true">
        <span />
        <span />
        <span ref={axisRef} className="relative h-6">
          {tickLabels.map((t) => {
            const p = pos(t);
            return (
              <span key={t} className={cx('absolute top-1 text-2xs tnum', p < 6 ? '' : p > 94 ? '-translate-x-full' : '-translate-x-1/2', t === start ? 'font-semibold text-muted' : 'text-dim')} style={{ left: `${p}%` }}>
                {fmtElo(t)}
              </span>
            );
          })}
        </span>
        <span />
      </div>
      {!compact && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1.5 text-xs text-dim">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_2px_var(--color-muted)]" /> Gipfel = Rating
          </span>
          <span className="flex items-center gap-1.5">
            <svg width={26} height={12} viewBox="0 0 26 12">
              <path d="M0 12C8 12 9 1 13 1S18 12 26 12" fill="var(--color-muted)" fillOpacity={0.3} stroke="var(--color-muted)" strokeWidth={1.5} />
            </svg>
            Breite = Unsicherheit σ
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full shadow-[0_0_0_2px_var(--color-muted)]" /> vorläufig
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 border-l border-dashed" style={{ borderColor: CH.ink2 }} /> Start {fmtElo(start)}
          </span>
        </div>
      )}
    </div>
  );
}

export interface ForecastItem {
  id: string;
  label: string;
  players: (Player | undefined)[];
  color: string;
  p: number;
  r: number;
  rd: number;
  provisional: boolean;
}

/** Siegchancen vor der Partie: horizontale Balken, sortiert nach Chance, mit Gleichverteilungs-Marke. */
export function PreGameForecast({ items, ariaLabel }: { items: ForecastItem[]; ariaLabel: string }) {
  const sorted = [...items].sort((a, b) => b.p - a.p);
  const list = useFlip<HTMLDivElement>(sorted.map((i) => i.id).join());
  if (items.length < 2) return null;
  const max = Math.max(...sorted.map((i) => i.p), 1 / items.length);
  const fair = 1 / items.length;
  return (
    <div ref={list} role="list" aria-label={ariaLabel} className="relative flex flex-col gap-2">
      {sorted.map((it) => (
        <div key={it.id} data-flip={it.id} role="listitem" aria-label={`${it.label}: ${fmtPct(it.p * 100, 0)} Siegchance`} className="grid grid-cols-[minmax(5.5rem,38%)_minmax(0,1fr)_3.25rem] items-center gap-2.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex shrink-0 -space-x-1.5">
              {it.players.map((p, i) => (
                <Avatar key={i} player={p} size={26} solid={it.players.length > 1} />
              ))}
            </span>
            <span className="truncate text-[13px] font-medium text-ink">
              {it.label}
              {it.provisional && <span className="font-normal text-dim"> · vorl.</span>}
            </span>
          </span>
          <span className="well relative h-5 rounded-full">
            <span
              className="bar-grow absolute inset-y-1 left-1 min-w-3 rounded-full transition-[width] duration-700 ease-soft"
              style={{ width: `calc(${(it.p / max) * 100}% - 8px)`, background: `linear-gradient(90deg, color-mix(in oklab, ${it.color} 60%, transparent), ${it.color})` }}
            />
            <span className="absolute -inset-y-0.5 border-l-2 border-dotted" style={{ left: `${(fair / max) * 100}%`, borderColor: CH.ink2 }} aria-hidden="true" />
          </span>
          <span className="num text-right text-[15px]">{fmtPct(it.p * 100, 0)}</span>
        </div>
      ))}
      <p className="text-xs text-dim">
        Gestrichelt: reiner Zufall ({fmtPct(fair * 100, 0)}). Elo 3.1 inkl. Unsicherheit – Glück entscheidet trotzdem oft.
      </p>
    </div>
  );
}
