import { useId, useMemo, useState, type ReactNode } from 'react';
import { HScroll } from '../components/HScroll';
import { cx, fmtNum, fmtProb } from '../components/ui';
import { Num, useEntered, useTweenRows, useWave } from '../motion';
import { CH, declutter, fmtAxis, Legend, niceTicks, scale, textPx, Tip, TipRow, useSize } from './core';

export { LineChart, Sparkline, WinProbHistory, type LineSeries } from './line';

/* ============================================================= ScatterChart */

export interface ScatterPoint {
  id: string;
  x: number;
  y: number;
  /** Radius in px (≥ 4) */
  r?: number;
  color: string;
  label: string;
  short?: string;
  tip?: ReactNode;
  group?: string;
}

export function ScatterChart({
  points,
  height = 260,
  xTitle,
  yTitle,
  xDomain,
  yDomain,
  diagonal,
  quadrants,
  connectGroups,
  ariaLabel,
  xFormat = fmtAxis,
  yFormat = fmtAxis,
  labels = true,
  wholeTicks,
}: {
  points: ScatterPoint[];
  height?: number;
  xTitle: string;
  yTitle: string;
  xDomain?: [number, number];
  yDomain?: [number, number];
  diagonal?: boolean;
  quadrants?: { x: number; y: number; labels: [string, string, string, string] };
  connectGroups?: boolean;
  ariaLabel: string;
  xFormat?: (v: number) => string;
  yFormat?: (v: number) => string;
  labels?: boolean;
  /** Achsen zählen ganze Dinge (z. B. Stiche): keine Zwischenstriche bei 0,5 */
  wholeTicks?: boolean;
}) {
  const [ref, w] = useSize<HTMLDivElement>();
  const entered = useEntered(ref);
  const [sel, setSel] = useState<string | null>(null);
  const m = { l: 44, r: 14, t: 12, b: 40 };
  const iw = Math.max(10, w - m.l - m.r);
  const ih = height - m.t - m.b;
  const ext = (vals: number[], d?: [number, number]) => {
    if (d) return d;
    if (!vals.length) return [0, 1] as [number, number];
    const t = niceTicks(Math.min(...vals), Math.max(...vals), 4);
    return [t[0]!, t[t.length - 1]!] as [number, number];
  };
  const [x0, x1] = ext([...points.map((p) => p.x), ...(quadrants ? [quadrants.x] : [])], xDomain);
  const [y0, y1] = ext([...points.map((p) => p.y), ...(quadrants ? [quadrants.y] : [])], yDomain);
  const x = scale(x0, x1, m.l, m.l + iw);
  const y = scale(y0, y1, m.t + ih, m.t);
  const inside = (lo: number, hi: number) => (t: number) => t >= lo - 1e-9 && t <= hi + 1e-9 && (!wholeTicks || Number.isInteger(t));
  const xt = niceTicks(x0, x1, Math.max(2, Math.floor(iw / 60))).filter(inside(x0, x1));
  const yt = niceTicks(y0, y1, 4).filter(inside(y0, y1));
  const selected = points.find((p) => p.id === sel);
  const groups = useMemo(() => {
    const g = new Map<string, ScatterPoint[]>();
    if (connectGroups) for (const p of points) if (p.group) g.set(p.group, [...(g.get(p.group) ?? []), p]);
    return g;
  }, [points, connectGroups]);
  const lbl = labels && points.length <= 10 ? declutter(points.map((p) => ({ id: p.id, y: y(p.y) })), 12, m.t, m.t + ih) : null;
  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }} onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={ariaLabel} style={{ overflow: 'visible' }}>
          <rect x={m.l} y={m.t} width={iw} height={ih} rx={12} fill="var(--color-surface)" opacity={0.7} />
          {quadrants && (
            <g>
              <line x1={x(quadrants.x)} x2={x(quadrants.x)} y1={m.t} y2={m.t + ih} stroke={CH.axis} strokeDasharray="2 5" strokeLinecap="round" />
              <line x1={m.l} x2={m.l + iw} y1={y(quadrants.y)} y2={y(quadrants.y)} stroke={CH.axis} strokeDasharray="2 5" strokeLinecap="round" />
              {[
                [m.l + 8, m.t + 16, 'start'],
                [m.l + iw - 8, m.t + 16, 'end'],
                [m.l + 8, m.t + ih - 8, 'start'],
                [m.l + iw - 8, m.t + ih - 8, 'end'],
              ].map(([tx, ty, anchor], i) => (
                <text key={i} x={tx as number} y={ty as number} textAnchor={anchor as 'start' | 'end'} fontSize={11} fill={CH.dim} fontWeight={650}>
                  {quadrants.labels[i]}
                </text>
              ))}
            </g>
          )}
          {yt.map((t) => (
            <g key={`y${t}`}>
              <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke={CH.grid} />
              <text x={m.l - 7} y={y(t) + 4} textAnchor="end" fontSize={11} fill={CH.dim}>
                {yFormat(t)}
              </text>
            </g>
          ))}
          {xt.map((t) => (
            <text key={`x${t}`} x={x(t)} y={m.t + ih + 17} textAnchor="middle" fontSize={11} fill={CH.dim}>
              {xFormat(t)}
            </text>
          ))}
          <text x={m.l + iw / 2} y={height - 4} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={CH.ink2}>
            {xTitle}
          </text>
          <text transform={`translate(11 ${m.t + ih / 2}) rotate(-90)`} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={CH.ink2}>
            {yTitle}
          </text>
          {diagonal && (
            <line x1={x(Math.max(x0, y0))} y1={y(Math.max(x0, y0))} x2={x(Math.min(x1, y1))} y2={y(Math.min(x1, y1))} stroke={CH.ink2} strokeDasharray="2 6" strokeLinecap="round" strokeWidth={1.5} />
          )}
          {[...groups.values()].map((g) => {
            const s = [...g].sort((a, b) => a.x - b.x);
            return <path key={s[0]!.group} d={s.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)},${y(p.y)}`).join('')} fill="none" stroke={s[0]!.color} strokeWidth={2} strokeLinecap="round" opacity={0.55} />;
          })}
          {selected && (
            <g key={selected.id} className="fade-in" pointerEvents="none" stroke={selected.color} strokeWidth={1.5} strokeDasharray="2 5" strokeLinecap="round">
              <line x1={x(selected.x)} x2={x(selected.x)} y1={y(selected.y)} y2={m.t + ih} />
              <line x1={x(selected.x)} x2={m.l} y1={y(selected.y)} y2={y(selected.y)} />
              <circle cx={x(selected.x)} cy={m.t + ih} r={3.5} fill={selected.color} stroke="none" />
              <circle cx={m.l} cy={y(selected.y)} r={3.5} fill={selected.color} stroke="none" />
            </g>
          )}
          {points.map((p, i) => {
            const r = Math.max(4.5, p.r ?? 5);
            return (
              <g
                key={p.id}
                onPointerDown={(e) => { e.stopPropagation(); if (e.pointerType !== 'mouse') setSel(p.id === sel ? null : p.id); }}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setSel(p.id)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setSel(null)}
                style={{ cursor: 'pointer', transform: `translate(${x(p.x).toFixed(1)}px, ${y(p.y).toFixed(1)}px) scale(${entered ? 1 : 0})`, transition: `transform 700ms var(--ease-snap) ${entered ? Math.min(i, 24) * 18 : 0}ms` }}
              >
                <circle r={Math.max(16, r + 6)} fill="transparent" />
                <circle r={r + 5} fill={p.color} opacity={p.id === sel ? 0.4 : 0.16} style={{ transform: `scale(${p.id === sel ? 1.35 : 1})`, transition: 'transform 420ms var(--ease-bounce), opacity 200ms ease' }} />
                <circle r={r} fill={p.color} stroke={p.id === sel ? '#fff' : CH.surface} strokeWidth={2} style={{ transform: `scale(${p.id === sel ? 1.2 : 1})`, transition: 'transform 420ms var(--ease-bounce)' }} />
              </g>
            );
          })}
          {lbl &&
            points.map((p) => {
              const right = x(p.x) < m.l + iw - 40;
              return (
                <text key={`l${p.id}`} x={x(p.x) + (right ? 1 : -1) * (Math.max(4.5, p.r ?? 5) + 6)} y={(lbl.get(p.id) ?? y(p.y)) + 4} textAnchor={right ? 'start' : 'end'} fontSize={11} fontWeight={700} fill={CH.ink} stroke="var(--color-surface)" strokeWidth={3} paintOrder="stroke" pointerEvents="none">
                  {p.short ?? p.label}
                </text>
              );
            })}
        </svg>
      )}
      <Tip show={!!selected} x={selected ? x(selected.x) : 0} y={selected ? y(selected.y) : 0} width={w}>
        {selected && (
          <>
            <div className="mb-1 flex items-center gap-2 font-bold text-ink">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: selected.color }} />
              {selected.label}
            </div>
            {selected.tip ?? (
              <>
                <TipRow label={xTitle} value={xFormat(selected.x)} />
                <TipRow label={yTitle} value={yFormat(selected.y)} />
              </>
            )}
          </>
        )}
      </Tip>
    </div>
  );
}

/* ========================================================== StackedHBar */

export interface StackSeg {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** Horizontale gestapelte Balken mit Null-Achse (negative Segmente links). */
export function StackedHBar({ rows, ariaLabel, format = (v: number) => fmtNum(v, 0), legend }: { rows: { id: string; label: ReactNode; segs: StackSeg[]; total?: number }[]; ariaLabel: string; format?: (v: number) => string; legend: { key: string; label: string; color: string }[] }) {
  const [ref, w] = useSize<HTMLDivElement>();
  const entered = useEntered(ref);
  const [tip, setTip] = useState<{ row: string; seg: string; x: number; y: number } | null>(null);
  const neg = Math.max(0, ...rows.map((r) => r.segs.filter((s) => s.value < 0).reduce((a, s) => a - s.value, 0)));
  const pos = Math.max(1, ...rows.map((r) => r.segs.filter((s) => s.value > 0).reduce((a, s) => a + s.value, 0)));
  const labelW = Math.min(120, Math.max(74, w * 0.23));
  const iw = Math.max(10, w - labelW - 8);
  const x = scale(-neg, pos, labelW, labelW + iw);
  const rowH = 36;
  const h = rows.length * rowH + 4;
  const tr = tip ? rows.find((r) => r.id === tip.row) : null;
  const ts = tr?.segs.find((s) => s.key === tip?.seg);
  return (
    <div>
      <Legend items={legend.map((l) => ({ id: l.key, label: l.label, color: l.color }))} />
      <div ref={ref} className="relative w-full" style={{ height: h }} role="img" aria-label={ariaLabel} onPointerLeave={() => setTip(null)}>
        {w > 0 && (
          <>
            <span className="absolute inset-y-0 w-px" style={{ left: x(0), background: CH.axis }} />
            {rows.map((r, ri) => {
              let accP = 0;
              let accN = 0;
              return (
                <div key={r.id} className="absolute inset-x-0" style={{ top: ri * rowH, height: rowH }}>
                  <div className="absolute inset-y-0 left-0 flex items-center truncate text-xs text-muted" style={{ width: labelW - 8 }}>
                    {r.label}
                  </div>
                  {r.segs.map((s, si) => {
                    if (s.value === 0) return null;
                    let a: number;
                    let b: number;
                    if (s.value > 0) {
                      a = x(accP);
                      accP += s.value;
                      b = x(accP);
                    } else {
                      b = x(-accN);
                      accN += -s.value;
                      a = x(-accN);
                    }
                    const at = { row: r.id, seg: s.key, x: (a + b) / 2, y: ri * rowH };
                    return (
                      <span
                        key={s.key}
                        className="absolute top-2 bottom-2 rounded-[5px]"
                        style={{
                          left: entered ? a + 1 : x(0),
                          width: entered ? Math.max(0, b - a - 2) : 0,
                          background: `linear-gradient(180deg, color-mix(in oklab, ${s.color} 88%, white), ${s.color})`,
                          opacity: tip && (tip.row !== r.id || tip.seg !== s.key) ? 0.42 : 1,
                          transition: `left 800ms var(--ease-soft) ${ri * 45 + si * 25}ms, width 800ms var(--ease-soft) ${ri * 45 + si * 25}ms, opacity 160ms ease`,
                        }}
                        onPointerDown={() => setTip(at)}
                        onPointerEnter={(e) => e.pointerType === 'mouse' && setTip(at)}
                      />
                    );
                  })}
                </div>
              );
            })}
          </>
        )}
        <Tip show={!!ts} x={tip?.x ?? 0} y={(tip?.y ?? 0) + 18} width={w}>
          {ts && tr && (
            <>
              <div className="mb-1 font-bold text-ink">{tr.label}</div>
              <TipRow color={ts.color} label={ts.label} value={format(ts.value)} strong />
              {(() => {
                const absTot = tr.segs.reduce((a, s) => a + Math.abs(s.value), 0);
                return <TipRow label="Anteil (absolut)" value={`${fmtNum(absTot ? (Math.abs(ts.value) / absTot) * 100 : 0, 1)} %`} />;
              })()}
              {tr.total !== undefined && <TipRow label="Summe" value={format(tr.total)} />}
            </>
          )}
        </Tip>
      </div>
    </div>
  );
}

/* ======================================================== DivergingBars */

export function DivergingBars({
  rows,
  format = (v: number) => fmtNum(v, 1),
  ariaLabel,
  domain,
  wideLabels = false,
}: {
  rows: {
    id: string;
    label: ReactNode;
    value: number;
    sub?: ReactNode;
    muted?: boolean;
    /** 95-%-Zufallsspanne (±): graue Zone um die Mitte; Farbe bekommt nur, was darüber hinausgeht */
    band?: number;
    /** Zeile unter dem Balken */
    detail?: ReactNode;
  }[];
  format?: (v: number) => string;
  ariaLabel: string;
  domain?: number;
  /** breitere Label-Spalte für längere Bezeichnungen */
  wideLabels?: boolean;
}) {
  const [ref] = useSize<HTMLDivElement>();
  const entered = useEntered(ref);
  const max = domain ?? Math.max(1, ...rows.map((r) => Math.max(Math.abs(r.value), r.band ?? 0)));
  return (
    <div ref={ref} role="img" aria-label={ariaLabel} className="flex flex-col gap-2">
      {rows.map((r, i) => {
        const pct = Math.min(50, (Math.abs(r.value) / max) * 50);
        const posv = r.value >= 0;
        const neutral = r.value === 0 || (r.band !== undefined && Math.abs(r.value) <= r.band);
        const zone = r.band === undefined ? 0 : Math.min(50, (r.band / max) * 50);
        const tone = neutral ? CH.dim : posv ? CH.pos : CH.neg;
        return (
          <div key={r.id} className={cx('grid items-center gap-2.5', wideLabels ? 'grid-cols-[minmax(112px,38%)_1fr_64px]' : 'grid-cols-[minmax(70px,28%)_1fr_64px]')}>
            <div className={cx('truncate text-xs font-medium', r.muted ? 'text-dim' : 'text-muted')}>{r.label}</div>
            <div className={cx('well relative h-6 overflow-hidden rounded-lg', r.muted && 'opacity-55')}>
              {zone > 0 && <div className="absolute inset-y-0 bg-line/80" style={{ left: `${50 - zone}%`, right: `${50 - zone}%` }} />}
              <div className="absolute inset-y-0 left-1/2 w-px bg-line2" />
              <div
                className="absolute inset-y-1 rounded-[5px]"
                style={{
                  [posv ? 'left' : 'right']: '50%',
                  width: `${entered ? pct : 0}%`,
                  background: `linear-gradient(${posv ? 90 : 270}deg, color-mix(in oklab, ${tone} 55%, transparent), ${tone})`,
                  transition: `width 850ms var(--ease-soft) ${Math.min(i, 12) * 45}ms`,
                }}
              />
            </div>
            <div className={cx('text-right text-[13px] font-bold tnum', r.muted ? 'text-dim' : neutral ? 'text-ink' : posv ? 'text-pos' : 'text-neg')}>
              {r.value > 0 ? '+' : r.value < 0 ? '−' : '±'}
              {format(Math.abs(r.value))}
              {r.sub && <div className="text-2xs font-normal text-dim">{r.sub}</div>}
            </div>
            {r.detail && <div className="col-span-2 col-start-2 -mt-1.5 text-2xs leading-tight text-dim tnum">{r.detail}</div>}
          </div>
        );
      })}
    </div>
  );
}

/* ================================================================ Radar */

/**
 * Netz mit Achsen von 0 (Mitte) bis 100 (Rand). Beim ersten Hinsehen dreht einmal ein Suchstrahl, die Form springt auf;
 * neue Werte morphen. Ist es eng, rücken die Beschriftungen über die Ecken, damit das Netz groß bleiben kann.
 */
export function Radar({
  axes,
  series,
  size = 300,
  ariaLabel,
  focusId,
}: {
  axes: { key: string; label: string }[];
  series: { id: string; label: string; color: string; values: (number | null)[] }[];
  size?: number;
  ariaLabel: string;
  /** Werte dieser Reihe stehen neben den Beschriftungen */
  focusId?: string;
}) {
  const uid = useId();
  const [ref, w] = useSize<HTMLDivElement>();
  const entered = useEntered(ref);
  const vals = useTweenRows(series.map((s) => ({ id: s.id, v: s.values.map((v) => v ?? 0) })));
  const focus = series.find((s) => s.id === focusId);
  const n = axes.length;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const W = w || size;
  const text = (i: number) => `${axes[i]!.label}${focus ? ` ${Math.round(focus.values[i] ?? 0)}` : ''}`;
  const labelW = Math.max(0, ...axes.map((_, i) => textPx(text(i), 12))) + 14;
  const full = size / 2 - 26;
  const beside = W / 2 - labelW - 4;
  const corner = beside < full - 6;
  const reach = Math.max(0.2, ...axes.map((_, i) => Math.abs(Math.cos(ang(i)))));
  const R = Math.max(48, corner ? Math.min(full, (W / 2 - 8) / reach) : full);
  const H = 2 * R + 60;
  const cxp = W / 2;
  const cyp = H / 2;
  const pt = (i: number, v: number) => [cxp + Math.cos(ang(i)) * R * (v / 100), cyp + Math.sin(ang(i)) * R * (v / 100)] as const;
  const ring = (v: number) => axes.map((_, i) => pt(i, v).map((q) => q.toFixed(1)).join(',')).join(' ');
  const main = focus ?? series[series.length - 1];
  return (
    <div>
      <Legend items={series.map((s) => ({ id: s.id, label: s.label, color: s.color }))} />
      <div ref={ref} className="relative flex w-full justify-center">
        {w > 0 && (
          <>
            <svg width={W} height={H} role="img" aria-label={ariaLabel}>
              <defs>
                <radialGradient id={`${uid}base`} gradientUnits="userSpaceOnUse" cx={cxp} cy={cyp} r={R}>
                  <stop offset="0" stopColor="var(--color-raised)" stopOpacity={0.95} />
                  <stop offset="1" stopColor="var(--color-surface)" stopOpacity={0.75} />
                </radialGradient>
                {series.map((s) => (
                  <radialGradient key={s.id} id={`${uid}${s.id}`} gradientUnits="userSpaceOnUse" cx={cxp} cy={cyp} r={R}>
                    <stop offset="0" stopColor={s.color} stopOpacity={0.08} />
                    <stop offset="1" stopColor={s.color} stopOpacity={0.62} />
                  </radialGradient>
                ))}
              </defs>
              <polygon points={ring(100)} fill={`url(#${uid}base)`} stroke={CH.axis} strokeLinejoin="round" />
              {[75, 50, 25].map((v) => (
                <polygon key={v} points={ring(v)} fill="none" stroke={v === 50 ? CH.axis : CH.grid} strokeDasharray={v === 50 ? '3 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {axes.map((a, i) => {
                const [ex, ey] = pt(i, 100);
                return <line key={a.key} x1={cxp} y1={cyp} x2={ex} y2={ey} stroke={CH.grid} />;
              })}
              {series.map((s, si) => {
                const v = vals.get(s.id) ?? [];
                const shape = v.map((q, i) => pt(i, q).map((z) => z.toFixed(1)).join(',')).join(' ');
                const lead = s === main;
                return (
                  <g key={s.id} style={{ transformOrigin: `${cxp}px ${cyp}px`, transform: `scale(${entered ? 1 : 0})`, opacity: entered ? 1 : 0, transition: `transform 1100ms var(--ease-bounce) ${120 + si * 160}ms, opacity 300ms ease ${120 + si * 160}ms` }}>
                    {lead && <polygon points={shape} fill="none" stroke={s.color} strokeWidth={11} strokeOpacity={0.16} strokeLinejoin="round" />}
                    <polygon points={shape} fill={`url(#${uid}${s.id})`} fillOpacity={lead ? 1 : 0.45} stroke={s.color} strokeWidth={lead ? 2.75 : 2} strokeLinejoin="round" />
                    {s.values.map((raw, i) => {
                      const [px, py] = pt(i, v[i] ?? 0);
                      return raw === null ? (
                        <circle key={i} cx={px} cy={py} r={4} fill="none" stroke={s.color} strokeDasharray="2 2" />
                      ) : (
                        <circle key={i} cx={px} cy={py} r={lead ? 5 : 3.5} fill={lead ? '#fff' : s.color} stroke={lead ? s.color : CH.surface} strokeWidth={lead ? 2.75 : 1.5}>
                          <title>{`${s.label} · ${axes[i]!.label}: ${Math.round(raw)}. Perzentil`}</title>
                        </circle>
                      );
                    })}
                  </g>
                );
              })}
              {axes.map((a, i) => {
                const c = Math.cos(ang(i));
                const s = Math.sin(ang(i));
                const mid = Math.abs(c) < 0.2;
                const [ex, ey] = pt(i, 100);
                const lx = mid ? cxp : corner ? (c > 0 ? W - 2 : 2) : ex + c * 12;
                const ly = mid ? ey + (s < 0 ? -11 : 21) : corner ? ey + (s < 0.1 ? -13 : 23) : ey + s * 12 + 4;
                return (
                  <text key={a.key} x={lx} y={ly} textAnchor={mid ? 'middle' : corner ? (c > 0 ? 'end' : 'start') : c > 0 ? 'start' : 'end'} fontSize={12} fontWeight={600} fill={CH.ink2} stroke={CH.surface} strokeWidth={3.5} strokeOpacity={0.8} paintOrder="stroke" strokeLinejoin="round">
                    {a.label}
                    {focus && (
                      <tspan dx={5} fontWeight={800} fill={CH.ink}>
                        {focus.values[i] === null || focus.values[i] === undefined ? '–' : Math.round(vals.get(focus.id)?.[i] ?? 0)}
                      </tspan>
                    )}
                  </text>
                );
              })}
            </svg>
            {entered && main && (
              <span className="radar-sweep" style={{ left: cxp - R, top: cyp - R, width: 2 * R, height: 2 * R, clipPath: `polygon(${axes.map((_, i) => `${(50 + Math.cos(ang(i)) * 50).toFixed(2)}% ${(50 + Math.sin(ang(i)) * 50).toFixed(2)}%`).join(',')})`, '--c': main.color } as React.CSSProperties} aria-hidden="true">
                <i />
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================== Heatmap */

export interface HeatCell {
  value: number | null;
  text: string;
  sub?: string;
}

/** Farbe eines Werts von −1 (rot) über 0 (neutral) bis +1 (grün) */
export function heatColor(v: number | null, dead = 0.03): string {
  if (v === null) return 'transparent';
  const t = Math.max(-1, Math.min(1, v));
  if (Math.abs(t) < dead) return 'color-mix(in oklab, var(--color-dim) 17%, transparent)';
  return `color-mix(in oklab, ${t > 0 ? 'var(--color-pos)' : 'var(--color-neg)'} ${(9 + Math.abs(t) * 53).toFixed(0)}%, transparent)`;
}

/** Divergierende Heatmap (−1 … +1) von Rot über neutrales Grau nach Grün. */
export function Heatmap({
  rows,
  cols,
  cell,
  onCell,
  ariaLabel,
}: {
  rows: { id: string; label: ReactNode }[];
  cols: { id: string; label: ReactNode }[];
  cell: (r: string, c: string) => HeatCell | null;
  onCell?: (r: string, c: string) => void;
  ariaLabel: string;
}) {
  const wave = useWave<HTMLDivElement>();
  return (
    <div ref={wave}>
    <HScroll>
      <table className="w-full border-separate border-spacing-[3px] text-xs" style={{ maxWidth: cols.length * 98 + 140 }} aria-label={ariaLabel}>
        <thead>
          <tr>
            <th className="w-px" />
            {cols.map((c) => (
              <th key={c.id} className="min-w-14 px-1 pb-1 text-center font-semibold text-muted">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={r.id}>
              <th className="sticky-col pr-2 text-right font-semibold whitespace-nowrap text-muted">{r.label}</th>
              {cols.map((c, ci) => {
                const v = r.id === c.id ? null : cell(r.id, c.id);
                return (
                  <td key={c.id} className="p-0">
                    {r.id === c.id ? (
                      <div className="h-12 min-w-14 rounded-[0.7rem] bg-surface/60 sm:h-14" />
                    ) : (
                      <button
                        type="button"
                        disabled={!v || !onCell}
                        onClick={() => onCell?.(r.id, c.id)}
                        data-wave={ri + ci}
                        className="press flex h-12 w-full min-w-14 flex-col items-center justify-center rounded-[0.7rem] text-ink shadow-[inset_0_1px_0_0_oklch(1_0_0/0.12)] enabled:hover:brightness-125 disabled:cursor-default sm:h-14"
                        style={{ background: heatColor(v?.value ?? null) }}
                      >
                        <span className="text-[13px] font-bold tnum sm:text-[15px]">{v?.text ?? '–'}</span>
                        {v?.sub && <span className="text-2xs text-ink/85 tnum">{v.sub}</span>}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </HScroll>
    </div>
  );
}

/* =========================================================== WinProbBar */

export interface WinProbItem {
  id: string;
  label: string;
  short: string;
  color: string;
  p: number;
}

/**
 * Siegchance als gestapelter Balken + Werte. `prev` (gleiche Reihenfolge) zeigt die Veränderung
 * in Prozentpunkten (▲/▼ mit Vorzeichen – nie nur Farbe).
 */
export function WinProbBar({ items, compact, prev }: { items: WinProbItem[]; compact?: boolean; prev?: readonly number[] }) {
  const tot = items.reduce((a, i) => a + i.p, 0) || 1;
  const sorted = [...items].sort((a, b) => b.p - a.p);
  return (
    <div>
      <div className={cx('flex w-full gap-[2px] overflow-hidden rounded-full bg-surface', compact ? 'h-2.5' : 'h-5')} role="img" aria-label={`Siegwahrscheinlichkeit: ${sorted.map((i) => `${i.label} ${fmtProb(i.p / tot)}`).join(', ')}`}>
        {items.map((i) => (
          <div
            key={i.id}
            className="h-full min-w-0 transition-[flex-grow] duration-900 ease-soft first:rounded-l-full last:rounded-r-full"
            style={{ flex: `${Math.max(0, i.p / tot < 0.002 ? 0 : i.p / tot).toFixed(4)} 1 0%`, background: `linear-gradient(180deg, color-mix(in oklab, ${i.color} 82%, white), ${i.color} 55%, color-mix(in oklab, ${i.color} 84%, black))` }}
          />
        ))}
      </div>
      {!compact && (
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
          {items.map((i, idx) => {
            const before = prev?.[idx];
            const dpp = before === undefined ? 0 : (i.p / tot - before) * 100;
            return (
              <span key={i.id} className="flex items-center gap-1.5 text-muted">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: i.color }} />
                <span className="max-w-44 truncate">{i.short}</span>
                <Num value={i.p / tot} format={fmtProb} className="text-[13px] font-bold text-ink" />
                {Math.abs(dpp) >= 0.5 && (
                  <span className={cx('font-semibold tnum', dpp > 0 ? 'text-pos' : 'text-neg')} title="Veränderung in Prozentpunkten">
                    {dpp > 0 ? '▲' : '▼'}
                    {fmtNum(Math.abs(dpp), 0)}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
