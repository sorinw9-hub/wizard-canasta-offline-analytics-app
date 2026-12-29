/**
 * Rennbahn einer Canasta-Partie: Blick die Bahn hinunter bis zum Zieltor, eine Bahn je Partei, mit Schildern bei 1.500 und 3.000,
 * wo die Erstmeldung steigt. Während der Eingabe läuft ein Schatten zum neuen Stand voraus, nach dem Speichern zieht die
 * Figur nach. Boden und Bahnen liegen in einer gekippten Ebene (CSS), alles Aufrechte wird mit derselben Perspektive platziert.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Player } from '../../../domain/types';
import { meldThreshold } from '../../../engine/canasta';
import { pulse } from '../../ambient';
import { useSize } from '../../charts/core';
import { Crown, feltTile, printClass } from '../../components/art';
import { Avatar, cx, fmtInt, fmtProb, fmtSigned, signTone } from '../../components/ui';
import { sparks } from '../../fly';
import { calm, Num } from '../../motion';

/** Ende der Bahn: das Ziel, ohne Ziel mindestens 5.000 und immer etwas Luft vor der Führung */
export function trackEnd(target: number | null, totals: readonly number[]): number {
  if (target) return target;
  const need = Math.max(5000, ...totals.map((t) => t * 1.15));
  return Math.ceil(need / 1000) * 1000;
}

/** Ab hier steigt die Erstmeldung */
const HURDLES = [1500, 3000] as const;

/** Wie viele Hände beim letzten Besuch gespielt waren (je Partie): Nur eine frische Hand lässt Punkte aufsteigen. */
const seenHands = new Map<string, number>();

/** Neigung der Bahn und Lage des Ziels; Längen gelten für die Breite eines Handys und wachsen mit `u` */
const TILT = 60;
const EYE = 520;
const LANE = 472;
const COS = Math.cos((TILT * Math.PI) / 180);
const SIN = Math.sin((TILT * Math.PI) / 180);
/** Punkt der Bahn auf dem Schirm: `d` Weg ab Start, `x` seitlicher Abstand zur Mitte; `f` ist die Verkleinerung durch die Entfernung */
export function project(d: number, x: number, u = 1): { x: number; y: number; f: number } {
  const f = (EYE * u) / (EYE * u + d * SIN);
  return { x: x * f, y: -d * COS * f, f };
}

/** Zuschauer auf der Tribüne: Lichtpunkte, fest verteilt */
const CROWD = (() => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tone = ['#7fe3f0', '#ffd98a', '#ff9fb2', '#c8bcff', '#ffffff'];
  return Array.from({ length: 260 }, () => ({ x: rnd() * 100, y: 10 + rnd() * 84, r: 0.6 + rnd() * 0.9, c: tone[Math.floor(rnd() * tone.length)]!, o: 0.22 + rnd() * 0.6 }));
})();
const FLASH = [
  [12, 40, 0],
  [31, 22, 1.7],
  [44, 58, 3.1],
  [63, 30, 0.9],
  [78, 52, 2.4],
  [91, 26, 3.8],
] as const;

