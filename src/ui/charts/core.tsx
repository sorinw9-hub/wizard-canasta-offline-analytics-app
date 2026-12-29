import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { deFormat } from '../../analytics/format';
import { cx } from '../components/ui';

/** Chart-Farben. CSS-Variablen, damit jedes Tischdesign die Diagramme mitfärbt. */
export const CH = {
  grid: 'var(--chart-grid)',
  axis: 'var(--chart-axis)',
  ink: 'var(--color-ink)',
  ink2: 'var(--color-muted)',
  dim: 'var(--color-dim)',
  surface: 'var(--color-panel)',
  pos: 'var(--color-pos)',
  neg: 'var(--color-neg)',
  warn: 'var(--color-warn)',
  wiz: 'var(--color-wiz)',
  can: 'var(--color-can)',
  gold: 'var(--color-gold)',
  neutral: 'var(--chart-axis)',
};

export function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const cw = entries[0]?.contentRect.width ?? 0;
      setW((prev) => (Math.abs(prev - cw) > 0.5 ? cw : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** "Schöne" Achsen-Ticks */
export function niceTicks(lo: number, hi: number, count = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (lo === hi) {
    const pad = Math.max(1, Math.abs(lo) * 0.1);
    lo -= pad;
    hi += pad;
  }
  const span = hi - lo;
  const raw = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out.length >= 2 ? out : [lo, hi];
}

export const scale = (d0: number, d1: number, r0: number, r1: number) => (v: number) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));

/** Achsen-Label: volle Zahl bis 9.999 (Elo-Ticks im 20er-Raster bleiben unterscheidbar), darüber kompakt. */
export const fmtAxis = (v: number) => {
  if (Math.abs(v) >= 10000) return `${deFormat(1, 0).format(v / 1000)}k`;
  return deFormat(Number.isInteger(v) ? 0 : 2, 0).format(v);
};

