/** Linien-, Fluss- und Mini-Diagramme: weiche Kurven, zeichnen sich beim ersten Hinsehen und gleiten bei neuen Werten. */
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx, fmtNum, fmtProb } from '../components/ui';
import { calm, useDrawIn, useEntered, useTween, useTweenRows } from '../motion';
import { CH, curveAt, curvePath, declutter, fmtAxis, Legend, niceTicks, scale, segments, textPx, Tip, TipRow, usePointerIndex, useSize, type Pt } from './core';

export interface LineSeries {
  id: string;
  label: string;
  short?: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
  /** Halbbreite eines Unsicherheitsbands je Punkt (z. B. σ) – wird als halbtransparente Fläche gezeichnet */
  band?: (number | null)[];
  /** Strichstärke (Standard 2,5) */
  width?: number;
  /** Verlaufsfläche unter der Linie */
  area?: boolean;
  /** nur Punkte, keine Linie (z. B. Einzelpartien hinter einer Trendlinie) */
  dots?: boolean;
  /** hohler Punkt am Anfang: Hier hat noch niemand gespielt */
  origin?: boolean;
}

const num = (v: number | null | undefined): number => (v === null || v === undefined || !Number.isFinite(v) ? NaN : v);

/** Schild am Linienende: Kürzel in Kartenfarbe, Rand in Linienfarbe */
function EndChip({ x, y, text, color, w, on }: { x: number; y: number; text: string; color: string; w: number; on: boolean }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` }}>
      <g style={{ transform: on ? 'none' : 'translateX(-8px) scale(0.3)', transition: 'transform 520ms var(--ease-bounce), opacity 200ms ease', opacity: on ? 1 : 0 }}>
        <rect x={0} y={-9} width={w} height={18} rx={9} fill={`color-mix(in oklab, ${color} 34%, var(--color-panel))`} stroke={color} strokeWidth={1.5} />
        <text x={w / 2} y={3.8} textAnchor="middle" fontSize={10.5} fontWeight={750} fill={CH.ink}>
          {text}
        </text>
      </g>
    </g>
  );
}

/** Länge des Schweifs hinter dem Kometen, der die Linie zieht */
const TAIL = 84;

export function LineChart({
  series,
  height = 220,
  xLabel = (i: number) => String(i),
  yFormat = (v: number) => fmtAxis(v),
  tipFormat,
  yDomain,
  refLines = [],
  directLabels = true,
  legend = true,
  ariaLabel,
  tipTitle,
  highlightX,
  bandLabel = '±',
  xAnchor = 0,
}: {
  series: LineSeries[];
  height?: number;
  xLabel?: (i: number) => string;
  yFormat?: (v: number) => string;
  tipFormat?: (v: number) => string;
  yDomain?: [number, number];
  refLines?: { y: number; label?: string; color?: string }[];
  directLabels?: boolean;
  legend?: boolean;
  ariaLabel: string;
  tipTitle?: (i: number) => ReactNode;
  highlightX?: number | null;
  /** Präfix der Bandbreite im Tooltip, z. B. „± σ“ */
  bandLabel?: string;
  /** Index, der beim Ausdünnen der x-Labels sicher beschriftet wird (z. B. die Null in der Mitte) */
  xAnchor?: number;
}) {
  const uid = useId();
  const [ref, w] = useSize<HTMLDivElement>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const visible = series.filter((s) => !hidden.has(s.id));
  const lines = visible.filter((s) => !s.dots);
  const count = Math.max(0, ...series.map((s) => s.values.length));
  const goal = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of visible)
      s.values.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) return;
        const b = num(s.band?.[i]) || 0;
        lo = Math.min(lo, v - b);
        hi = Math.max(hi, v + b);
      });
    for (const r of refLines) {
      lo = Math.min(lo, r.y);
      hi = Math.max(hi, r.y);
    }
    if (yDomain) [lo, hi] = yDomain;
    if (!Number.isFinite(lo)) [lo, hi] = [0, 1];
    const t = yDomain ? niceTicks(yDomain[0], yDomain[1], 4).filter((x) => x >= yDomain[0] && x <= yDomain[1]) : niceTicks(lo, hi, 4);
    return { lo: yDomain ? yDomain[0] : t[0]!, hi: yDomain ? yDomain[1] : t[t.length - 1]!, ticks: t };
  }, [visible, refLines, yDomain]);
  const [lo, hi] = useTween([goal.lo, goal.hi]) as [number, number];
  const shown = useTweenRows(visible.flatMap((s) => [{ id: s.id, v: s.values.map(num) }, ...(s.band ? [{ id: `${s.id}~b`, v: s.band.map(num) }] : [])]));

  // Platz für die Schilder am Linienende nach dem breitesten Kürzel
  const chipW = (s: LineSeries) => Math.max(22, Math.ceil(textPx(s.short ?? s.label.slice(0, 3), 10.5)) + 12);
  const chips = directLabels && lines.length <= 8;
  const m = { l: Math.max(30, 12 + Math.ceil(Math.max(...goal.ticks.map((t) => textPx(yFormat(t), 11))))), r: chips ? 8 + Math.max(0, ...lines.map(chipW)) : 10, t: 12, b: 26 };
  const iw = Math.max(10, w - m.l - m.r);
  const ih = height - m.t - m.b;
  const x = scale(0, Math.max(1, count - 1), m.l, m.l + iw);
  const y = scale(lo, hi, m.t + ih, m.t);
  const { idx, handlers } = usePointerIndex(count, m.l, m.l + iw);
  // Beim ersten Hinsehen zieht je Linie ein Komet seine Bahn; danach erscheinen die Schilder
  const [drawn, setDrawn] = useState(calm);
  const [focus, setFocus] = useState<string | null>(null);
  const comets = useRef<SVGGElement>(null);
  const tail = useRef<SVGLinearGradientElement>(null);
  const tracks = useRef<{ id: string; segs: Pt[][] }[]>([]);
  const clip = useDrawIn(ref, w > 0 ? iw + m.r + 6 : 0, 1250, (px) => {
    if (px === null) return setDrawn(true);
    const at = m.l - 8 + px;
    tail.current?.setAttribute('gradientTransform', `translate(${(at - TAIL).toFixed(1)} 0)`);
    tracks.current.forEach((t, i) => {
      const g = comets.current?.children[i] as SVGGElement | undefined;
      if (!g) return;
      const seg = t.segs.find((q) => at >= q[0]![0] && at <= q[q.length - 1]![0]);
      const h = seg ? curveAt(seg, at) : null;
      g.setAttribute('opacity', h === null ? '0' : '1');
      if (h !== null) g.setAttribute('transform', `translate(${at.toFixed(1)} ${h.toFixed(1)})`);
    });
  });
  const xStep = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(iw / Math.max(44, 14 + Math.max(...[0, count - 1].map((i) => textPx(xLabel(Math.max(0, i)), 11))))))));

  const ends = lines
    .map((s) => {
      const v = shown.get(s.id) ?? [];
      let li = v.length - 1;
      while (li >= 0 && !Number.isFinite(v[li]!)) li--;
      return li < 0 ? null : { id: s.id, x: x(li), y: y(v[li]!), text: s.short ?? s.label.slice(0, 3), w: chipW(s), color: s.color };
    })
    .filter((e): e is NonNullable<typeof e> => !!e && !!e.text)
    .sort((a, b) => a.x - b.x);
  // Das Schild steht am Ende seiner Linie, auch wenn sie früher aufhört als die anderen.
  // Entzerrt wird nur, was sich waagerecht überschneidet.
  const labelY = new Map<string, number>();
  for (let i = 0; i < ends.length; ) {
    let j = i + 1;
    let right = ends[i]!.x + ends[i]!.w;
    while (j < ends.length && ends[j]!.x <= right + 8) {
      right = Math.max(right, ends[j]!.x + ends[j]!.w);
      j++;
    }
    declutter(ends.slice(i, j).map((e) => ({ id: e.id, y: e.y })), 20, m.t + 6, m.t + ih - 4).forEach((v, id) => labelY.set(id, v));
    i = j;
  }
  // Beschriftung einer Hilfslinie dorthin, wo keine Kurve durchläuft (links, rechts oder Mitte, über oder unter der Linie)
  const gy = scale(goal.lo, goal.hi, m.t + ih, m.t);
  const refSpot = (r: { y: number; label?: string }) => {
    const lw = textPx(r.label ?? '', 10.5) + 4;
    const spots = [0, 1, 0.5, 0.25, 0.75].flatMap((f) => [-5, 14].map((dy) => ({ x: m.l + 6 + f * Math.max(0, iw - lw - 12), dy })));
    let best = spots[0]!;
    let room = -1;
    for (const sp of spots) {
      const mid = gy(r.y) + sp.dy - 4;
      if (mid < m.t || mid > m.t + ih - 2) continue;
      let near = 26;
      // Schilder am Linienende sind ebenfalls im Weg
      if (chips && ends.some((e) => Math.abs((labelY.get(e.id) ?? e.y) - mid) < 15 && e.x + 4 < sp.x + lw && e.x + e.w + 10 > sp.x)) near = 0;
      for (const s of visible)
        for (let px = sp.x - 4; px <= sp.x + lw + 4; px += 5) {
          const f = ((px - m.l) / iw) * Math.max(1, count - 1);
          const a = s.values[Math.floor(f)];
          const b = s.values[Math.ceil(f)] ?? a;
          if (a === null || a === undefined || b === null || b === undefined) continue;
          near = Math.min(near, Math.abs(gy(a + (b - a) * (f - Math.floor(f))) - mid));
        }
      if (near > room + 1.5) {
        room = near;
        best = sp;
      }
    }
    return best;
  };
  tracks.current = lines.map((s) => ({ id: s.id, segs: segments(shown.get(s.id) ?? [], x, y).map((seg) => seg.map((q) => q.p)) }));
  const step = (iw / Math.max(1, count - 1)) * 0.92;
  const beam = Math.max(18, Math.min(64, step));
  const dim = (id: string) => ({ opacity: focus && focus !== id ? 0.16 : 1, transition: 'opacity 220ms ease' });
  const tipRows = idx !== null ? visible.map((s) => ({ s, v: s.values[idx], b: s.band?.[idx] ?? null })).filter((r) => r.v !== null && r.v !== undefined && Number.isFinite(r.v)).sort((a, b) => b.v! - a.v!) : [];
  const xTicks = Array.from({ length: count }, (_, i) => i)
    .filter((i) => (i - xAnchor) % xStep === 0 || i === count - 1)
    .filter((i, j, arr) => i !== count - 1 || j === 0 || i - arr[j - 1]! >= xStep * 0.6);
  return (
    <div>
      {legend && <Legend items={series.map((s) => ({ id: s.id, label: s.label, color: s.color, dashed: s.dashed }))} hidden={hidden} onFocus={setFocus} onToggle={(id) => setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />}
      <div ref={ref} className="relative w-full select-none" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={ariaLabel} {...handlers} style={{ touchAction: 'pan-y', overflow: 'visible' }}>
            <defs>
              <clipPath id={`${uid}c`}>
                <rect ref={clip} x={m.l - 8} y={-6} width={iw + m.r + 14} height={height + 12} />
              </clipPath>
              <linearGradient id={`${uid}beam`} x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor={CH.ink} stopOpacity={0} />
                <stop offset="0.5" stopColor={CH.ink} stopOpacity={0.15} />
                <stop offset="1" stopColor={CH.ink} stopOpacity={0} />
              </linearGradient>
              {!drawn && (
                <linearGradient ref={tail} id={`${uid}t`} gradientUnits="userSpaceOnUse" x1={0} x2={TAIL} y1={0} y2={0}>
                  <stop offset="0" stopColor="#fff" stopOpacity={0} />
                  <stop offset="1" stopColor="#fff" stopOpacity={0.95} />
                </linearGradient>
              )}
              {lines
                .filter((s) => s.area)
                .map((s) => (
                  <linearGradient key={s.id} id={`${uid}a${s.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={s.color} stopOpacity={0.36} />
                    <stop offset="1" stopColor={s.color} stopOpacity={0} />
                  </linearGradient>
                ))}
            </defs>
            {goal.ticks.map((t) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? CH.axis : CH.grid} strokeWidth={1} />
                <text x={m.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={CH.dim}>
                  {yFormat(t)}
                </text>
              </g>
            ))}
            {xTicks.map((i) => (
              <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill={CH.dim}>
                {xLabel(i)}
              </text>
            ))}
            {highlightX !== undefined && highlightX !== null && <rect x={x(Math.max(0, highlightX - 0.5))} width={Math.max(2, x(1) - x(0))} y={m.t} height={ih} rx={4} fill={CH.warn} opacity={0.1} />}
            {refLines.map((r, i) => (
              <line key={i} x1={m.l} x2={m.l + iw} y1={y(r.y)} y2={y(r.y)} stroke={r.color ?? CH.axis} strokeDasharray="2 5" strokeLinecap="round" strokeWidth={1.5} />
            ))}
            <g clipPath={`url(#${uid}c)`}>
              {visible.map((s) => {
                if (!s.band || s.dots) return null;
                const v = shown.get(s.id) ?? [];
                const b = shown.get(`${s.id}~b`) ?? [];
                const both = v.map((q, i) => (Number.isFinite(b[i]!) ? q : NaN));
                return segments(both, x, y).map((seg, k) => {
                  const up = seg.map(({ i }): Pt => [x(i), y(v[i]! + b[i]!)]);
                  const dn = seg.map(({ i }): Pt => [x(i), y(v[i]! - b[i]!)]).reverse();
                  const d = seg.length === 1 ? `M${up[0]![0] - 3},${up[0]![1]}h6V${dn[0]![1]}h-6Z` : `${curvePath(up)}${curvePath(dn, 'L')}Z`;
                  return <path key={`${s.id}-b${k}`} d={d} fill={s.color} fillOpacity={0.13} style={dim(s.id)} />;
                });
              })}
              {visible.map((s) => {
                const v = shown.get(s.id) ?? [];
                if (s.dots)
                  return v.map((q, i) => (Number.isFinite(q) ? <circle key={`${s.id}-${i}`} cx={x(i)} cy={y(q)} r={idx === i ? 5 : 3.4} fill={s.color} fillOpacity={0.5} stroke={CH.surface} strokeWidth={1.5} /> : null));
                return segments(v, x, y).map((seg, k) => {
                  const p = seg.map((q) => q.p);
                  const d = curvePath(p);
                  return (
                    <g key={`${s.id}-${k}`} style={dim(s.id)}>
                      {s.area && p.length > 1 && <path d={`${d}V${m.t + ih}H${p[0]![0].toFixed(1)}Z`} fill={`url(#${uid}a${s.id})`} />}
                      {!s.dashed && <path d={d} fill="none" stroke={s.color} strokeWidth={9} strokeOpacity={0.13} strokeLinejoin="round" strokeLinecap="round" />}
                      <path d={d} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.5} strokeDasharray={s.dashed ? '1 6' : undefined} strokeLinejoin="round" strokeLinecap="round" />
                      {count <= 16 && p.map((q, i) => (i === 0 && s.origin ? null : <circle key={i} cx={q[0]} cy={q[1]} r={3} fill={s.color} stroke={CH.surface} strokeWidth={1.75} />))}
                      {s.origin && k === 0 && <circle cx={p[0]![0]} cy={p[0]![1]} r={4} fill={CH.surface} stroke={s.color} strokeWidth={2} />}
                      {!drawn && !s.dashed && p.length > 1 && <path d={d} fill="none" stroke={`url(#${uid}t)`} strokeWidth={(s.width ?? 2.5) + 0.75} strokeLinejoin="round" strokeLinecap="round" />}
                    </g>
                  );
                });
              })}
            </g>
            {!drawn && (
              <g ref={comets} pointerEvents="none">
                {lines.map((s) => (
                  <g key={s.id} opacity={0}>
                    <circle r={15} fill={s.color} opacity={0.2} />
                    <circle r={8} fill={s.color} opacity={0.5} />
                    <circle r={3.6} fill="#fff" />
                  </g>
                ))}
              </g>
            )}
            {/* Ankunft: Am Linienende breitet sich zweimal ein Ring aus */}
            {drawn &&
              !calm() &&
              ends.map((e) => (
                <circle key={e.id} className="ping" cx={e.x} cy={e.y} r={5} fill="none" stroke={e.color} strokeWidth={2} pointerEvents="none" />
              ))}
            {refLines.map((r, i) => {
              if (!r.label) return null;
              const sp = refSpot(r);
              return (
                <text key={i} x={sp.x} y={y(r.y) + sp.dy} fontSize={10.5} fontWeight={600} fill={CH.ink2} stroke={CH.surface} strokeWidth={3.5} paintOrder="stroke" strokeLinejoin="round">
                  {r.label}
                </text>
              );
            })}
            {idx !== null && (
              <g style={{ pointerEvents: 'none' }}>
                {/* Was nach der gewählten Stelle kommt, tritt zurück */}
                <g className="fade-in">
                  <rect x={0} y={m.t - 4} width={iw + m.r} height={ih + 6} fill={CH.surface} opacity={0.6} style={{ transform: `translateX(${x(idx).toFixed(1)}px) scaleX(${Math.max(0, (w - x(idx)) / Math.max(1, iw + m.r)).toFixed(4)})`, transition: 'transform 300ms var(--ease-snap)' }} />
                </g>
                <g style={{ transform: `translateX(${x(idx).toFixed(1)}px)`, transition: 'transform 300ms var(--ease-snap)' }}>
                  <rect x={-beam / 2} y={m.t - 4} width={beam} height={ih + 4} fill={`url(#${uid}beam)`} />
                  <line y1={m.t - 4} y2={m.t + ih} stroke={CH.ink} strokeOpacity={0.75} strokeWidth={1.25} />
                </g>
                {lines.map((s) => {
                  const v = num(s.values[idx]);
                  return Number.isFinite(v) ? (
                    <g key={s.id} style={{ ...dim(s.id), transform: `translate(${x(idx).toFixed(1)}px, ${y(v).toFixed(1)}px)`, transition: 'transform 300ms var(--ease-snap), opacity 220ms ease' }}>
                      <g key={idx} className="dot-pop">
                        <circle r={10} fill={s.color} opacity={0.26} />
                        <circle r={5} fill={s.color} stroke="#fff" strokeWidth={2} />
                      </g>
                    </g>
                  ) : null;
                })}
              </g>
            )}
            {chips && ends.map((e) => <EndChip key={e.id} x={Math.min(e.x + 6, w - e.w - 1)} y={labelY.get(e.id) ?? e.y} text={e.text} color={e.color} w={e.w} on={drawn} />)}
          </svg>
        )}
        <Tip show={idx !== null && tipRows.length > 0} x={idx !== null ? x(idx) : 0} y={m.t} width={w}>
          <div className="mb-1 font-bold text-ink">{idx !== null ? (tipTitle ? tipTitle(idx) : xLabel(idx)) : ''}</div>
          {tipRows.map((r) => (
            <TipRow
              key={r.s.id}
              color={r.s.color}
              label={r.s.label}
              value={
                <>
                  {(tipFormat ?? yFormat)(r.v!)}
                  {r.b !== null && Number.isFinite(r.b) && (
                    <span className="font-normal text-dim">
                      {' '}
                      {bandLabel} {fmtNum(r.b, 0)}
                    </span>
                  )}
                </>
              }
            />
          ))}
        </Tip>
      </div>
    </div>
  );
}

