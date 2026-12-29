/**
 * Elo-Rennen: der ganze Verlauf zum Abspielen. Alle starten beim Startwert, die Linien wachsen Partie für Partie,
 * die Spielerbilder fahren an den Spitzen mit und die Rangliste sortiert sich dabei um.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EloTimeline } from '../../analytics/eloViews';
import type { Player } from '../../domain/types';
import { Crown } from '../components/art';
import { IconPauseFill, IconPlayFill } from '../components/icons';
import { Avatar, cx, fmtElo, fmtSigned } from '../components/ui';
import { sparks } from '../fly';
import { calm, onEnter, useFlip } from '../motion';
import { haptic } from '../platform';
import { CH, fmtAxis, niceTicks, useSize } from './core';

/** Steigung je Stützstelle (monoton, Schrittweite 1), Lücken bleiben Lücken */
export function raceSlopes(v: readonly (number | null)[]): number[] {
  return v.map((y, i) => {
    const a = v[i - 1];
    const b = v[i + 1];
    if (y === null || y === undefined || a === null || a === undefined || b === null || b === undefined) return 0;
    const s0 = y - a;
    const s1 = b - y;
    if (s0 * s1 <= 0) return 0;
    return Math.sign(s0) * Math.min(Math.abs(s0), Math.abs(s1), Math.abs(s0 + s1) / 4) * 2;
  });
}

/** Wert der Kurve an der Stelle `pos` (0 = Start, i = nach der i-ten Partie); null vor dem Einstieg */
export function raceAt(v: readonly (number | null)[], m: readonly number[], pos: number): number | null {
  const k = Math.min(v.length - 1, Math.floor(pos));
  const y0 = v[k];
  if (y0 === null || y0 === undefined) return null;
  const y1 = v[k + 1];
  const t = pos - k;
  if (t <= 0 || y1 === null || y1 === undefined) return y0;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m[k]! + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m[k + 1]!;
}

/** Höhen mit Mindestabstand: überlappende Gruppen verteilen sich gleichmäßig um ihre Mitte. */
export function spread(pts: readonly { id: string; y: number }[], gap: number, lo: number, hi: number): Map<string, number> {
  const s = [...pts].sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1));
  interface Group {
    ids: string[];
    sum: number;
    c: number;
  }
  const g: Group[] = [];
  const clampC = (x: Group) => {
    const half = ((x.ids.length - 1) * gap) / 2;
    x.c = Math.max(lo + half, Math.min(hi - half, x.sum / x.ids.length));
  };
  for (const p of s) {
    let cur: Group = { ids: [p.id], sum: p.y, c: p.y };
    clampC(cur);
    while (g.length) {
      const last = g[g.length - 1]!;
      const need = ((last.ids.length + cur.ids.length) / 2) * gap;
      if (cur.c - last.c >= need - 1e-6) break;
      g.pop();
      cur = { ids: [...last.ids, ...cur.ids], sum: last.sum + cur.sum, c: 0 };
      clampC(cur);
    }
    g.push(cur);
  }
  const out = new Map<string, number>();
  for (const x of g) x.ids.forEach((id, i) => out.set(id, x.c + (i - (x.ids.length - 1) / 2) * gap));
  return out;
}

interface Lane {
  id: string;
  v: (number | null)[];
  m: number[];
  first: number;
  color: string;
  player: Player | undefined;
}

const HEAD = 28;

