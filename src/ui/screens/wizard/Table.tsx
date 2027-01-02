/**
 * Kartentisch der Ansage-Runde: ein Filztisch mit Lederrand, alle sitzen im Kreis und halten ihre Karten in der Hand. In der Mitte
 * liegt die Trumpfkarte mit der Summe der Ansagen, die Ansagen selbst sind Jetons am Platz. Nach jeder Runde steigen die Punkte auf,
 * Krone und Geberknopf wandern weiter, dann wird neu ausgeteilt.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Player, Trump } from '../../../domain/types';
import { tableState } from '../../../engine/wizard';
import { pulse } from '../../ambient';
import { useSize } from '../../charts/core';
import { ColorSign, Crown, feltTile, Foil, printClass, Rosette, STAR } from '../../components/art';
import { Avatar, cx, fmtInt, fmtProb, fmtSigned, tint } from '../../components/ui';
import { arc, sparks } from '../../fly';
import { calm, Num } from '../../motion';

export const FELT: Record<Trump | 'open', string> = {
  red: '#c42a3d',
  yellow: '#b98309',
  green: '#12874b',
  blue: '#2563c9',
  none: '#4b566e',
  open: '#5a3bd0',
};

/** Jeton mit der Ansage: dicker Rand, Prägering und Glanzlicht */
export function BidChip({ value, color, size = 32, className, seat }: { value: number | null; color: string; size?: number; className?: string; /** Platz, zu dem der Jeton fliegt */ seat?: number }) {
  return (
    <span key={value} data-chip={seat} className={cx('relative inline-flex shrink-0 items-center justify-center', value !== null && 'pop-in', className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 40 43" width={size} height={size * 1.075} className="absolute top-0 left-0 overflow-visible drop-shadow-[0_4px_5px_rgb(0_0_0/0.55)]" aria-hidden="true">
        {value === null ? (
          <circle cx={20} cy={20} r={17.5} fill="rgb(0 0 0 / 0.32)" stroke="#fff" strokeOpacity={0.5} strokeWidth={1.8} strokeDasharray="4 4.45" />
        ) : (
          <>
            {/* Seitenwand */}
            <circle cx={20} cy={22.8} r={19} fill={`color-mix(in oklab, ${color} 46%, #000)`} />
            <circle cx={20} cy={22.8} r={17.6} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={2.8} strokeDasharray="6.92 11.5" />
            <circle cx={20} cy={20} r={19} fill={color} />
            <circle cx={20} cy={20} r={16.4} fill="none" stroke="#fff" strokeWidth={5.2} strokeDasharray="6.45 10.73" />
            <circle cx={20} cy={20} r={18.5} fill="none" stroke="#fff" strokeOpacity={0.4} strokeWidth={0.8} />
            <circle cx={20} cy={20} r={13.2} fill="#fff" />
            <circle cx={20} cy={20} r={13.2} fill={color} fillOpacity={0.15} />
            <circle cx={20} cy={20} r={12} fill="none" stroke={color} strokeOpacity={0.45} strokeWidth={0.9} strokeDasharray="1.6 1.6" />
            <path d="M5.500 13.500A16 16 0 0 1 24 4.500" fill="none" stroke="#fff" strokeOpacity={0.75} strokeWidth={1.7} strokeLinecap="round" />
          </>
        )}
      </svg>
      <span className={cx('num relative', value === null ? 'text-white/70' : 'text-[#14101f]')} style={{ fontSize: size * (value !== null && value > 9 ? 0.4 : 0.5) }}>
        {value ?? '?'}
      </span>
    </span>
  );
}

/** Was auf dem Tisch zuletzt zu sehen war (je Partie): davon hängen Austeilen, aufsteigende Punkte, Krone und Geberknopf ab. */
interface Seen {
  r: number;
  dealer: number;
  lead: readonly number[];
}
const seen = new Map<string, Seen>();

/* ---------------------------------------------------------- Teile des Tischs */

/** Tischplatte: Schatten, Kante, gepolsterter Lederrand mit Naht, Metallring und Filz */
function TableTop({ felt, style, w, h, rail, wave }: { felt: string; style: React.CSSProperties; w: number; h: number; rail: number; /** neue Runde: Lichtwelle über den Filz */ wave: boolean }) {
  const cloth = cx('tt-grain', printClass('felt', feltTile(), 'background'));
  return (
    <div className="tt" style={{ '--felt': felt, '--rail': `${rail}px`, ...style } as React.CSSProperties} aria-hidden="true">
      <i className="tt-shadow" />
      <i className="tt-side" />
      <i className="tt-rail">
        <i className={cloth} />
      </i>
      {w > 0 && (
        <svg className="absolute inset-0 overflow-visible" width={w} height={h}>
          <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - rail * 0.5} ry={h / 2 - rail * 0.5} fill="none" stroke="rgb(0 0 0 / 0.5)" strokeWidth={1.6} strokeDasharray="6 4" transform="translate(0 1)" />
          <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - rail * 0.5} ry={h / 2 - rail * 0.5} fill="none" stroke={`color-mix(in oklab, ${felt} 45%, #ffe9c9)`} strokeOpacity={0.8} strokeWidth={1.3} strokeDasharray="6 4" />
        </svg>
      )}
      <i className="tt-ring" />
      <i className="tt-felt">
        <i className={cloth} />
        <Rosette id="wizard" className="top-1/2 left-1/2 aspect-square w-[96%] -translate-x-1/2 -translate-y-1/2" style={{ opacity: 0.13 }} />
        <i className="tt-line" />
        <i className="tt-lamp" />
        {wave && <i className="tt-wave" />}
      </i>
    </div>
  );
}