/* ================================================= Siegchance als Fluss */

export interface RiverItem {
  id: string;
  label: string;
  short?: string;
  color: string;
}

/**
 * Anteile über die Zeit, zusammen immer 100 %: Jede Partei ist ein Farbband, seine Dicke ist die Siegchance.
 * Alle Grenzen nutzen dieselbe Überblendung zwischen zwei Punkten, darum können sich die Bänder nie kreuzen.
 */
export function River({
  items,
  history,
  height = 170,
  xLabel = (i: number) => String(i),
  tipTitle,
  highlightX,
  legend = true,
  ariaLabel,
}: {
  items: RiverItem[];
  /** history[t][i] in 0…1 */
  history: readonly (readonly number[])[];
  height?: number;
  xLabel?: (i: number) => string;
  tipTitle?: (i: number) => ReactNode;
  highlightX?: number | null;
  legend?: boolean;
  ariaLabel: string;
}) {
  const uid = useId();
  const [ref, w] = useSize<HTMLDivElement>();
  const n = history.length;
  const share = (t: number, i: number) => {
    const sum = history[t]!.reduce((a, b) => a + b, 0) || 1;
    return (history[t]![i] ?? 0) / sum;
  };
  // Obergrenzen der Bänder, aufsummiert
  const rows = items.map((it, i) => ({ id: it.id, v: history.map((_, t) => items.slice(0, i + 1).reduce((a, _x, k) => a + share(t, k), 0)) }));
  const cum = useTweenRows(rows);
  const m = { l: 40, r: 12, t: 8, b: 26 };
  const iw = Math.max(10, w - m.l - m.r);
  const ih = height - m.t - m.b;
  const x = scale(0, Math.max(1, n - 1), m.l, m.l + iw);
  const y = scale(0, 1, m.t, m.t + ih);
  const { idx, handlers } = usePointerIndex(n, m.l, m.l + iw);
  const front = useRef<HTMLSpanElement>(null);
  const clip = useDrawIn(ref, w > 0 ? iw : 0, 1300, (px) => {
    const el = front.current;
    if (!el) return;
    el.style.opacity = px === null ? '0' : '1';
    if (px !== null) el.style.transform = `translateX(${px.toFixed(1)}px)`;
  });
  const entered = useEntered(ref);
  const xStep = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 44))));
  const edge = (v: readonly number[], back: boolean) => {
    const p = v.map((q, i): Pt => [x(i), y(q)]);
    const o = back ? [...p].reverse() : p;
    return o.map(([px, py], i) => {
      if (!i) return `${back ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`;
      const [qx, qy] = o[i - 1]!;
      const mx = ((px + qx) / 2).toFixed(1);
      return `C${mx},${qy.toFixed(1)} ${mx},${py.toFixed(1)} ${px.toFixed(1)},${py.toFixed(1)}`;
    }).join('');
  };
  const zero = history.map(() => 0);
  const tip = idx === null ? [] : items.map((it, i) => ({ it, p: share(idx, i) })).sort((a, b) => b.p - a.p);
  return (
    <div>
      {legend && <Legend items={items.map((s) => ({ id: s.id, label: s.label, color: s.color }))} />}
      <div ref={ref} className="relative w-full select-none" style={{ height }}>
        {w > 0 && n > 0 && (
          <svg width={w} height={height} role="img" aria-label={ariaLabel} {...handlers} style={{ touchAction: 'pan-y' }}>
            <defs>
              <clipPath id={`${uid}c`}>
                <rect ref={clip} x={m.l} y={0} width={iw} height={height} />
              </clipPath>
              <clipPath id={`${uid}r`}>
                <rect x={m.l} y={m.t} width={iw} height={ih} rx={12} />
              </clipPath>
              {items.map((it) => (
                <linearGradient key={it.id} id={`${uid}g${it.id}`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor={it.color} stopOpacity={0.5} />
                  <stop offset="1" stopColor={it.color} stopOpacity={0.95} />
                </linearGradient>
              ))}
            </defs>
            <rect x={m.l} y={m.t} width={iw} height={ih} rx={12} fill="var(--color-surface)" />
            <g clipPath={`url(#${uid}r)`}>
              <g clipPath={`url(#${uid}c)`}>
                {n > 1 &&
                  items.map((it, i) => {
                    const up = i ? (cum.get(items[i - 1]!.id) ?? zero) : zero;
                    const dn = cum.get(it.id) ?? zero;
                    return <path key={it.id} d={`${edge(up, false)}${edge(dn, true)}Z`} fill={`url(#${uid}g${it.id})`} stroke={CH.surface} strokeWidth={1.75} strokeLinejoin="round" />;
                  })}
                {n === 1 && items.map((it, i) => <rect key={it.id} x={m.l} width={iw} y={y(i ? rows[i - 1]!.v[0]! : 0)} height={Math.max(0, share(0, i) * ih - 2)} fill={it.color} fillOpacity={0.75} />)}
              </g>
              {[0.25, 0.5, 0.75].map((t) => (
                <line key={t} x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="#fff" strokeOpacity={t === 0.5 ? 0.3 : 0.13} strokeWidth={1} strokeDasharray={t === 0.5 ? undefined : '2 5'} pointerEvents="none" />
              ))}
              {highlightX !== undefined && highlightX !== null && <rect x={x(Math.max(0, highlightX - 0.5))} width={Math.max(2, x(1) - x(0))} y={m.t} height={ih} fill="#fff" opacity={0.14} pointerEvents="none" />}
            </g>
            {[0, 0.5, 1].map((t) => (
              <text key={t} x={m.l - 8} y={y(1 - t) + (t === 1 ? 9 : t === 0 ? 0 : 4)} textAnchor="end" fontSize={11} fill={CH.dim}>
                {t * 100} %
              </text>
            ))}
            {Array.from({ length: n }, (_, i) => i)
              .filter((i) => i % xStep === 0 || i === n - 1)
              .filter((i, j, arr) => i !== n - 1 || j === 0 || i - arr[j - 1]! >= xStep * 0.6)
              .map((i) => (
                <text key={i} x={x(i)} y={height - 6} textAnchor={i === n - 1 && n > 1 ? 'end' : i === 0 ? 'start' : 'middle'} fontSize={11} fill={CH.dim}>
                  {xLabel(i)}
                </text>
              ))}
            {/* Kürzel und Stand am rechten Ende, wo das Band dick genug ist */}
            {items.map((it, i) => {
              const p = share(n - 1, i);
              if (p * ih < 17) return null;
              const mid = y((rows[i]!.v[n - 1]! + (i ? rows[i - 1]!.v[n - 1]! : 0)) / 2);
              return (
                <g key={it.id} pointerEvents="none" style={{ transform: `translate(${m.l + iw - 10}px, ${mid.toFixed(1)}px)`, transition: 'transform 700ms var(--ease-snap), opacity 400ms ease', opacity: entered ? 1 : 0 }}>
                  <text textAnchor="end" y={4} fontSize={11.5} fontWeight={800} fill="#fff" stroke="rgb(0 0 0 / 0.42)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">
                    {it.short ?? it.label.slice(0, 3)} {fmtProb(p)}
                  </text>
                </g>
              );
            })}
            {idx !== null && <line x1={0} x2={0} y1={m.t} y2={m.t + ih} stroke="#fff" strokeWidth={1.75} pointerEvents="none" style={{ transform: `translateX(${x(idx)}px)`, transition: 'transform 300ms var(--ease-snap)' }} />}
          </svg>
        )}
        {w > 0 && n > 1 && (
          <span className="pointer-events-none absolute overflow-hidden" style={{ left: m.l, top: m.t, width: iw, height: ih, borderRadius: 12 }} aria-hidden="true">
            <i className="river-flow" />
            <span ref={front} className="river-front" style={{ opacity: 0 }} />
          </span>
        )}
        <Tip show={idx !== null} x={idx !== null ? x(idx) : 0} y={m.t} width={w}>
          <div className="mb-1 font-bold text-ink">{idx !== null ? (tipTitle ? tipTitle(idx) : xLabel(idx)) : ''}</div>
          {tip.map(({ it, p }) => (
            <TipRow key={it.id} color={it.color} label={it.label} value={fmtProb(p)} />
          ))}
        </Tip>
      </div>
    </div>
  );
}