export function EloRace({
  timeline,
  players,
  caption,
  onSelect,
  height = 270,
  className,
  autoplay = true,
}: {
  timeline: EloTimeline;
  players: Map<string, Player>;
  /** Beschriftung nach der i-ten Partie (1-basiert); 0 = Start */
  caption: (i: number) => ReactNode;
  onSelect?: (id: string) => void;
  height?: number;
  className?: string;
  autoplay?: boolean;
}) {
  const uid = useId();
  const [ref, w] = useSize<HTMLDivElement>();
  const n = timeline.games.length;
  const lanes = useMemo<Lane[]>(
    () =>
      timeline.paths.map((p) => ({
        id: p.playerId,
        v: p.r,
        m: raceSlopes(p.r),
        first: p.r.findIndex((x) => x !== null),
        color: players.get(p.playerId)?.color ?? '#64748B',
        player: players.get(p.playerId),
      })),
    [timeline, players],
  );
  const [pos, setPos] = useState(n);
  const [playing, setPlaying] = useState(false);
  const at = useRef(n);
  // je Partie höchstens 0,95 s, das ganze Rennen höchstens rund 16 s
  const perGame = Math.min(950, Math.max(90, 16000 / Math.max(1, n)));

  const go = useCallback((p: number) => {
    at.current = p;
    setPos(p);
  }, []);
  // Neue Wertung oder neue Partie: ans Ende
  useEffect(() => {
    setPlaying(false);
    go(n);
  }, [timeline, n, go]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const p = Math.min(n, at.current + dt / perGame);
      go(p);
      if (p >= n) setPlaying(false);
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, n, perGame, go]);

  const start = useCallback(() => {
    if (at.current >= n - 1e-6) go(0);
    setPlaying(true);
  }, [n, go]);

  // Beim ersten Hinsehen einmal von allein
  const seen = useRef(false);
  useEffect(() => {
    if (!autoplay || seen.current || !ref.current || n < 2 || calm()) return;
    return onEnter(ref.current, () => {
      seen.current = true;
      start();
    });
  }, [autoplay, n, start, ref, w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const lo0 = timeline.start - 28;
  const hi0 = timeline.start + 28;
  // Bereich bis zur aktuellen Stelle; er wächst mit, damit nichts springt
  const [lo, hi] = useMemo(() => {
    let a = lo0;
    let b = hi0;
    for (const l of lanes) {
      for (let i = l.first; i <= Math.floor(pos) && i < l.v.length; i++) {
        const y = l.v[i];
        if (y === null || y === undefined) continue;
        if (y < a) a = y;
        if (y > b) b = y;
      }
      const y = raceAt(l.v, l.m, pos);
      if (y !== null) {
        a = Math.min(a, y);
        b = Math.max(b, y);
      }
    }
    const pad = (b - a) * 0.09;
    return [a - pad, b + pad];
  }, [lanes, pos, lo0, hi0]);

  const m = { l: 40, r: HEAD + 14, t: 14, b: 24 };
  const iw = Math.max(10, w - m.l - m.r);
  const ih = height - m.t - m.b;
  const span = Math.max(Math.min(4, n), pos);
  const x = (i: number) => m.l + (i / Math.max(1e-6, span)) * iw;
  const y = (v: number) => m.t + ih - ((v - lo) / Math.max(1e-6, hi - lo)) * ih;
  const ticks = niceTicks(lo, hi, 4).filter((t) => t > lo && t < hi && Number.isInteger(t));

  const live = lanes.flatMap((l) => {
    const v = raceAt(l.v, l.m, pos);
    return v === null ? [] : [{ ...l, now: v }];
  });
  const heads = spread(
    live.map((l) => ({ id: l.id, y: y(l.now) })),
    HEAD - 3,
    m.t + 4,
    m.t + ih - 4,
  );
  const ranking = [...live].sort((a, b) => b.now - a.now || (a.id < b.id ? -1 : 1));
  const list = useFlip<HTMLOListElement>(ranking.map((r) => r.id).join());
  // Die Krone sitzt auf dem führenden Kopf und springt beim Wechsel an der Spitze
  const lead = pos > 0.02 && ranking.length > 1 && ranking[0]!.now > ranking[1]!.now ? ranking[0]! : null;
  const crown = useRef<HTMLSpanElement>(null);
  const held = useRef<{ id: string; y: number } | null>(null);
  useLayoutEffect(() => {
    const was = held.current;
    const at = lead ? (heads.get(lead.id) ?? 0) : 0;
    held.current = lead ? { id: lead.id, y: at } : null;
    const el = crown.current;
    if (!lead || !was || was.id === lead.id || !el || calm() || typeof el.animate !== 'function') return;
    const d = was.y - at;
    el.animate([{ transform: `translateY(${d.toFixed(1)}px)` }, { transform: `translate(15px, ${(d * 0.42 - 12).toFixed(1)}px) rotate(26deg) scale(1.25)`, offset: 0.5 }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(0.35, 0.6, 0.3, 1)' });
    if (playing) sparks(ref.current?.querySelector(`[data-head="${CSS.escape(lead.id)}"]`) ?? null, [lead.color, '#ffe9a8'], { n: 12, reach: 32, delay: 380 });
  });
  const path = (l: Lane): string => {
    const k = Math.min(l.v.length - 1, Math.floor(pos));
    if (l.first < 0 || l.first > pos) return '';
    let d = `M${x(l.first).toFixed(1)},${y(l.v[l.first]!).toFixed(1)}`;
    const seg = (i: number, t: number) => {
      // Teilstück einer Hermite-Kurve als Bézier (für t < 1 nach de Casteljau geteilt)
      const y0 = l.v[i]!;
      const y1 = l.v[i + 1]!;
      const c1 = y0 + l.m[i]! / 3;
      const c2 = y1 - l.m[i + 1]! / 3;
      const lerp = (a: number, b: number) => a + (b - a) * t;
      const a1 = lerp(y0, c1);
      const b1 = lerp(c1, c2);
      const c3 = lerp(c2, y1);
      const a2 = lerp(a1, b1);
      const b2 = lerp(b1, c3);
      const e = lerp(a2, b2);
      d += `C${x(i + t / 3).toFixed(1)},${y(a1).toFixed(1)} ${x(i + (2 * t) / 3).toFixed(1)},${y(a2).toFixed(1)} ${x(i + t).toFixed(1)},${y(e).toFixed(1)}`;
    };
    for (let i = l.first; i < k; i++) seg(i, 1);
    if (pos > k && k < l.v.length - 1) seg(k, pos - k);
    return d;
  };
  const game = Math.ceil(pos - 1e-6);
  const xStep = Math.max(1, Math.ceil(span / Math.max(2, Math.floor(iw / 48))));
  return (
    <div className={className}>
      <div className="mb-1 flex min-h-11 items-center gap-3">
        <button
          type="button"
          onClick={() => {
            haptic('tap');
            if (playing) setPlaying(false);
            else start();
          }}
          aria-label={playing ? 'Elo-Rennen anhalten' : 'Elo-Rennen abspielen'}
          className="press btn-wiz flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
        >
          {playing ? <IconPauseFill size={22} /> : <IconPlayFill size={22} />}
        </button>
        <div className="min-w-0 flex-1 text-[13px] leading-snug text-muted" aria-live="off">
          {caption(game)}
        </div>
      </div>
      <div className="flex flex-col gap-x-5 gap-y-3 sm:flex-row">
        <div className="min-w-0 flex-1">
          <div ref={ref} className="relative w-full select-none" style={{ height }} role="img" aria-label={`Elo-Rennen: Verlauf aller Ratings ab dem Startwert ${fmtElo(timeline.start)}`}>
            {w > 0 && (
              <>
                <svg width={w} height={height} className="absolute inset-0" style={{ overflow: 'visible' }} aria-hidden="true">
                  <defs>
                    {lanes.map((l) => (
                      <linearGradient key={l.id} id={`${uid}${l.id}`} gradientUnits="userSpaceOnUse" x1={m.l} x2={x(Math.max(pos, 0.01))} y1={0} y2={0}>
                        <stop offset="0" stopColor={l.color} stopOpacity={0.28} />
                        <stop offset="0.75" stopColor={l.color} stopOpacity={0.9} />
                        <stop offset="1" stopColor={l.color} />
                      </linearGradient>
                    ))}
                    <linearGradient id={`${uid}hot`} gradientUnits="userSpaceOnUse" x1={x(pos) - 90} x2={x(pos)} y1={0} y2={0}>
                      <stop offset="0" stopColor="#fff" stopOpacity={0} />
                      <stop offset="1" stopColor="#fff" stopOpacity={0.9} />
                    </linearGradient>
                  </defs>
                  {ticks.map((t) => (
                    <g key={t} opacity={Math.min(1, Math.min(t - lo, hi - t) / Math.max(1, (hi - lo) * 0.02))}>
                      <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke={CH.grid} />
                      <text x={m.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={CH.dim}>
                        {fmtAxis(t).replace('.', '')}
                      </text>
                    </g>
                  ))}
                  <line x1={m.l} x2={m.l + iw} y1={y(timeline.start)} y2={y(timeline.start)} stroke={CH.axis} strokeWidth={1.5} strokeDasharray="2 5" strokeLinecap="round" />
                  {Array.from({ length: Math.floor(span) + 1 }, (_, i) => i)
                    .filter((i) => i % xStep === 0)
                    .map((i) => (
                      <text key={i} x={x(i)} y={height - 5} textAnchor="middle" fontSize={11} fill={CH.dim}>
                        {i === 0 ? 'Start' : i}
                      </text>
                    ))}
                  {live.map((l) => (
                    <g key={l.id}>
                      <path d={path(l)} fill="none" stroke={l.color} strokeWidth={9} strokeOpacity={0.12} strokeLinejoin="round" strokeLinecap="round" />
                      <path d={path(l)} fill="none" stroke={`url(#${uid}${l.id})`} strokeWidth={2.75} strokeLinejoin="round" strokeLinecap="round" />
                      <path d={path(l)} fill="none" stroke={`url(#${uid}hot)`} strokeWidth={3.25} strokeLinejoin="round" strokeLinecap="round" style={{ opacity: playing ? 1 : 0, transition: 'opacity 700ms ease' }} />
                    </g>
                  ))}
                  {live.map((l) => (
                    <path key={l.id} d={`M${x(pos).toFixed(1)},${y(l.now).toFixed(1)}L${(x(pos) + 9).toFixed(1)},${(heads.get(l.id) ?? 0).toFixed(1)}`} stroke={l.color} strokeWidth={2} strokeLinecap="round" fill="none" />
                  ))}
                </svg>
                {live.map((l) => (
                  <span key={l.id} data-head={l.id} className="absolute top-0 left-0" style={{ transform: `translate(${(x(pos) + 7).toFixed(1)}px, ${((heads.get(l.id) ?? 0) - HEAD / 2).toFixed(1)}px)`, transition: playing ? 'transform 90ms linear' : 'transform 300ms var(--ease-soft)' }}>
                    <span className="absolute -inset-2 rounded-full" style={{ background: `radial-gradient(closest-side, ${l.color}, transparent)`, opacity: playing ? 0.6 : 0, transition: 'opacity 500ms ease' }} />
                    <Avatar player={l.player} size={HEAD} solid className="relative ring-2 ring-panel" />
                  </span>
                ))}
                {lead && (
                  <span className="absolute top-0 left-0" style={{ transform: `translate(${(x(pos) + 7 + HEAD / 2 - 9).toFixed(1)}px, ${((heads.get(lead.id) ?? 0) - HEAD / 2 - 13).toFixed(1)}px)`, transition: playing ? 'transform 90ms linear' : 'transform 300ms var(--ease-soft)' }}>
                    <span ref={crown} className="block">
                      <Crown size={18} />
                    </span>
                  </span>
                )}
              </>
            )}
          </div>
          <input
            type="range"
            className="range mt-1 w-full"
            aria-label="Stelle im Elo-Rennen"
            aria-valuetext={game === 0 ? 'Start' : `nach Partie ${game} von ${n}`}
            min={0}
            max={n}
            step="any"
            value={pos}
            style={{ '--at': `${(pos / Math.max(1, n)) * 100}%` } as React.CSSProperties}
            onChange={(e) => {
              setPlaying(false);
              go(Number(e.target.value));
            }}
            // Losgelassen rastet das Rennen auf der nächsten Partie ein
            onPointerUp={() => !playing && go(Math.round(at.current))}
          />
        </div>
        <ol ref={list} className="relative grid shrink-0 grid-cols-2 content-start gap-x-3 sm:w-52 sm:grid-cols-1" aria-label="Stand an dieser Stelle">
          {ranking.map((l, i) => {
            const d = l.now - timeline.start;
            const body = (
              <>
                <span className={cx('num w-4 text-right text-sm', i === 0 ? 'text-gold' : 'text-dim')}>{i + 1}</span>
                <Avatar player={l.player} size={24} solid />
                <span className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-tight font-medium">{l.player?.name ?? '?'}</span>
                <span className="text-right leading-none">
                  <span className="num block text-sm">{fmtElo(l.now)}</span>
                  <span className={cx('text-2xs font-semibold tnum', d >= 0.5 ? 'text-pos' : d <= -0.5 ? 'text-neg' : 'text-dim')}>{fmtSigned(Math.round(d))}</span>
                </span>
              </>
            );
            return (
              <li key={l.id} data-flip={l.id}>
                {onSelect ? (
                  <button type="button" onClick={() => onSelect(l.id)} className="press flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left hover:bg-white/[0.035]" aria-label={`${i + 1}. ${l.player?.name ?? '?'}, Elo ${fmtElo(l.now)}`}>
                    {body}
                  </button>
                ) : (
                  <span className="flex min-h-11 items-center gap-2 px-1">{body}</span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