/** Kartenrücken in der Hand: fächern sich nach dem Austeilen auf */
function Hand({ n, size, side, fresh, delay }: { n: number; size: number; side: 1 | -1; fresh: boolean; delay: number }) {
  const c = Math.min(n, 6);
  const step = Math.min(15, 52 / Math.max(1, c - 1));
  return (
    <span className="pointer-events-none absolute block" style={{ width: 0, height: 0, transform: `rotate(${side * 30}deg)` }} aria-hidden="true">
      {Array.from({ length: c }, (_, i) => (
        <i
          key={i}
          className={cx('hand-card', fresh && 'hand-in')}
          style={{ width: size * 0.36, height: size * 0.52, left: -size * 0.18, top: -size * 0.94, borderRadius: size * 0.055, transformOrigin: `50% ${size * 0.94}px`, transform: `rotate(${((i - (c - 1) / 2) * step).toFixed(1)}deg)`, animationDelay: `${delay + i * 34}ms` }}
        />
      ))}
    </span>
  );
}

/** Krone oder Geberknopf: liegt an einem Platz und fliegt vom alten zum neuen */
function Token({ x, y, from, delay = 0, className, children }: { x: number; y: number; from?: { x: number; y: number }; delay?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !from || calm() || Math.hypot(from.x - x, from.y - y) < 4) return;
    const a = el.animate(arc(from.x - x, from.y - y, { spin: -25, grow: 0.55 }), { duration: 950, delay, easing: 'cubic-bezier(0.45, 0.05, 0.2, 1)', fill: 'backwards' });
    return () => a.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- nur beim Erscheinen
  return (
    <span ref={ref} className={cx('pointer-events-none absolute z-[3]', className)} style={{ left: x, top: y }}>
      {children}
    </span>
  );
}