export function CanastaTrack({
  gameId,
  hands,
  sides,
  labels,
  colors,
  totals,
  target,
  preview,
  players,
  wp,
  lastScores,
  hold = false,
}: {
  gameId: string;
  /** gespielte Hände */
  hands: number;
  sides: readonly (readonly string[])[];
  labels: readonly string[];
  colors: readonly string[];
  totals: readonly number[];
  target: number | null;
  /** Punkte aus der laufenden Eingabe, null = nichts eingeben */
  preview: readonly number[] | null;
  players: Map<string, Player>;
  wp: readonly number[];
  lastScores: readonly number[] | null;
  /** Davor läuft noch der Einmarsch; die Startampel wartet, bis er vorbei ist */
  hold?: boolean;
}) {
  const [box, w0] = useSize<HTMLDivElement>();
  const tokens = useRef<(HTMLSpanElement | null)[]>([]);
  const w = w0 || 366;
  // Hand, deren Punkte gerade aufsteigen (0 = keine): nur, wenn sie eben erst dazugekommen ist
  const [fresh, setFresh] = useState(0);
  // Neue Partie: Die Figuren rollen an den Start, dann springt die Ampel um
  const [intro, setIntro] = useState(() => !hold && hands === 0 && !seenHands.has(gameId) && !calm());
  useEffect(() => {
    if (!intro) return;
    const go = setTimeout(() => {
      tokens.current.forEach((el, i) => {
        sparks(el, [colors[i] ?? '#fff', '#ffffff', '#5df2a4'], { n: 12 });
        pulse(el, colors[i] ?? '#2bd0e6', 0.5);
      });
    }, 1640);
    const end = setTimeout(() => setIntro(false), 2500);
    return () => {
      clearTimeout(go);
      clearTimeout(end);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- nur beim Erscheinen
  useEffect(() => {
    if (hold) return;
    const before = seenHands.get(gameId);
    seenHands.set(gameId, hands);
    if (before !== hands) setFresh(before === hands - 1 ? hands : 0);
  }, [gameId, hands]);
  const float = fresh === hands && hands > 0;
  const end = trackEnd(target, totals.map((t, i) => t + Math.max(0, preview?.[i] ?? 0)));
  const n = sides.length;
  const many = n > 3;
  const u = Math.min(1.36, Math.max(1, w / 390));
  const L = LANE * u;
  const goal = project(L, 0, u);
  // Unten läuft die Bahn aus dem Bild, oben bleibt Platz für Tribüne und Zieltor
  const base = 17 * u;
  const RUN = 64 * u;
  const H = Math.round(base - goal.y + 54 * u);
  const roadW = Math.min(w * 0.9, 150 * u * Math.max(2, n));
  const laneW = roadW / n;
  const laneX = (i: number) => -roadW / 2 + laneW * (i + 0.5);
  const progress = (v: number) => Math.max(0, Math.min(1.03, v / end));
  const spot = (v: number, i: number) => {
    const p = project(progress(v) * L, laneX(i), u);
    return { x: w / 2 + p.x, y: H - base + p.y, f: p.f };
  };
  const best = Math.max(...totals);
  const marks = HURDLES.filter((h) => h < end);
  const A = Math.min(46 * u, laneW * (many ? 0.68 : 0.5));
  const grain = useMemo(() => printClass('felt', feltTile(), 'background'), []);
  const plane = { transform: `perspective(${EYE * u}px) rotateX(${TILT}deg)`, transformOrigin: `50% calc(100% - ${RUN}px)`, bottom: base - RUN } as const;
  // Frische Hand: Wer ins Ziel läuft oder die meisten Punkte holt, sprüht Funken
  useEffect(() => {
    if (!float || !lastScores) return;
    const top = Math.max(...lastScores);
    const t = setTimeout(() => {
      totals.forEach((total, i) => {
        const el = tokens.current[i];
        if (!el || (lastScores[i] !== top && !(target && total >= target))) return;
        sparks(el, [colors[i] ?? '#fff', '#ffffff', '#7fe9f5'], { n: 16 });
        pulse(el, colors[i] ?? '#2bd0e6', 0.8);
      });
    }, 1250);
    return () => clearTimeout(t);
  }, [float]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="card card-can overflow-hidden" aria-label="Rennen bis zum Ziel">
      <div className="flex items-baseline justify-between gap-3 px-3.5 pt-3.5 pb-2.5">
        <h3 className="text-base font-bold">{target ? `Rennen bis ${fmtInt(target)}` : 'Rennen ohne Ziellinie'}</h3>
        <span className="text-xs text-muted tnum">{hands === 0 ? 'vor der ersten Hand' : hands === 1 ? 'nach Hand 1' : `nach ${hands} Händen`}</span>
      </div>
      <div ref={box} className="stadium" style={{ height: H }} aria-hidden="true">
        {/* Tribüne mit Flutlicht */}
        <div className="stadium-stand" style={{ height: H - base + goal.y + 2 }}>
          <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
            {CROWD.map((c, i) => (
              <ellipse key={i} cx={c.x} cy={c.y} rx={(c.r * 100) / Math.max(300, w)} ry={(c.r * 100) / 62} fill={c.c} opacity={c.o} />
            ))}
          </svg>
          {FLASH.map(([x, y, d], i) => (
            <i key={i} className="stadium-flash" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} />
          ))}
          <i className="stadium-rail" />
        </div>
        <i className="stadium-lamp" style={{ left: '7%' }} />
        <i className="stadium-lamp" style={{ left: '93%' }} />
        {/* Rasen und Bahnen in der gekippten Ebene */}
        <div className="stadium-ground" style={{ ...plane, height: L + 46 + RUN, width: w * 3, left: -w }} />
        <div className="road" style={{ ...plane, height: L + 46 + RUN, width: roadW, left: (w - roadW) / 2 }}>
          <span className={cx('absolute inset-0 bg-[length:120px] opacity-60 mix-blend-soft-light', grain)} />
          {sides.map((_, i) => {
            const c = colors[i] ?? '#94A3B8';
            const t = progress(totals[i] ?? 0);
            const add = preview?.[i] ?? 0;
            const g = progress((totals[i] ?? 0) + add);
            const pace = Math.max(0.55, Math.min(2.2, 1.7 - (lastScores?.[i] ?? 0) / 1600));
            return (
              <span key={i} className="road-lane" style={{ left: i * laneW, width: laneW, height: L, bottom: RUN, '--c': c } as React.CSSProperties}>
                <span className="absolute inset-0 transition-[transform,opacity] duration-500 ease-soft" style={{ opacity: add ? 0.55 : 0, transform: `translateY(${((1 - Math.max(t, g)) * 100).toFixed(2)}%)`, background: `repeating-linear-gradient(0deg, color-mix(in oklab, ${c} 80%, white) 0 9px, transparent 9px 18px)` }} />
                <span className="road-fill" style={{ transform: `translateY(${((1 - t) * 100).toFixed(2)}%)` }}>
                  <i style={{ animationDuration: `${pace.toFixed(2)}s` }} />
                </span>
              </span>
            );
          })}
          {/* Bahnlinien laufen bis zum Betrachter durch */}
          {sides.slice(1).map((_, i) => (
            <span key={i} className="road-line" style={{ left: (i + 1) * laneW - 1.5 }} />
          ))}
          {marks.map((h) => (
            <span key={h} className="road-mark" style={{ bottom: RUN + (h / end) * L }} />
          ))}
          <span className="road-start" style={{ bottom: RUN - 12 }} />
          {target !== null && <span className="road-goal" style={{ bottom: RUN + L - 14 }} />}
          <span className="road-light" />
        </div>
        {/* Schilder am Bahnrand: ab hier steigt die Erstmeldung */}
        {marks.map((h) => {
          const p = project((h / end) * L, roadW / 2 + 9, u);
          const passed = totals.some((t) => t >= h);
          return (
            <span key={h} className="track-sign" data-on={passed || undefined} style={{ left: w / 2 + p.x, top: H - base + p.y, height: 34 * p.f, zIndex: 10 + Math.round(H - base + p.y) }}>
              <b>{fmtInt(h)}</b>
            </span>
          );
        })}
        {/* Zieltor */}
        {target !== null && (
          <span className="goal" style={{ left: w / 2 - (roadW * goal.f) / 2 - 7, width: roadW * goal.f + 14, top: H - base + goal.y - 43 * u, height: 44 * u }}>
            <span className="goal-banner">
              <b>{fmtInt(target)}</b>
            </span>
          </span>
        )}
        {intro && (
          <span className="start-lights">
            {[0, 1, 2, 3, 4].map((i) => (
              <i key={i} style={{ '--i': i } as React.CSSProperties} />
            ))}
          </span>
        )}
        {/* Figuren */}
        {sides.map((ids, i) => {
          const total = totals[i] ?? 0;
          const c = colors[i] ?? '#94A3B8';
          const add = preview?.[i] ?? 0;
          const p = spot(total, i);
          const g = spot(total + add, i);
          const size = (f: number) => 0.3 + 0.7 * f;
          const lead = hands > 0 && total === best;
          const last = lastScores?.[i];
          const stack = A + (ids.length - 1) * A * 0.6;
          return (
            <span key={i}>
              {add !== 0 && (
                <span className="runner" style={{ transform: `translate(${g.x.toFixed(1)}px, ${g.y.toFixed(1)}px) scale(${size(g.f).toFixed(3)})`, zIndex: 9 + Math.round(g.y), transitionDuration: '500ms' }}>
                  <span className="absolute rounded-full" style={{ width: A, height: A, left: -A / 2, top: -A * 0.98, boxShadow: `inset 0 0 0 2.5px ${c}, 0 0 14px ${c}`, background: `color-mix(in oklab, ${c} 30%, transparent)` }} />
                </span>
              )}
              <span ref={(el) => void (tokens.current[i] = el)} className="runner" style={{ transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${size(p.f).toFixed(3)})`, zIndex: 11 + Math.round(p.y), width: 1, height: 1 }}>
                <i className="runner-shadow" style={{ width: stack * 1.25, left: -stack * 0.625, height: A * 0.34, top: -A * 0.17 }} />
                <span className={cx('absolute flex', hands > 0 ? 'runner-bob' : intro && 'runner-in')} style={{ left: -stack / 2, top: -A * 1.02, animationDelay: intro ? `${120 + i * 130}ms, 1620ms` : `${-i * 370}ms` }}>
                  {ids.map((id, j) => (
                    <span key={id} className="relative rounded-full" style={{ marginLeft: j ? -A * 0.4 : 0, zIndex: j, boxShadow: `0 0 0 2.5px #07161c, 0 0 0 4px color-mix(in oklab, ${c} 75%, white)` }}>
                      <Avatar player={players.get(id)} size={A} solid />
                    </span>
                  ))}
                  {lead && (
                    <span className="absolute left-1/2 z-10" style={{ top: -A * 0.44, marginLeft: -A * 0.28 }}>
                      <Crown size={A * 0.56} />
                    </span>
                  )}
                </span>
                {float && last !== undefined && (
                  <span key={hands} className={cx('float-up num pointer-events-none absolute z-20 rounded-full px-2.5 py-1 text-base whitespace-nowrap', last >= 0 ? 'bg-pos text-[#04160d]' : 'bg-neg text-[#2a040b]')} style={{ top: -A * 1.5, left: 0, animationDelay: `${900 + i * 140}ms` }}>
                    {fmtSigned(last)}
                  </span>
                )}
              </span>
            </span>
          );
        })}
      </div>
      {/* Tafel je Partei */}
      <ul className="relative flex flex-wrap gap-px shadow-[0_-1px_0_rgb(255_255_255/0.14)]">
        {sides.map((_, i) => {
          const total = totals[i] ?? 0;
          const c = colors[i] ?? '#94A3B8';
          const add = preview?.[i] ?? 0;
          const lead = hands > 0 && total === best;
          return (
            <li key={i} className={cx('min-w-0 grow pt-2 pb-2.5', n > 2 ? 'px-2.5' : 'px-3')} style={{ flexBasis: `calc(${100 / (n === 4 ? 2 : Math.min(3, n))}% - 1px)`, background: `linear-gradient(180deg, color-mix(in oklab, ${c} ${lead ? 46 : 30}%, #081218), #0a1319)` }} aria-label={`${labels[i]}: ${fmtInt(total)} Punkte, Erstmeldung ab ${meldThreshold(total)}`}>
              <span className={cx('block truncate text-[13px] leading-tight', lead ? 'font-bold text-white' : 'font-semibold text-ink/90')}>{labels[i]}</span>
              <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                <Num value={total} format={fmtInt} className={cx('num leading-none', many ? 'text-xl' : n === 3 ? 'text-2xl' : 'text-[30px]')} />
                {add !== 0 && <span className={cx('text-[13px] font-bold tnum', signTone(add))}>{fmtSigned(add)}</span>}
              </span>
              <span className="mt-1 block text-2xs leading-snug text-ink/75 tnum">
                Erstmeldung {n === 2 || n === 4 ? 'ab ' : ''}
                <b className="text-ink">{meldThreshold(total)}</b>
                {hands > 0 && (
                  <>
                    <br />
                    Siegchance <b className="text-ink">{fmtProb(wp[i] ?? 0)}</b>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