/** Ungefähre Textbreite (halbfett) in px bei Schriftgröße `size` */
export const textPx = (t: string, size = 11): number =>
  ([...t].reduce((w, c) => w + (/[MWmw@%]/.test(c) ? 0.92 : /[ilIjtfr.,:;/|'’ ]/.test(c) ? 0.36 : /[A-ZÄÖÜ0-9±+−–]/.test(c) ? 0.66 : 0.57), 0)) * size;

/* ------------------------------------------------------------ Kurven */

export type Pt = readonly [number, number];
const n1 = (v: number) => v.toFixed(1);
const sgn = (x: number) => (x < 0 ? -1 : 1);

/** Steigungen einer monotonen kubischen Kurve: Sie schwingt nie über die Datenpunkte hinaus. */
function slopes(p: readonly Pt[]): number[] {
  const n = p.length;
  const s = Array.from({ length: n - 1 }, (_, i) => (p[i + 1]![1] - p[i]![1]) / Math.max(1e-6, p[i + 1]![0] - p[i]![0]));
  const t = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = p[i]![0] - p[i - 1]![0];
    const h1 = p[i + 1]![0] - p[i]![0];
    const a = s[i - 1]!;
    const b = s[i]!;
    const q = (a * h1 + b * h0) / Math.max(1e-6, h0 + h1);
    t[i] = (sgn(a) + sgn(b)) * Math.min(Math.abs(a), Math.abs(b), 0.5 * Math.abs(q)) || 0;
  }
  t[0] = n > 2 ? (3 * s[0]! - t[1]!) / 2 : s[0]!;
  t[n - 1] = n > 2 ? (3 * s[n - 2]! - t[n - 2]!) / 2 : s[n - 2]!;
  return t;
}

/** Weiche Linie durch alle Punkte (monoton-kubisch). `start` = Zeichenbefehl zum ersten Punkt. */
export function curvePath(p: readonly Pt[], start: 'M' | 'L' = 'M'): string {
  if (!p.length) return '';
  let d = `${start}${n1(p[0]![0])},${n1(p[0]![1])}`;
  if (p.length === 1) return d;
  // Rückwärts laufende Kanten (Unterseite einer Fläche) gespiegelt rechnen
  const flip = p[p.length - 1]![0] < p[0]![0];
  const q = flip ? p.map(([x, y]) => [-x, y] as const) : p;
  const t = slopes(q);
  for (let i = 1; i < q.length; i++) {
    const [x0, y0] = q[i - 1]!;
    const [x1, y1] = q[i]!;
    const h = (x1 - x0) / 3;
    const m = flip ? -1 : 1;
    d += `C${n1(m * (x0 + h))},${n1(y0 + h * t[i - 1]!)} ${n1(m * (x1 - h))},${n1(y1 - h * t[i]!)} ${n1(m * x1)},${n1(y1)}`;
  }
  return d;
}

/** Höhe der weichen Linie an der Stelle `x`; null außerhalb der Punkte */
export function curveAt(p: readonly Pt[], x: number): number | null {
  if (!p.length || x < p[0]![0] || x > p[p.length - 1]![0]) return null;
  let i = 1;
  while (i < p.length - 1 && x > p[i]![0]) i++;
  if (p.length === 1) return p[0]![1];
  const [x0, y0] = p[i - 1]!;
  const [x1, y1] = p[i]!;
  const h = Math.max(1e-6, x1 - x0);
  const m = slopes(p);
  const t = (x - x0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i - 1]! + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * m[i]!;
}

/** Zusammenhängende Stücke einer Reihe mit Lücken */
export function segments(v: readonly number[], x: (i: number) => number, y: (v: number) => number): { i: number; p: Pt }[][] {
  const out: { i: number; p: Pt }[][] = [];
  let cur: { i: number; p: Pt }[] = [];
  v.forEach((w, i) => {
    if (Number.isFinite(w)) cur.push({ i, p: [x(i), y(w)] });
    else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
}

/* ----------------------------------------------------------- Tooltip */

/** Tooltip, an Container-Breite geklemmt; gleitet mit dem Zeiger mit */
export function Tip({ x, y, width, children, show }: { x: number; y: number; width: number; children: ReactNode; show: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tw, setTw] = useState(160);
  useEffect(() => {
    if (ref.current) setTw(ref.current.offsetWidth);
  });
  if (!show) return null;
  const left = Math.max(4, Math.min(width - tw - 4, x + 14 + tw > width ? x - tw - 14 : x + 14));
  return (
    <div
      ref={ref}
      className="pointer-events-none absolute top-0 left-0 z-10"
      style={{ transform: `translate(${left.toFixed(0)}px, ${Math.max(0, y - 10).toFixed(0)}px)`, transition: 'transform 340ms var(--ease-snap)' }}
    >
      <div className="tip-in min-w-32 rounded-2xl bg-[color-mix(in_oklab,var(--color-raised)_94%,transparent)] px-3.5 py-2.5 text-xs shadow-[inset_0_1px_0_0_oklch(1_0_0/0.16),inset_0_0_0_1px_oklch(1_0_0/0.05),0_18px_40px_-12px_oklch(0_0_0/0.85)]">{children}</div>
    </div>
  );
}

export function TipRow({ color, label, value, strong }: { color?: string; label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      {color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />}
      <span className="min-w-0 flex-1 truncate text-muted">{label}</span>
      <span className={cx('tnum', strong ? 'font-bold text-ink' : 'font-semibold text-ink')}>{value}</span>
    </div>
  );
}

export function Legend({ items, onToggle, hidden, onFocus }: { items: { id: string; label: string; color: string; dashed?: boolean }[]; onToggle?: (id: string) => void; hidden?: Set<string>; /** Maus über einem Eintrag: diese Reihe hervorheben */ onFocus?: (id: string | null) => void }) {
  if (items.length < 2) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-x-1 gap-y-1">
      {items.map((it) => {
        const off = hidden?.has(it.id);
        return (
          <button
            key={it.id}
            type="button"
            disabled={!onToggle}
            aria-pressed={onToggle ? !off : undefined}
            onClick={() => onToggle?.(it.id)}
            onPointerEnter={onFocus ? (e) => e.pointerType === 'mouse' && onFocus(it.id) : undefined}
            onPointerLeave={onFocus ? () => onFocus(null) : undefined}
            className={cx('press hit-y flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium', onToggle && 'hover:bg-raised', off ? 'text-dim line-through' : 'text-muted')}
          >
            <span className="h-2.5 w-2.5 rounded-full transition-transform duration-300" style={{ background: off ? CH.dim : it.color, opacity: it.dashed ? 0.6 : 1, transform: off ? 'scale(0.6)' : undefined }} />
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** Vertikale Entzerrung direkter Labels (min. Abstand in px). */
export function declutter(ys: { id: string; y: number }[], minGap: number, lo: number, hi: number): Map<string, number> {
  const s = [...ys].sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i]!.y - s[i - 1]!.y < minGap) s[i]!.y = s[i - 1]!.y + minGap;
  const overflow = (s[s.length - 1]?.y ?? 0) - hi;
  if (overflow > 0) for (const p of s) p.y -= overflow;
  for (let i = 0; i < s.length; i++) if (s[i]!.y < lo) s[i]!.y = lo + i * minGap;
  return new Map(s.map((p) => [p.id, p.y]));
}

/** Pointer-Handling: Maus-Hover, Touch-Tap und Wischen (Touch bleibt bis zum nächsten Tap stehen). */
export function usePointerIndex(count: number, x0: number, x1: number) {
  const [idx, setIdx] = useState<number | null>(null);
  const handlers = {
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === 'touch' && e.buttons === 0) return;
      setIdx(indexFromEvent(e));
    },
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => setIdx(indexFromEvent(e)),
    onPointerLeave: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === 'mouse') setIdx(null);
    },
  };
  function indexFromEvent(e: React.PointerEvent<SVGSVGElement>): number | null {
    if (count <= 0) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    if (count === 1) return 0;
    const t = (px - x0) / Math.max(1, x1 - x0);
    return Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
  }
  return { idx, setIdx, handlers };
}