/** Verlauf der Siegchance je Spieler/Partei; Farbe = Spielerfarbe. */
export function WinProbHistory({ ariaLabel = 'Verlauf der Siegwahrscheinlichkeit', ...p }: Omit<React.ComponentProps<typeof River>, 'ariaLabel'> & { ariaLabel?: string }) {
  return <River {...p} ariaLabel={ariaLabel} />;
}

/* ============================================================ Sparkline */

export function Sparkline({ values, color = CH.wiz, width = 80, height = 24, baseline, className }: { values: number[]; color?: string; width?: number; height?: number; baseline?: number; className?: string }) {
  const uid = useId();
  if (values.length < 2) return <svg width={width} height={height} className={className} />;
  const lo = Math.min(...values, baseline ?? Infinity);
  const hi = Math.max(...values, baseline ?? -Infinity);
  const x = scale(0, values.length - 1, 3, width - 5);
  const y = scale(lo, hi, height - 4, 4);
  const p = values.map((v, i): Pt => [x(i), y(v)]);
  const d = curvePath(p);
  const base = baseline === undefined ? height : y(baseline);
  const end = p[p.length - 1]!;
  return (
    <svg width={width} height={height} aria-hidden="true" className={cx('shrink-0', className)} style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={color} stopOpacity={0.25} />
          <stop offset="0.6" stopColor={color} />
        </linearGradient>
      </defs>
      {baseline !== undefined && <line x1={2} x2={width - 2} y1={base} y2={base} stroke={CH.axis} strokeDasharray="1.5 4" strokeLinecap="round" />}
      <path d={`${d}V${base.toFixed(1)}H${p[0]![0].toFixed(1)}Z`} fill={color} opacity={0.14} />
      <path className="spark-line" pathLength={1} d={d} fill="none" stroke={`url(#${uid})`} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <g className="spark-end" style={{ transformOrigin: `${end[0].toFixed(1)}px ${end[1].toFixed(1)}px` }}>
        <circle cx={end[0]} cy={end[1]} r={5} fill={color} opacity={0.28} />
        <circle cx={end[0]} cy={end[1]} r={2.75} fill={color} />
      </g>
    </svg>
  );
}
