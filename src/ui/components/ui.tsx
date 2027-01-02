import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { deFormat } from '../../analytics/format';
import { FORMULAS, type FormulaDef, type FormulaKey } from '../../analytics/formulas';
import { safeMathML } from '../mathml';
import type { Player } from '../../domain/types';
import { calm, ease, Num, useReveal } from '../motion';
import { haptic } from '../platform';
import { IconCheck, IconInfo, IconMinus, IconPlus, IconX } from './icons';

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');

/* ------------------------------------------------------------- Format */

/** Echtes Minuszeichen (gleich breit wie das Plus) statt Bindestrich; „−0“ wird zu „0“ */
const minus = (s: string) => (/^-[0.,]*$/.test(s) ? s.slice(1) : s.replace('-', '−'));
export const fmtInt = (x: number) => (Number.isFinite(x) ? minus(deFormat(0).format(Math.round(x))) : '–');
/** Elo-Zahlen ohne Tausenderpunkt (1546 statt 1.546) */
export const fmtElo = (x: number) => (Number.isFinite(x) ? String(Math.round(x)) : '–');
export const fmtNum = (x: number, d = 1) =>
  Number.isFinite(x) ? minus(deFormat(d).format(x)) : '–';
export const fmtPct = (x: number, d = 0) => (Number.isFinite(x) ? `${fmtNum(x, d)} %` : '–');
/**
 * Wahrscheinlichkeit (0 … 1) für Anzeigen: „<1 %“ bzw. „>99 %“ statt irreführender 0 / 100 –
 * glatte 0 % / 100 % nur, wenn praktisch entschieden (< 0,05 % bzw. > 99,95 %).
 */
export const fmtProb = (p: number): string => {
  if (!Number.isFinite(p)) return '–';
  if (p >= 0.9995) return '100 %';
  if (p <= 0.0005) return '0 %';
  if (p < 0.01) return '<1 %';
  if (p > 0.99) return '>99 %';
  return `${Math.round(p * 100)} %`;
};
/** Vorzeichen der gerundeten Zahl: −0,3 ohne Nachkommastelle ist „±0“, nicht „−0“ */
export const fmtSigned = (x: number, d = 0) => {
  if (!Number.isFinite(x)) return '–';
  const abs = fmtNum(Math.abs(x), d);
  return `${/[1-9]/.test(abs) ? (x > 0 ? '+' : '−') : '±'}${abs}`;
};
export const fmtRank = (r: number) => (Number.isInteger(r) ? `${r}.` : `${fmtNum(r, 1)}`);
export const fmtDate = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
export const fmtDateTime = (t: number) =>
  new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Farbe mit Deckkraft (0–100), auch für CSS-Variablen */
export const tint = (color: string, pct: number): string => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
export const signTone = (x: number) => (x > 0 ? 'text-pos' : x < 0 ? 'text-neg' : 'text-muted');