/** Zeigt einen Wert erst dann neu, wenn die Karte beim Umdrehen auf der Kante steht */
function useTurnOver<T>(value: T) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (Object.is(value, shown)) return;
    const el = ref.current;
    if (!el || calm()) {
      setShown(value);
      return;
    }
    const out = el.animate([{ transform: 'perspective(700px) rotateY(0deg)' }, { transform: 'perspective(700px) rotateY(90deg) scale(1.1)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
    out.onfinish = () => {
      setShown(value);
      out.cancel();
      el.animate([{ transform: 'perspective(700px) rotateY(-90deg) scale(1.1)' }, { transform: 'perspective(700px) rotateY(12deg) scale(1.03)', offset: 0.55 }, { transform: 'perspective(700px) rotateY(0deg)' }], { duration: 480, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
    };
    return () => out.cancel();
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return [ref, shown] as const;
}

/** Trumpfkarte in der Tischmitte, trägt die Summe der Ansagen */
function TrumpCard({ trump, height, sum, k, fresh, className, children }: { trump: Trump | null; height: number; sum: number; k: number; fresh: boolean; className?: string; children?: ReactNode }) {
  const [ref, shown] = useTurnOver(trump);
  const u = height / 100;
  const c = FELT[shown ?? 'open'];
  return (
    <div className={cx('relative', className)} style={{ width: 72 * u, height }}>
      <div className={cx('absolute inset-0', fresh && 'trump-in')}>
        <div ref={ref} className="trump relative h-full w-full text-white" style={{ borderRadius: 9 * u }}>
          {/* Spielkarte: heller Rand, darin das Bild in der Trumpffarbe */}
          <span className="absolute overflow-hidden" style={{ inset: 4.2 * u, borderRadius: 5.6 * u, isolation: 'isolate', background: `radial-gradient(120% 80% at 20% 0%, color-mix(in oklab, ${c} 62%, white), transparent 62%), linear-gradient(160deg, ${c}, color-mix(in oklab, ${c} 48%, #07060f) 92%)`, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.25)' }} aria-hidden="true">
            <Rosette id="trumpf" className="top-1/2 left-1/2 aspect-square w-[170%] -translate-x-1/2 -translate-y-1/2" style={{ opacity: 0.24 }} />
            {!shown && <Foil id="trumpf" live />}
            <span className="face-gloss" />
          </span>
          {[0, 1].map((i) => (
            <span key={i} className="absolute flex" style={{ [i ? 'right' : 'left']: 8.5 * u, [i ? 'bottom' : 'top']: 8.5 * u, opacity: 0.95, rotate: i ? '180deg' : undefined }} aria-hidden="true">
              {shown && shown !== 'none' ? (
                <ColorSign color={shown} h={17 * u} />
              ) : (
                <svg viewBox="0 0 24 24" width={11 * u} height={11 * u} fill="#fff">
                  <path d={shown === 'none' ? 'M5 10.500h14v3H5z' : STAR} />
                </svg>
              )}
            </span>
          ))}
          <span className="relative flex h-full flex-col items-center justify-center text-center" style={{ paddingTop: 5 * u }}>
            <span className="font-semibold whitespace-nowrap text-white/90" style={{ fontSize: Math.max(11, 9.6 * u) }}>
              Σ Ansagen
            </span>
            <span className="flex items-baseline justify-center" style={{ textShadow: '0 2px 6px rgb(0 0 0 / 0.5)' }}>
              <Num value={sum} className="num leading-none" style={{ fontSize: (sum > 9 ? 33 : 40) * u }} />
              <span className="num text-white/80" style={{ fontSize: 17 * u, marginLeft: 3 * u }}>
                / {k}
              </span>
            </span>
          </span>
        </div>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------- Tisch */

export function WizardTable({
  gameId,
  r,
  k,
  seats,
  players,
  bids,
  order,
  dealer,
  active,
  onSeat,
  totals,
  wp,
  wpBefore,
  lastPoints,
  trump,
  hold = false,
}: {
  gameId: string;
  /** Rundenindex (0-basiert) */
  r: number;
  k: number;
  seats: readonly string[];
  players: Map<string, Player>;
  bids: readonly (number | null)[];
  order: readonly number[];
  dealer: number;
  active: number | null;
  onSeat: (s: number) => void;
  totals: readonly number[];
  wp: readonly number[];
  /** Siegchance vor den Ansagen dieser Runde, für ▲▼ am Platz */
  wpBefore: readonly number[] | null;
  /** Punkte der eben beendeten Runde */
  lastPoints: readonly number[] | null;
  trump: Trump | null;
  /** nur Platz freihalten: Davor läuft noch der Einmarsch, danach wird der Tisch neu aufgebaut und ausgeteilt */
  hold?: boolean;
}) {
  const [box, w0] = useSize<HTMLDivElement>();
  const w = w0 || 360;
  const n = seats.length;
  const best = Math.max(...totals);
  const lead = r > 0 ? seats.flatMap((_, s) => (totals[s] === best ? [s] : [])) : [];
  const [show] = useState(() => {
    const prev = seen.get(gameId);
    return { deal: !hold && prev?.r !== r && !calm(), prev: prev?.r === r - 1 ? prev : undefined };
  });
  useEffect(() => {
    if (!hold) seen.set(gameId, { r, dealer, lead });
  }, [gameId, r, dealer, lead.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const float = show.prev !== undefined && lastPoints !== null;
  // Treffer sprühen Funken, ein Führungswechsel schickt eine goldene Welle durch den Hintergrund
  useEffect(() => {
    if (!float || !lastPoints) return;
    const t = setTimeout(() => {
      for (const [i, s] of order.entries()) {
        const el = box.current?.querySelector(`[data-seat="${s}"]`) ?? null;
        const c = players.get(seats[s]!)?.color ?? '#7c6cff';
        if (lastPoints[s]! > 0) sparks(el, [c, '#ffffff', '#ffd76a'], { delay: 120 + i * 90 });
        if (lead.includes(s) && !show.prev!.lead.includes(s)) setTimeout(() => pulse(el, '#ffc94d', 1), 900);
      }
    }, 40);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- nur beim Erscheinen

  const big = w >= 400;
  // Sehr groß nur, wenn darunter noch das Tastenfeld auf den Bildschirm passt
  const huge = w >= 640 && window.innerHeight >= 900;
  const A = huge ? 84 : big ? 64 : n > 5 ? 48 : 52;
  const blockH = A + (big ? 46 : 42);
  const blockW = huge ? 150 : big ? 116 : 92;
  const H = Math.round(Math.max(blockH * 2 + (huge ? 214 : big ? 160 : 146), Math.min(huge ? Math.min(640, Math.max(520, window.innerHeight - 560)) : big ? Math.min(480, Math.max(392, window.innerHeight - 392)) : 342, w * (n <= 4 ? 0.84 : 0.92))));
  const rx = w / 2 - blockW / 2;
  const ry = H / 2 - blockH / 2 - 4;
  // Sitz 0 unten, dann im Uhrzeigersinn
  const at = (s: number) => {
    const deg = 90 + (s * 360) / n;
    const a = (deg * Math.PI) / 180;
    return { deg, x: Math.cos(a) * rx, y: Math.sin(a) * ry };
  };
  // Mitte des Avatars auf dem Tisch
  const face = (s: number) => {
    const p = at(s);
    return { x: w / 2 + p.x, y: H / 2 + p.y - blockH / 2 + A / 2 };
  };
  const inner = (s: number): 1 | -1 => (at(s).x > 8 ? -1 : 1);
  const crownAt = (s: number) => ({ x: face(s).x - A * 0.24, y: face(s).y - A * 0.83 });
  const DEAL = big ? 24 : 21;
  const dealerAt = (s: number) => ({ x: face(s).x - inner(s) * A * 0.52 - DEAL / 2, y: face(s).y + A * 0.2 });
  const mid = H / 2 - (blockH - A) * 0.42;
  // Lichtkegel: immer auf dem kürzeren Weg weiterdrehen
  const beam = useRef<{ deg: number; len: number } | null>(null);
  if (active !== null) {
    const f = face(active);
    const to = (Math.atan2(f.y - mid, f.x - w / 2) * 180) / Math.PI;
    const old = beam.current?.deg;
    beam.current = { deg: old === undefined ? to : old + ((((to - old) % 360) + 540) % 360) - 180, len: Math.hypot(f.x - w / 2, f.y - mid) };
  }
  useEffect(() => {
    if (w0 > 0) box.current?.querySelector('[data-here]')?.scrollIntoView({ block: 'nearest' });
  }, [w0 > 0, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = bids.reduce<number>((a, b) => a + (b ?? 0), 0);
  const open = bids.filter((b) => b === null).length;
  const st = tableState(sum, k);
  const verdict = st.kind === 'over' ? `Overbid +${st.delta}` : st.kind === 'under' ? `Underbid −${-st.delta}` : 'Exakt 0';
  const ring = 2 * Math.PI * (A / 2 + 4);
  const top = { left: blockW * 0.26, top: A * 0.36, right: blockW * 0.26, bottom: blockH - A * 0.52 };
  const lit = active === null ? null : face(active);
  const litColor = active === null ? '#fff' : (players.get(seats[active]!)?.color ?? '#fff');

  return (
    <div ref={box} className="relative isolate select-none" style={{ height: H, visibility: hold ? 'hidden' : undefined }}>
      <TableTop felt={FELT[trump ?? 'open']} style={top} w={w0 ? w - top.left - top.right : 0} h={H - top.top - top.bottom} rail={huge ? 26 : big ? 20 : 16} wave={show.deal} />
      {/* Lichtkegel von der Trumpfkarte zum Platz, der dran ist, und Lichtfleck in dessen Farbe */}
      {beam.current !== null && (
        <span
          className="pointer-events-none absolute origin-[0_50%] transition-[transform,opacity] duration-700 ease-snap"
          style={{ left: w / 2, top: mid, width: beam.current.len, height: A * 1.7, marginTop: -A * 0.85, opacity: active === null ? 0 : 1, transform: `rotate(${beam.current.deg.toFixed(1)}deg)` }}
          aria-hidden="true"
        >
          <i className="seat-beam" />
        </span>
      )}
      {lit && <i className="seat-pool" style={{ '--c': litColor, width: A * 3, height: A * 2.3, left: -A * 1.5, top: -A * 1.15, transform: `translate(${lit.x.toFixed(1)}px, ${(lit.y + A * 0.3).toFixed(1)}px)` } as React.CSSProperties} aria-hidden="true" />}
      {/* Karten in der Hand */}
      {w0 > 0 &&
        order.map((s, i) => {
          const f = face(s);
          return (
            <span key={`h${seats[s]}`} className="pointer-events-none absolute z-[1]" style={{ left: f.x + inner(s) * A * 0.2, top: f.y + A * 0.24 }}>
              <Hand n={k} size={A} side={inner(s)} fresh={show.deal} delay={520 + i * 60} />
            </span>
          );
        })}
      {/* Mitte: Trumpfkarte mit dem Stand der Ansagen */}
      <div className="pointer-events-none absolute left-1/2 z-[1] -translate-x-1/2 -translate-y-1/2" style={{ top: mid }}>
        {show.deal && (
          <span className="round-in" aria-hidden="true">
            <small>Runde</small>
            <b className="display">{r + 1}</b>
          </span>
        )}
        <TrumpCard trump={trump} height={huge ? 168 : big ? 126 : 104} sum={sum} k={k} fresh={show.deal}>
          <span key={open ? 'open' : verdict} style={show.deal && open === n ? { animation: 'fade 400ms ease 1250ms backwards' } : undefined} className={cx('absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap shadow-[0_6px_14px_-4px_#000] tnum', open ? 'bg-[#15111f] text-white/90' : st.kind === 'exact' ? 'verdict-in bg-pos text-[#04160d]' : 'verdict-in bg-white text-[#14101f]')}>
            {open ? `${open} offen` : verdict}
          </span>
        </TrumpCard>
      </div>
      {show.deal && w0 > 0 && <Dealing key={r} n={n} k={k} at={face} from={dealer} order={order} />}
      {/* Plätze in der Reihenfolge der Ansage */}
      <ol className="contents" aria-label="Ansagen am Tisch">
        {order.map((s, i) => {
          const p = players.get(seats[s]!);
          const c = p?.color ?? '#64748B';
          const pos = at(s);
          const on = s === active;
          const pw = wp[s] ?? 0;
          const shift = wpBefore && r > 0 ? (pw - (wpBefore[s] ?? pw)) * 100 : 0;
          return (
            <li key={seats[s]} className="contents">
              <button
                type="button"
                aria-pressed={on}
                data-here={on ? '' : undefined}
                aria-label={`${p?.name ?? '?'}: ${bids[s] === null ? 'noch keine Ansage' : `Ansage ${bids[s]}`}, ${fmtInt(totals[s] ?? 0)} Punkte${s === dealer ? ', Geber' : i === 0 ? ', sagt zuerst an' : ''}`}
                onClick={() => onSeat(s)}
                className="press absolute z-[2] flex flex-col items-center"
                style={{ width: blockW, height: blockH, left: w / 2 + pos.x - blockW / 2, top: H / 2 + pos.y - blockH / 2 }}
              >
                <span data-seat={s} className={cx('relative block', float && lastPoints![s]! < 0 && 'miss')} style={{ width: A, height: A, animationDelay: `${150 + i * 90}ms` }}>
                  <span className={cx('absolute inset-0 transition-transform duration-500 ease-bounce', on && 'scale-[1.12]')}>
                    {on && <span className="turn absolute -inset-1.5 rounded-full" style={{ background: c }} aria-hidden="true" />}
                    <Avatar player={p} size={A} solid className="relative shadow-[inset_0_2px_3px_rgb(255_255_255/0.5),inset_0_-6px_10px_rgb(0_0_0/0.28),0_10px_18px_-6px_#000]" />
                    <svg className="absolute" style={{ inset: -7 }} width={A + 14} height={A + 14} viewBox={`${-A / 2 - 7} ${-A / 2 - 7} ${A + 14} ${A + 14}`} aria-hidden="true">
                      <circle r={A / 2 + 4} fill="none" stroke="#0b0912" strokeOpacity={0.75} strokeWidth={4.5} />
                      <circle r={A / 2 + 4} fill="none" stroke={on ? '#fff' : `color-mix(in oklab, ${c} 70%, white)`} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${Math.max(0.01, pw * ring).toFixed(1)} ${ring.toFixed(1)}`} transform="rotate(-90)" style={{ transition: 'stroke-dasharray 900ms var(--ease-soft)' }} />
                    </svg>
                  </span>
                  <span className="absolute" style={{ top: A * 0.46, [inner(s) < 0 ? 'right' : 'left']: A * 0.74 }}>
                    <BidChip value={bids[s] ?? null} color={c} size={huge ? 50 : big ? 40 : 33} seat={s} />
                  </span>
                </span>
                {/* Namensschild */}
                <span className="seat-plate" data-on={on || undefined} style={{ '--c': c } as React.CSSProperties}>
                  <span className={cx('block max-w-full truncate text-[13px] leading-[1.2]', on ? 'font-extrabold text-white' : 'font-semibold text-ink')}>{p?.name ?? '?'}</span>
                  <span className="block text-2xs leading-[1.25] whitespace-nowrap text-ink/80 tnum">
                    <b className="text-ink">{fmtInt(totals[s] ?? 0)}</b>
                    {r > 0 && ` · ${fmtProb(pw)}`}
                    {Math.abs(shift) >= 0.5 && <b className={shift > 0 ? 'text-pos' : 'text-neg'}>{` ${shift > 0 ? '▲' : '▼'}${Math.round(Math.abs(shift))}`}</b>}
                  </span>
                </span>
                {float && (
                  <span className={cx('float-up num pointer-events-none absolute top-0 left-1/2 z-10 rounded-full px-2.5 py-1 text-lg whitespace-nowrap', lastPoints![s]! >= 0 ? 'bg-pos text-[#04160d]' : 'bg-neg text-[#2a040b]')} style={{ animationDelay: `${i * 90}ms` }} aria-hidden="true">
                    {fmtSigned(lastPoints![s]!)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {w0 > 0 && (
        <span aria-hidden="true">
          {lead.map((s) => {
            const was = show.prev?.lead ?? [];
            const src = was.includes(s) ? undefined : (was.find((x) => !lead.includes(x)) ?? was[0]);
            return (
              <Token key={`c${s}`} {...crownAt(s)} from={src === undefined ? undefined : crownAt(src)} delay={760}>
                <span className={cx('block transition-transform duration-500 ease-bounce', s === active && '-translate-y-[3px] scale-110', show.prev && src === undefined && !was.includes(s) && 'crown-in')}>
                  <Crown size={A * 0.48} />
                </span>
              </Token>
            );
          })}
          <Token key={`d${dealer}`} {...dealerAt(dealer)} from={show.prev && show.prev.dealer !== dealer ? dealerAt(show.prev.dealer) : undefined} delay={260}>
            <span className="dealer" style={{ width: DEAL, height: DEAL }}>
              G
            </span>
          </Token>
        </span>
      )}
    </div>
  );
}

/** Der Geber teilt aus: Karten schlittern in flachem Bogen über den Filz an die Plätze */
function Dealing({ n, k, at, from, order }: { n: number; k: number; at: (s: number) => { x: number; y: number }; from: number; order: readonly number[] }) {
  const [on, setOn] = useState(true);
  const each = Math.min(n > 5 ? 2 : 3, k);
  useEffect(() => {
    const t = setTimeout(() => setOn(false), 780 + n * each * 52);
    return () => clearTimeout(t);
  }, [n, each]);
  if (!on) return null;
  const o = at(from);
  return (
    <span className="pointer-events-none absolute z-[3]" style={{ left: o.x, top: o.y }} aria-hidden="true">
      {Array.from({ length: each * n }, (_, i) => {
        const p = at(order[i % n]!);
        const own = order[i % n] === from;
        const [x, y] = [p.x - o.x, p.y - o.y];
        // Der Bogen liegt quer zur Flugrichtung
        const d = Math.hypot(x, y) || 1;
        const bend = own ? 0 : 0.13 * d * (i % 2 ? 1 : -1);
        return (
          <i
            key={i}
            className="deal-fly"
            style={{ '--tx': `${x.toFixed(0)}px`, '--ty': `${(y - (own ? 0 : 10)).toFixed(0)}px`, '--mx': `${(x * 0.55 - (y / d) * bend).toFixed(0)}px`, '--my': `${(y * 0.55 + (x / d) * bend - (own ? 34 : 14)).toFixed(0)}px`, '--tr': `${(i % 2 ? -1 : 1) * (own ? 180 : 420 + ((i * 47) % 90))}deg`, animationDelay: `${i * 52}ms` } as React.CSSProperties}
          >
            <svg viewBox="0 0 24 24" width={11} height={11} fill="#fff" fillOpacity={0.9}>
              <path d={STAR} />
            </svg>
          </i>
        );
      })}
    </span>
  );
}

/** Rundenband: ein Feld je Runde, gespielte leuchten in der Farbe ihrer Spielphase, die laufende pulsiert */
export function RoundRibbon({ played, total, colorOf, label }: { played: number; total: number; colorOf: (r: number) => string; label: string }) {
  return (
    <div className="flex h-2 w-full gap-[3px]" role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cx('min-w-0 flex-1 rounded-full transition-[background-color,flex-grow] duration-500', i === played && 'now')}
          style={{ background: i < played ? colorOf(i) : i === played ? '#fff' : tint('#fff', 13), flexGrow: i === played ? 1.9 : 1 }}
        />
      ))}
    </div>
  );
}