/* ------------------------------------------------------------- Buttons */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'wizard' | 'canasta' | 'success';
const VARIANTS: Record<Variant, string> = {
  primary: 'btn-ink hover:brightness-105',
  secondary: 'btn bg-raised text-ink hover:bg-line2/70',
  ghost: 'bg-transparent text-muted hover:text-ink hover:bg-raised/70',
  danger: 'btn bg-neg/15 text-neg hover:bg-neg/25',
  wizard: 'btn-wiz hover:brightness-110',
  canasta: 'btn-can hover:brightness-105',
  success: 'btn-pos hover:brightness-105',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className,
  onClick,
  block,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode; block?: boolean }) {
  return (
    <button
      type="button"
      className={cx(
        'press inline-flex items-center justify-center gap-2 font-semibold disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' && 'hit min-h-10 rounded-xl px-3.5 text-sm',
        size === 'md' && 'min-h-12 rounded-[1.05rem] px-4.5 text-[15px]',
        size === 'lg' && 'min-h-14 rounded-2xl px-6 text-base',
        block && 'w-full',
        VARIANTS[variant],
        className,
      )}
      onClick={(e) => {
        haptic('tap');
        onClick?.(e);
      }}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ label, children, className, onClick, active, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'press inline-flex min-h-12 min-w-12 items-center justify-center rounded-[1.05rem] disabled:opacity-35 disabled:pointer-events-none',
        active ? 'btn bg-wiz/30 text-ink' : 'btn bg-raised/70 text-muted hover:text-ink',
        className,
      )}
      onClick={(e) => {
        haptic('tap');
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

/* --------------------------------------------------------------- Card */

export function Card({
  title,
  subtitle,
  info,
  n,
  actions,
  children,
  className,
  bodyClass,
  accent,
  jump,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Sprungmarke in der Leiste langer Seiten (JumpBar) */
  jump?: string;
  info?: FormulaKey;
  n?: number;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  accent?: 'wiz' | 'can' | null;
}) {
  const ref = useReveal<HTMLElement>();
  // Eigene Abstände aus bodyClass ersetzen die üblichen
  const own = (re: RegExp) => bodyClass !== undefined && re.test(bodyClass);
  const pad = cx(!own(/(^|\s)p[xlr]?-/) && 'px-4 sm:px-5', !own(/(^|\s)p[ytb]?-/) && (title || actions ? 'pt-3 pb-4' : 'py-4'));
  return (
    <section ref={ref} data-jump={jump} className={cx('card min-w-0', accent === 'wiz' && 'card-wiz', accent === 'can' && 'card-can', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center gap-x-2 gap-y-2 px-4 pt-3.5 pb-1 sm:px-5 sm:pt-4">
          <div className="min-w-[11rem] flex-1">
            <h3 className="flex items-center gap-1.5 text-[17px] leading-tight font-bold tracking-[-0.012em] text-ink">
              <span className="min-w-0 break-words">{title}</span>
              {info && <InfoTip k={info} n={n} />}
            </h3>
            {subtitle && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="ml-auto flex max-w-full shrink-0 items-center">{actions}</div>}
        </header>
      )}
      <div className={cx(pad, bodyClass)}>{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------- Segmented */

export function Segmented<T extends string | number | null>({
  options,
  value,
  onChange,
  size = 'md',
  className,
}: {
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pill = usePill(box, '[aria-checked="true"]', `${String(value)}|${options.length}`);
  return (
    <div ref={box} className={cx('well relative inline-flex max-w-full overflow-x-auto no-scrollbar p-1', className)} role="radiogroup">
      {pill && <span className="pill absolute top-0 left-0 rounded-[0.7rem]" style={pill} aria-hidden="true" />}
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          onClick={() => {
            haptic('tap');
            onChange(o.value);
          }}
          className={cx(
            'press hit-y z-[1] min-w-11 shrink-0 rounded-[0.7rem] px-3 font-semibold whitespace-nowrap disabled:opacity-30',
            size === 'md' ? 'min-h-10 text-sm' : 'min-h-9 text-xs',
            o.value === value ? 'text-ink' : 'text-muted hover:text-ink',
            !pill && o.value === value && 'bg-raised',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Lage der gleitenden Markierung unter dem aktiven Knopf. Beim Wechsel dehnt sie sich zum Ziel und zieht das Ende nach. */
export function usePill(box: React.RefObject<HTMLElement | null>, active: string, key: string): React.CSSProperties | null {
  const [pos, setPos] = useState<{ x: number; y: number; w: number; h: number; move: boolean } | null>(null);
  const seen = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = (move: boolean) => {
      const b = el.querySelector<HTMLElement>(active);
      if (!b) return setPos(null);
      const n = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
      // Lage auf dem Schirm festhalten, bevor React die Markierung versetzt (sie kann noch unterwegs sein)
      const pill = move ? el.querySelector<HTMLElement>(':scope > .pill') : null;
      const o = el.getBoundingClientRect();
      const r = pill?.getBoundingClientRect();
      seen.current = r ? { x: r.left - o.left - el.clientLeft + el.scrollLeft, y: r.top - o.top - el.clientTop + el.scrollTop, w: r.width, h: r.height } : null;
      setPos((p) => (p && p.x === n.x && p.y === n.y && p.w === n.w && p.h === n.h ? p : { ...n, move: move && !!p }));
    };
    read(true);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => read(false));
    ro.observe(el);
    const b = el.querySelector<HTMLElement>(active);
    if (b) ro.observe(b);
    return () => ro.disconnect();
  }, [box, active, key]);
  useLayoutEffect(() => {
    const a = seen.current;
    const el = box.current?.querySelector<HTMLElement>(':scope > .pill');
    if (!pos?.move || !a || !el || calm() || typeof el.animate !== 'function') return;
    seen.current = null;
    const x = Math.min(a.x, pos.x);
    const y = Math.min(a.y, pos.y);
    const w = Math.max(a.x + a.w, pos.x + pos.w) - x;
    const h = Math.max(a.y + a.h, pos.y + pos.h) - y;
    // Unterwegs so lang wie der Weg, dafür quer etwas schmaler
    const across = Math.abs(a.x - pos.x) >= Math.abs(a.y - pos.y);
    const thin = across ? h * 0.07 : w * 0.07;
    const at = (q: { x: number; y: number; w: number; h: number }) => ({ transform: `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`, width: `${q.w.toFixed(1)}px`, height: `${q.h.toFixed(1)}px` });
    el.animate(
      [
        { ...at(a), easing: 'cubic-bezier(0.45, 0, 0.6, 1)' },
        { ...at(across ? { x: x + w * 0.02, y: y + thin, w: w * 0.96, h: h - 2 * thin } : { x: x + thin, y: y + h * 0.02, w: w - 2 * thin, h: h * 0.96 }), offset: 0.32, easing: ease('bounce') },
        at(pos),
      ],
      { duration: 640 },
    );
  }, [pos, box]);
  return pos && { transform: `translate(${pos.x}px, ${pos.y}px)`, width: pos.w, height: pos.h };
}

/* ------------------------------------------------------------- Toggle */

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        haptic('tap');
        onChange(!checked);
      }}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 py-1 text-left disabled:opacity-40"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span className={cx('relative h-8 w-13 shrink-0 rounded-full shadow-[inset_0_1px_3px_oklch(0_0_0/0.45)] transition-colors duration-300', checked ? 'bg-pos' : 'bg-line2')}>
        <span className="knob" data-on={checked || undefined} />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------ Stepper */

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  label,
  tone,
  compact,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: ReactNode;
  tone?: string;
  compact?: boolean;
}) {
  const set = (v: number) => {
    const c = Math.max(min, Math.min(max, v));
    if (c !== value) {
      haptic('tap');
      onChange(c);
    }
  };
  return (
    <div className="flex items-center gap-2">
      {label && <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight text-muted">{label}</span>}
      <div className="well flex items-center">
        <button type="button" aria-label={typeof label === 'string' ? `${label}: weniger` : 'weniger'} className="press flex h-12 w-12 items-center justify-center text-muted disabled:opacity-25" disabled={value <= min} onClick={() => set(value - step)}>
          <IconMinus />
        </button>
        <span className={cx('num text-center text-lg', compact ? 'w-9' : 'w-12', tone)}>
          <Num value={value} format={String} ms={420} />
        </span>
        <button type="button" aria-label={typeof label === 'string' ? `${label}: mehr` : 'mehr'} className="press flex h-12 w-12 items-center justify-center text-muted disabled:opacity-25" disabled={value >= max} onClick={() => set(value + step)}>
          <IconPlus />
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------- NumberField */

export function NumberField({
  value,
  onChange,
  label,
  min,
  max,
  step = 5,
  suffix,
  allowNegative,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  label?: ReactNode;
  min?: number;
  max?: number;
  step?: number;
  suffix?: ReactNode;
  allowNegative?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(String(value));
  const id = useId();
  const name = typeof label === 'string' ? label : 'Wert';
  useEffect(() => setText(String(value)), [value]);
  const commit = (t: string) => {
    const v = parseInt(t.replace(/[^\d-]/g, ''), 10);
    if (!Number.isFinite(v)) {
      setText(String(value));
      return;
    }
    let c = v;
    if (!allowNegative) c = Math.abs(c);
    if (min !== undefined) c = Math.max(min, c);
    if (max !== undefined) c = Math.min(max, c);
    onChange(c);
    setText(String(c));
  };
  return (
    <div className={cx('flex min-w-0 flex-col gap-1', className)}>
      {label && (
        <label htmlFor={id} className="text-xs text-muted">
          {label}
        </label>
      )}
      <div className="well flex items-center focus-within:ring-2 focus-within:ring-wizink/60">
        <button type="button" aria-label={`${name}: −${step}`} className="press flex h-12 w-11 shrink-0 items-center justify-center text-muted" onClick={() => commit(String(value - step))}>
          <IconMinus size={18} />
        </button>
        <input
          id={id}
          inputMode={allowNegative ? 'text' : 'numeric'}
          pattern={allowNegative ? undefined : '[0-9]*'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          onFocus={(e) => e.target.select()}
          className="num h-12 w-full min-w-0 bg-transparent text-center text-lg text-ink outline-none"
        />
        {suffix && <span className="pr-1 text-xs text-dim">{suffix}</span>}
        <button type="button" aria-label={`${name}: +${step}`} className="press flex h-12 w-11 shrink-0 items-center justify-center text-muted" onClick={() => commit(String(value + step))}>
          <IconPlus size={18} />
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- TextField */

export function TextField({ label, value, onChange, placeholder, type = 'text', maxLength }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; maxLength?: number }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <input
        type={type}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="well h-12 px-3.5 text-ink outline-none placeholder:text-dim focus:ring-2 focus:ring-wizink/60"
      />
    </label>
  );
}

/* --------------------------------------------------------------- Badge */

export function Badge({ tone = 'muted', children, className }: { tone?: 'muted' | 'pos' | 'neg' | 'warn' | 'wiz' | 'can'; children: ReactNode; className?: string }) {
  const t = {
    muted: 'text-muted bg-raised',
    pos: 'text-pos tint-pos',
    neg: 'text-neg tint-neg',
    warn: 'text-warn tint-warn',
    wiz: 'text-wizink tint-wiz',
    can: 'text-can tint-can',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-1 text-2xs font-semibold leading-none tnum whitespace-nowrap', t, className)}>{children}</span>;
}

/** Konfidenz-Badge bei kleiner Stichprobe. */
export function ConfBadge({ n, min = 5 }: { n: number; min?: number }) {
  if (n >= min) return null;
  return (
    <Badge tone="warn" className="ml-1">
      n={n}
    </Badge>
  );
}

/* -------------------------------------------------------------- Avatar */

export function Avatar({ player, size = 32, className, solid }: { player?: Pick<Player, 'initials' | 'color' | 'name'> & { id?: string }; size?: number; className?: string; /** kräftige Fläche statt getönter */ solid?: boolean }) {
  const c = player?.color ?? '#64748B';
  const ini = player?.initials ?? '?';
  const long = ini.length > 2;
  return (
    <span
      data-avatar={player?.id}
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-black', className)}
      style={{
        width: size,
        height: size,
        background: solid ? `radial-gradient(120% 120% at 28% 16%, color-mix(in oklab, ${c} 80%, white), ${c} 27%, color-mix(in oklab, ${c} 84%, black) 56%, color-mix(in oklab, ${c} 68%, black))` : `radial-gradient(120% 120% at 28% 14%, ${tint(c, 52)}, ${tint(c, 20)} 70%)`,
        color: solid ? '#fff' : `color-mix(in oklab, ${c} 62%, white)`,
        boxShadow: solid ? `inset 0 1px 0 ${tint('#fff', 45)}` : `inset 0 0 0 ${size >= 44 ? 2 : 1.5}px ${tint(c, 72)}`,
        fontSize: long ? Math.max(8.5, size * 0.31) : Math.max(10, size * 0.39),
        fontStretch: long ? '88%' : '108%',
        letterSpacing: '-0.03em',
        textShadow: solid ? '0 1px 2px rgb(0 0 0 / 0.45)' : undefined,
      }}
      title={player?.name}
    >
      {ini}
    </span>
  );
}

/* ---------------------------------------------------------- Sheet/Modal */

/**
 * Fenster von unten (Handy) oder in der Mitte (breit). Lässt sich am Kopf nach unten wegziehen.
 * Beim Schließen gleitet eine Kopie hinaus, egal wodurch es geschlossen wurde.
 */
export function Sheet({ open, onClose, title, children, footer, wide, flush }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; /** Inhalt bis an den Rand */ flush?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null);
  const pulled = useRef(0);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!open || !el) return;
    pulled.current = 0;
    return () => sheetGhost(el, pulled.current);
  }, [open]);
  if (!open) return null;
  const move = (dy: number, spring: boolean) => {
    const el = panel.current;
    if (!el) return;
    el.style.animation = 'none';
    el.style.transition = spring ? `transform 480ms ${ease('snap')}` : 'none';
    el.style.transform = dy ? `translateY(${dy}px)` : '';
  };
  const node = (
    <div ref={root} className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <div data-dim className="absolute inset-0 animate-fade bg-black/65" onClick={onClose} />
      <div
        ref={panel}
        data-panel
        className={cx(
          'relative flex max-h-[92dvh] w-full flex-col rounded-t-[1.9rem] bg-panel shadow-[inset_0_1px_0_0_oklch(1_0_0/0.12),0_-20px_60px_-10px_oklch(0_0_0/0.7)] animate-sheet sm:rounded-[1.9rem] sm:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.12),inset_0_0_0_1px_oklch(1_0_0/0.05),0_40px_90px_-20px_oklch(0_0_0/0.85)] safe-bottom',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <header
          className="relative flex min-h-15 shrink-0 touch-none items-center gap-2 px-5 pt-2 select-none"
          onPointerDown={(e) => {
            if (e.target instanceof Element && e.target.closest('button')) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { y: e.clientY, t: performance.now(), dy: 0, v: 0 };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const now = performance.now();
            const dy = Math.max(-14, e.clientY - d.y);
            d.v = (dy - d.dy) / Math.max(1, now - d.t);
            d.dy = dy;
            d.t = now;
            move(dy, false);
          }}
          onPointerUp={() => {
            const d = drag.current;
            drag.current = null;
            if (!d) return;
            if (d.dy > 130 || (d.dy > 28 && d.v > 0.6)) {
              pulled.current = d.dy;
              onClose();
              // Bleibt das Fenster offen (z. B. Rückfrage), federt es zurück
              setTimeout(() => move(0, true), 60);
            } else move(0, true);
          }}
          onPointerCancel={() => {
            drag.current = null;
            move(0, true);
          }}
        >
          <span className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line2 sm:hidden" aria-hidden="true" />
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold tracking-[-0.012em]">{title}</h2>
          <IconButton label="Schließen" onClick={onClose} className="-mr-2 bg-transparent! shadow-none!">
            <IconX />
          </IconButton>
        </header>
        <div className={cx('scroll-y min-h-0 flex-1', flush ? 'pb-3' : 'px-5 pt-2 pb-5')}>{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-white/[0.06] p-3 px-4">{footer}</footer>}
      </div>
    </div>
  );
  // Portal: Sheets dürfen nie von animierten/transformierten Vorfahren (eigener Containing Block, overflow) beschnitten werden.
  return typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node;
}

/** Abschied eines Fensters: Eine leblose Kopie gleitet hinaus, das echte Fenster ist sofort weg. */
function sheetGhost(el: HTMLElement, from: number) {
  if (calm() || typeof el.animate !== 'function') return;
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const a of ['role', 'aria-modal']) ghost.removeAttribute(a);
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.style.pointerEvents = 'none';
  const scroll = el.querySelector('.scroll-y')?.scrollTop ?? 0;
  document.body.appendChild(ghost);
  const inner = ghost.querySelector<HTMLElement>('.scroll-y');
  if (inner) inner.scrollTop = scroll;
  const panel = ghost.querySelector<HTMLElement>('[data-panel]');
  const dim = ghost.querySelector<HTMLElement>('[data-dim]');
  const wide = window.innerWidth >= 640;
  for (const x of [panel, dim]) if (x) Object.assign(x.style, { animation: 'none', transition: 'none', transform: '' });
  dim?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' });
  const a = panel?.animate(
    wide && !from ? [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(14px) scale(0.97)' }] : [{ transform: `translateY(${from}px)` }, { transform: 'translateY(105%)' }],
    { duration: wide && !from ? 180 : 300, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)', fill: 'forwards' },
  );
  const end = () => ghost.remove();
  if (a) a.finished.then(end, end);
  else end();
}

/* ------------------------------------------------------- Formel-Lupe */

export function MathBlock({ tex, display = 'block', className }: { tex: string; display?: 'block' | 'inline'; className?: string }) {
  return <span className={cx(display === 'block' ? 'math-block block' : 'math-inline', className)} dangerouslySetInnerHTML={{ __html: safeMathML(tex, display) }} />;
}

const confLabel = (n: number) => (n < 5 ? { t: 'geringe Konfidenz', tone: 'warn' as const } : n < 20 ? { t: 'mittlere Konfidenz', tone: 'muted' as const } : { t: 'solide Stichprobe', tone: 'pos' as const });

function LupeHeading({ icon, children, tone }: { icon: ReactNode; children: ReactNode; tone: string }) {
  return (
    <h4 className={cx('mb-2 flex items-center gap-2 text-sm font-bold', tone)}>
      <span className="flex h-7 w-7 items-center justify-center rounded-[0.6rem] bg-current/12 text-[14px] leading-none">{icon}</span>
      {children}
    </h4>
  );
}

/** Inhalt der Formel-Lupe – auch eigenständig nutzbar (z. B. Glossar). */
export function FormulaExplainer({ k, n, extra }: { k: FormulaKey; n?: number; extra?: ReactNode }) {
  const f: FormulaDef = FORMULAS[k];
  const conf = n !== undefined ? confLabel(n) : null;
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Mathematisch">
        <LupeHeading icon="∑" tone="text-wizink">
          Mathematisch
        </LupeHeading>
        <div className="formula-card overflow-x-auto rounded-2xl px-4 py-2 no-scrollbar">
          {f.math.map((m, i) => (
            <MathBlock key={i} tex={m} />
          ))}
        </div>
        {f.where && f.where.length > 0 && (
          <dl className="mt-3 grid grid-cols-[minmax(2.5rem,auto)_1fr] items-baseline gap-x-3 gap-y-2 text-sm">
            {f.where.map(([sym, desc]) => (
              <div key={sym} className="contents">
                <dt className="text-right text-ink">
                  <MathBlock tex={sym} display="inline" />
                </dt>
                <dd className="text-muted">{desc}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section aria-label="In Worten">
        <LupeHeading icon="❝" tone="text-can">
          In Worten
        </LupeHeading>
        <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-ink/90">
          {f.words.split(/\n\s*\n/).map((para, i) => (
            <p key={i}>{keepPairs(para)}</p>
          ))}
        </div>
      </section>
      {(f.example || f.read) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {f.example && (
            <section className="rounded-2xl bg-pos/[0.08] p-3.5" aria-label="Beispiel">
              <LupeHeading icon="#" tone="text-pos">
                Beispiel
              </LupeHeading>
              <p className="text-sm leading-relaxed text-ink/90">{keepPairs(f.example)}</p>
            </section>
          )}
          {f.read && (
            <section className={cx('rounded-2xl bg-warn/[0.08] p-3.5', !f.example && 'sm:col-span-2')} aria-label="So liest du es">
              <LupeHeading icon="→" tone="text-warn">
                So liest du’s
              </LupeHeading>
              <p className="text-sm leading-relaxed text-ink/90">{keepPairs(f.read)}</p>
            </section>
          )}
        </div>
      )}
      {n !== undefined && conf && (
        <p className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3 text-sm text-muted">
          Stichprobe hier: <span className="font-semibold text-ink tnum">n = {fmtInt(n)}</span>
          <Badge tone={conf.tone}>{conf.t}</Badge>
        </p>
      )}
      {extra}
    </div>
  );
}

export function InfoTip({ k, n, extra }: { k: FormulaKey; n?: number; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const f = FORMULAS[k];
  return (
    <>
      <button
        type="button"
        aria-label={`Erklärung: ${f.title}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="press hit -m-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-2 text-dim hover:text-ink"
      >
        <IconInfo size={16} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={f.title} wide>
        <FormulaExplainer k={k} n={n} extra={extra} />
      </Sheet>
    </>
  );
}

/* --------------------------------------------------------------- Stat */

/** Records und Bereiche wie „4–2“ brechen nicht am Strich um */
export const keepPairs = (text: string): ReactNode =>
  text.split(/(\d+(?:–\d+)+)/).map((t, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {t}
      </span>
    ) : (
      t
    ),
  );

export function Stat({ label, value, sub, tone, info, n, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: string; info?: FormulaKey; n?: number; className?: string }) {
  return (
    <div className={cx('well flex min-w-0 flex-col px-3.5 py-3', className)}>
      <div className="label flex items-center gap-1">
        <span className="line-clamp-2 min-w-0 break-words">{label}</span>
        {info && <InfoTip k={info} n={n} />}
      </div>
      <div className={cx('num truncate pt-1 text-[22px] leading-tight', tone ?? 'text-ink')}>{value}</div>
      {sub && <div className="mt-0.5 line-clamp-2 text-xs text-muted tnum">{typeof sub === 'string' ? keepPairs(sub) : sub}</div>}
    </div>
  );
}

export function Empty({ title, hint, action, icon }: { title: string; hint?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="well rise-in flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-10 text-center">
      {icon && <div className="flex h-16 w-16 items-center justify-center rounded-full bg-raised text-muted">{icon}</div>}
      <p className="text-lg font-bold tracking-[-0.012em]">{title}</p>
      {hint && <p className="max-w-md text-sm text-muted">{hint}</p>}
      {action}
    </div>
  );
}

/* --------------------------------------------------------------- Toast */

type ToastItem = { id: number; /** gleiche Kapsel, neuer Text */ key: number; msg: string; tone: 'pos' | 'neg' | 'muted'; out?: boolean };
let toasts: ToastItem[] = [];
const toastListeners = new Set<() => void>();
let toastId = 0;
const setToasts = (next: ToastItem[]) => {
  toasts = next;
  toastListeners.forEach((l) => l());
};
export function toast(msg: string, tone: ToastItem['tone'] = 'muted', ms = 2600) {
  const id = ++toastId;
  // Die neue Meldung ersetzt die vorige in derselben Kapsel, nur Fehler bleiben daneben stehen
  const prev = tone === 'neg' ? undefined : toasts.find((t) => t.tone !== 'neg' && !t.out);
  setToasts([...toasts.filter((t) => t.tone === 'neg'), { id, key: prev?.key ?? id, msg, tone }]);
  setTimeout(() => {
    if (!toasts.some((t) => t.id === id)) return;
    setToasts(toasts.map((t) => (t.id === id ? { ...t, out: true } : t)));
    setTimeout(() => setToasts(toasts.filter((t) => t.id !== id)), calm() ? 0 : 360);
  }, ms);
}
export function Toasts() {
  const list = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts,
  );
  return (
    // Am Handy in der Kopfzeile links, damit „Rückgängig“ und die anderen Knöpfe rechts frei bleiben
    <div className="safe-top pointer-events-none fixed inset-x-0 top-0 z-[70]" role="status" aria-live="polite">
      <div className="mt-2.5 mr-[7.5rem] ml-3 sm:mx-3 sm:mt-4">
        <div className="toasts flex flex-col items-start gap-2 sm:items-center">
          {list.slice(-2).map((t) => (
            <div key={t.key} data-out={t.out || undefined} className={cx('toast glass text-sm font-semibold text-ink', t.tone === 'neg' && 'bg-[color-mix(in_oklab,var(--color-neg)_22%,var(--color-panel))]!')}>
              <span className={cx('toast-ico', t.tone === 'pos' ? 'bg-pos text-bg' : t.tone === 'neg' ? 'bg-neg text-bg' : 'bg-line2 text-ink')}>{t.tone === 'pos' ? <IconCheck size={16} strokeWidth={3} /> : t.tone === 'neg' ? <IconX size={15} strokeWidth={3} /> : <IconInfo size={16} />}</span>
              <span className="toast-text">
                <span key={t.id} className="fade-in min-w-0 overflow-hidden">
                  <span className="toast-msg">{t.msg}</span>
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mt-8 mb-3 flex items-center gap-2 px-1 first:mt-0">
      <h2 className="display flex-1 text-xl">{children}</h2>
      {/* Knopf darf höher sein als die Zeile, ohne sie zu dehnen: Überschriften nebeneinander bleiben auf einer Linie */}
      {right && <span className="-my-2.5">{right}</span>}
    </div>
  );
}

/** Dünner Balken (0–100) für Tabellenzellen. */
export function Meter({ value, tone = 'bg-wiz', ci }: { value: number; tone?: string; ci?: { lo: number; hi: number } }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-line">
      {ci && <div className="absolute inset-y-0 bg-white/12" style={{ left: `${ci.lo}%`, width: `${Math.max(0, ci.hi - ci.lo)}%` }} />}
      <div className={cx('bar-grow absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-soft', tone)} style={{ width: `${v}%` }} />
    </div>
  );
}
