/**
 * Abend-Rückblick als Bildfolge: Titel, Partien, Elo, Momente, Abend-Sieg.
 * Läuft von selbst weiter. Tippen blättert (links zurück, sonst weiter), Halten hält an.
 * Bei „Bewegung reduzieren“ blättert man selbst.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { count, namedByDate, sessionName } from '../../analytics/format';
import { buildRecap, type Recap, type RecapMoment } from '../../analytics/recap';
import type { Player } from '../../domain/types';
import { showRecap, useStore } from '../../store/store';
import { useCoverStage } from '../ambient';
import { curvePath, niceTicks, scale } from '../charts/core';
import { spread } from '../charts/race';
import { Crown, DayTile, GameTile, SUIT, Sunburst } from '../components/art';
import { IconChevronLeft, IconChevronRight, IconHistory, IconX } from '../components/icons';
import { Letters } from '../components/Letters';
import { PlayerCard } from '../components/PlayerCard';
import { Avatar, cx, fmtInt, fmtNum, fmtSigned, IconButton } from '../components/ui';
import { Confetti } from '../confetti';
import { Fireworks } from '../fireworks';
import { useCrossBundle, usePlayerMap } from '../hooks';
import { calm, ease, Num } from '../motion';
import { haptic } from '../platform';
import { skyGlow, useViewport } from './Ceremony';

export function NightRecapOverlay() {
  const key = useStore((s) => s.recap);
  return key ? <RecapFor key={key} id={key} /> : null;
}

function RecapFor({ id }: { id: string }) {
  const { prep, bundle } = useCrossBundle();
  const players = usePlayerMap();
  const recap = useMemo(() => {
    const night = bundle.extras.nights.find((n) => n.key === id);
    return night ? buildRecap(night, prep) : null;
  }, [bundle, prep, id]);
  useEffect(() => {
    if (!recap) showRecap(null);
  }, [recap]);
  return recap && createPortal(<Show r={recap} players={players} onDone={() => showRecap(null)} />, document.body);
}

const d = (ms: number, more?: CSSProperties) => ({ '--d': `${Math.round(ms)}ms`, ...more }) as CSSProperties;

interface SlideProps {
  r: Recap;
  players: Map<string, Player>;
  w: number;
  h: number;
  /** Handy im Querformat: wenig Höhe, Inhalte nebeneinander */
  flat: boolean;
}

/** Treibende Kartenfarben im Hintergrund */
const DRIFT = Array.from({ length: 12 }, (_, i) => ({ suit: (['heart', 'spade', 'diamond', 'club'] as const)[i % 4]!, x: (i * 37 + 7) % 97, s: 20 + ((i * 13) % 36), t: 17 + ((i * 7) % 12), at: -((i * 5) % 23), r: ((i * 47) % 70) - 35 }));

/**
 * Seiten wechseln wie die Flächen eines Würfels: Eine leblose Kopie der alten Seite dreht sich weg, die neue dreht sich herein.
 * `dir` 1 = weiter, −1 = zurück.
 */
function turnCube(old: HTMLElement | null, dir: 1 | -1): (next: HTMLElement | null) => void {
  if (!old || calm() || typeof old.animate !== 'function') return () => undefined;
  const ghost = old.cloneNode(true) as HTMLElement;
  ghost.classList.add('rc-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  old.parentElement!.appendChild(ghost);
  ghost.scrollTop = old.scrollTop;
  const opts = { duration: 720, easing: ease('soft'), fill: 'both' } as const;
  ghost.style.transformOrigin = dir > 0 ? '100% 50%' : '0% 50%';
  const go = ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${-100 * dir}%) rotateY(${-90 * dir}deg)`, opacity: 0.2 }], opts);
  const end = () => ghost.remove();
  go.finished.then(end, end);
  return (next) => {
    if (!next) return;
    next.style.transformOrigin = dir > 0 ? '0% 50%' : '100% 50%';
    next.animate([{ transform: `translateX(${100 * dir}%) rotateY(${90 * dir}deg)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { ...opts, fill: 'backwards' });
  };
}

function Show({ r, players, onDone }: { r: Recap; players: Map<string, Player>; onDone: () => void }) {
  useCoverStage();
  const { w, h } = useViewport();
  const [at, setAt] = useState(0);
  const [hold, setHold] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; t: number } | null>(null);
  const flash = useRef<HTMLDivElement>(null);
  const glow = useCallback((x: number, y: number, color: string) => skyGlow(flash.current, x, y, color), []);
  const colorOf = (id: string | undefined) => (id ? players.get(id)?.color : undefined) ?? '#7c4dff';
  const champs = r.night.champions;
  const slides = useMemo(
    () =>
      [
        { id: 'titel' as const, label: 'Spielabend', ms: 5000, color: '#7c4dff' },
        { id: 'partien' as const, label: 'Partien', ms: 2800 + r.games.length * 900, color: '#13b8c9' },
        { id: 'elo' as const, label: 'Combo-Elo', ms: 7200, color: colorOf(r.moves[0]?.playerId) },
        r.moments.length > 0 && { id: 'momente' as const, label: 'Momente', ms: 3400 + r.moments.length * 1600, color: '#c2410c' },
        { id: 'sieg' as const, label: 'Abend-Sieg', ms: 1, color: colorOf(champs[0]) },
      ].filter((x) => !!x),
    [r], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const last = slides.length - 1;
  const cur = slides[at]!;
  const Slide = SLIDES[cur.id];
  const page = useRef<HTMLDivElement>(null);
  const enter = useRef<((next: HTMLElement | null) => void) | null>(null);
  const show = (to: number) => {
    if (to === at) return;
    enter.current = turnCube(page.current, to > at ? 1 : -1);
    setAt(to);
  };
  useLayoutEffect(() => {
    enter.current?.(page.current);
    enter.current = null;
  }, [at]);
  const go = (step: number) => {
    const to = Math.max(0, Math.min(last, at + step));
    if (to !== at) haptic('tap');
    show(to);
  };
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onDone();
      } else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  });
  useEffect(() => {
    if (cur.id === 'sieg') haptic('success');
  }, [cur.id]);

  // Handy quer: alles etwas kleiner, gerechnet wird mit der entsprechend größeren Fläche
  const flat = w > h && h < 500;
  const zoom = flat ? Math.max(0.78, h / 500) : 1;
  const props: SlideProps = { r, players, w: w / zoom, h: h / zoom, flat };
  const quiet = calm();
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Abend-Rückblick"
      className={cx('cer fixed inset-0 z-[60] animate-fade touch-manipulation overflow-hidden text-white outline-none select-none', hold && 'rc-hold')}
      onPointerDown={(e) => {
        if ((e.target as Element).closest('button')) return;
        press.current = { x: e.clientX, y: e.clientY, t: performance.now() };
        setHold(true);
      }}
      onPointerUp={(e) => {
        setHold(false);
        const p = press.current;
        press.current = null;
        if (!p || performance.now() - p.t > 320 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 14) return;
        go(e.clientX < w * 0.3 ? -1 : 1);
      }}
      onPointerCancel={() => {
        press.current = null;
        setHold(false);
      }}
    >
      {slides.map((s, i) => (
        <div key={s.id} className="cer-bg" style={{ '--c': s.color, opacity: i === at ? 1 : 0 } as CSSProperties} aria-hidden="true" />
      ))}
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        {DRIFT.map((q, i) => (
          <svg key={i} viewBox="0 0 24 24" className="rc-drift" style={{ left: `${q.x}%`, width: q.s, height: q.s, '--t': `${q.t}s`, '--r': `${q.r}deg`, animationDelay: `${q.at}s` } as CSSProperties}>
            <path d={SUIT[q.suit]} fill="#fff" />
          </svg>
        ))}
      </div>

      {cur.id === 'sieg' && !quiet && (
        <>
          <div ref={flash} className="pointer-events-none absolute inset-0 opacity-0" aria-hidden="true" />
          <Fireworks colors={[...champs.map(colorOf), '#f7cf62', '#ffffff', '#7c4dff']} onBurst={glow} seconds={11} seed={23} />
        </>
      )}
      <div className="absolute inset-0 overflow-hidden [perspective:1500px]">
        <div key={cur.id} ref={page} className="no-scrollbar absolute inset-0 overflow-x-hidden overflow-y-auto">
          {/* Strahlen und Karten dürfen über den Rand laufen, ohne dass die Seite dadurch scrollt */}
          <div className="flex flex-col justify-center overflow-clip" style={{ minHeight: '100%', zoom }}>
            <div className="safe-x mx-auto w-full max-w-5xl px-4 pt-[calc(5.5rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
              <Slide {...props} />
            </div>
          </div>
        </div>
      </div>
      {cur.id === 'sieg' && <Confetti colors={[...champs.map(colorOf), '#f7cf62', '#ffffff', '#7c4dff']} z={61} />}

      <header className="safe-top pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-[#06060c]/70 to-transparent pb-4">
        <div className="safe-x mx-auto w-full max-w-5xl px-4 pt-3">
          <div className="flex gap-1.5" role="progressbar" aria-label="Seite im Rückblick" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={at + 1} aria-valuetext={`${cur.label}, ${at + 1} von ${slides.length}`}>
            {slides.map((s, i) => (
              <span key={s.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                {i < at && <span className="block h-full bg-white" />}
                {i === at && (
                  <span
                    className={cx('block h-full rounded-full bg-white', !quiet && 'rc-seg')}
                    style={{ '--t': `${s.ms}ms` } as CSSProperties}
                    onAnimationEnd={() => {
                      if (!quiet && i < last) show(i + 1);
                    }}
                  />
                )}
              </span>
            ))}
          </div>
          <div className="pointer-events-auto mt-1.5 flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="display block text-lg">Abend-Rückblick</span>
              <span className="block truncate text-xs text-white/75">{sessionName(r.night.label)}</span>
            </span>
            <IconButton label="Vorherige Seite" onClick={() => go(-1)} disabled={at === 0} className="sr-only focus:not-sr-only lg:not-sr-only">
              <IconChevronLeft size={20} />
            </IconButton>
            <IconButton label="Nächste Seite" onClick={() => go(1)} disabled={at === last} className="sr-only focus:not-sr-only lg:not-sr-only">
              <IconChevronRight size={20} />
            </IconButton>
            <IconButton label="Rückblick schließen" onClick={onDone} className="-mr-1.5 bg-transparent! text-white! shadow-none!">
              <IconX size={24} />
            </IconButton>
          </div>
        </div>
      </header>

      {at === last && (
        <footer className="safe-bottom pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#06060c] from-55% to-transparent pt-8">
          <div className="rise-in safe-x pointer-events-auto mx-auto flex w-full max-w-md gap-2 px-4 pb-3" style={{ animationDelay: '1500ms' }}>
            <button type="button" onClick={() => show(0)} className="btn press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white/14 px-5 text-base font-semibold">
              <IconHistory size={19} /> Noch einmal
            </button>
            <button type="button" onClick={onDone} className="btn-ink press flex min-h-14 flex-1 items-center justify-center rounded-2xl text-base font-bold">
              Fertig
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}

const Headline = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
  <div className="mb-5 sm:mb-7">
    <h2 className="rc-in display text-[clamp(27px,8.05vw,52px)] text-balance">{children}</h2>
    {sub && (
      <p className="rc-in mt-1.5 text-base text-white/85" style={d(120)}>
        {sub}
      </p>
    )}
  </div>
);

const names = (ids: readonly string[], players: Map<string, Player>) => ids.map((id) => players.get(id)?.name ?? '?').join(' & ');

/* ---------------------------------------------------------------- Titel */

function TitleSlide({ r, players, w, h, flat }: SlideProps) {
  const people = [...r.night.standings].sort((a, b) => names([a.playerId], players).localeCompare(names([b.playerId], players), 'de'));
  const n = people.length;
  const cw = Math.round(Math.min(150, h * (flat ? 0.34 : 0.19), (Math.min(flat ? w * 0.52 : w, 900) - 64) / (1 + (n - 1) * 0.76)));
  const own = r.night.sessionId && !namedByDate({ name: r.night.label, date: r.night.date });
  const day = new Date(`${r.night.date}T12:00:00`);
  return (
    <div className={cx('flex items-center text-center', flat ? 'justify-between gap-6' : 'flex-col')}>
      <div className="flex min-w-0 flex-col items-center">
      <span className="rc-leaf">
        <DayTile date={r.night.date} width={Math.round(Math.min(112, h * 0.13))} />
      </span>
      <h2 aria-label={own ? sessionName(r.night.label) : 'Spielabend'} className={cx('display max-w-full text-balance', flat ? 'mt-4 text-[46px]' : 'mt-6 text-[clamp(38px,11.5vw,68px)]')}>
        <Letters text={own ? sessionName(r.night.label) : 'Spielabend'} color="#8f7bff" delay={300} step={38} />
      </h2>
      {!Number.isNaN(day.getTime()) && (
        <p className="rc-in mt-1.5 text-lg text-white/85" style={d(380)}>
          {day.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
      )}
      <dl className={cx('rc-in flex justify-center gap-9', flat ? 'mt-3' : 'mt-6')} style={d(520)}>
        <Tally value={r.games.length} label={r.games.length === 1 ? 'Partie' : 'Partien'} />
        <Tally value={n} label="Personen" />
        {r.minutes !== null && <Tally value={r.minutes} label="Spielzeit" format={(v) => `${Math.floor(v / 60)}:${String(Math.round(v) % 60).padStart(2, '0')} h`} />}
      </dl>
      </div>
      <div className={cx('flex shrink-0 justify-center', !flat && 'mt-8')} style={{ height: cw * 1.4 + 26 }} role="list" aria-label="Mit am Tisch">
        {people.map((s, i) => {
          const m = i - (n - 1) / 2;
          return (
            <div key={s.playerId} role="listitem" className="deal-in" style={d(760 + i * 120, { '--dr': `${m * 16}deg`, marginLeft: i ? -cw * 0.24 : 0, zIndex: i } as CSSProperties)}>
              <div style={{ transform: `translateY(${m * m * cw * 0.03}px) rotate(${m * 6}deg)` }}>
                <PlayerCard player={players.get(s.playerId)} width={cw} foot={null} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const Tally = ({ value, label, format = fmtInt }: { value: number; label: string; format?: (v: number) => string }) => (
  <div className="flex flex-col-reverse">
    <dt className="text-sm text-white/80">{label}</dt>
    <dd>
      <Num value={value} format={format} intro ms={1100} className="num text-[34px] leading-tight sm:text-[42px]" />
    </dd>
  </div>
);

/* -------------------------------------------------------------- Partien */

function GamesSlide({ r, players, h, flat }: SlideProps) {
  const row = Math.round(Math.max(54, Math.min(88, (h - 270) / Math.ceil(r.games.length / (flat ? 2 : 1)))));
  const tile = Math.min(56, row - 10);
  const step = Math.min(520, 3600 / r.games.length);
  const wiz = r.games.filter((g) => g.type === 'wizard').length;
  const can = r.games.length - wiz;
  return (
    <div className={cx('mx-auto w-full', flat ? 'max-w-5xl' : 'max-w-xl')}>
      <Headline sub={[wiz ? `${wiz}× Wizard` : '', can ? `${can}× Canasta` : ''].filter(Boolean).join(' und ')}>So lief der Abend</Headline>
      <ol className={cx('relative', flat && 'grid grid-cols-2 gap-x-12')}>
        <span hidden={flat} className="rc-line absolute w-[3px] rounded-full bg-white/30" style={d(300, { left: tile / 2 - 1.5, top: row / 2, bottom: row / 2, '--t': `${step * r.games.length}ms` } as CSSProperties)} aria-hidden="true" />
        {r.games.map((g, i) => (
          <li key={g.gameId} className="rc-in relative flex items-center gap-3.5" style={d(320 + i * step, { height: row })}>
            <GameTile type={g.type} size={tile} className="rounded-[15px] shadow-[0_0_0_5px_rgb(10_10_20/0.55)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-white/75">
                {g.type === 'wizard' ? 'Wizard' : 'Canasta'} · {new Date(g.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr
              </span>
              <span className="mt-0.5 flex items-center gap-2">
                <span className="flex -space-x-1.5">
                  {g.winners.map((id) => (
                    <Avatar key={id} player={players.get(id)} size={24} solid />
                  ))}
                </span>
                <span className="truncate text-lg leading-tight font-bold">{names(g.winners, players)}</span>
              </span>
            </span>
            <Num value={g.score} format={fmtInt} intro className="num text-[26px]" />
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ Elo */

function EloSlide({ r, players, w, h }: SlideProps) {
  const top = r.moves[0]!;
  const low = r.moves[r.moves.length - 1]!;
  const n = r.games.length;
  const W = Math.min(w - 32, 860);
  const H = Math.round(Math.max(190, Math.min(380, h * 0.42)));
  const all = r.moves.flatMap((m) => m.path);
  const mid = (Math.min(...all) + Math.max(...all)) / 2;
  const half = Math.max(14, (Math.max(...all) - Math.min(...all)) / 2) * 1.12;
  const x = scale(0, n, 40, W - 104);
  const y = scale(mid - half, mid + half, H - 40, 12);
  const ticks = niceTicks(mid - half, mid + half, 4).filter((t) => t > mid - half && t < mid + half);
  const ends = spread(
    r.moves.map((m) => ({ id: m.playerId, y: y(m.path[n]!) })),
    34,
    16,
    H - 44,
  );
  const color = (id: string) => players.get(id)?.color ?? '#94a3b8';
  // Größter Gewinn liegt obenauf
  const lines = [...r.moves].reverse();
  return (
    <div className="mx-auto w-full max-w-[860px]">
      <Headline
        sub={
          low.delta < -0.5 && low !== top ? (
            <>
              {names([low.playerId], players)} gibt am meisten ab: <b className="tnum">{fmtSigned(low.delta, 0)}</b>
            </>
          ) : (
            'Combo-Elo über den Abend'
          )
        }
      >
        <Num value={Math.round(top.delta)} format={(v) => fmtSigned(v, 0)} intro ms={1500} /> Elo für {names([top.playerId], players)}
      </Headline>
      <div className="relative" style={{ width: W, height: H }}>
        <svg width={W} height={H} className="absolute inset-0 overflow-visible" role="img" aria-label={`Combo-Elo über den Abend: ${r.moves.map((m) => `${names([m.playerId], players)} ${fmtSigned(m.delta, 0)}`).join(', ')}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={40} x2={W - 104} y1={y(t)} y2={y(t)} stroke="#fff" strokeOpacity={0.12} />
              <text x={34} y={y(t) + 4} textAnchor="end" fontSize={12} fill="#fff" fillOpacity={0.7}>
                {Math.round(t)}
              </text>
            </g>
          ))}
          {lines.map((m, i) => (
            <path key={m.playerId} className="rc-draw" pathLength={1} style={d(260 + i * 130)} d={curvePath(m.path.map((v, k) => [x(k), y(v)] as const))} fill="none" stroke={color(m.playerId)} strokeWidth={m === top ? 5 : 3.5} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
        <span className="absolute text-xs text-white/75" style={{ left: 22, top: H - 26 }}>
          Start
        </span>
        {r.games.map((g, i) => (
          <span key={g.gameId} className="rc-in absolute" style={d(500 + (i + 1) * (1900 / n), { left: x(i + 1) - 12, top: H - 30 })} title={g.type === 'wizard' ? 'Wizard' : 'Canasta'}>
            <GameTile type={g.type} size={24} />
          </span>
        ))}
        {r.moves.map((m, i) => (
          <span key={m.playerId} className="rc-in absolute flex items-center gap-1.5" style={d(2100 + i * 110, { left: W - 96, top: ends.get(m.playerId)! - 15 })}>
            <Avatar player={players.get(m.playerId)} size={30} solid className="shadow-[0_0_0_2px_#0b0a16]" />
            <span className="num text-[17px]">{fmtSigned(m.delta, 0)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Momente */

function MomentsSlide({ r, players, w, h }: SlideProps) {
  const wide = w >= 700;
  const rows = Math.ceil(r.moments.length / (wide ? 2 : 1));
  const ch = Math.round(Math.max(112, Math.min(wide ? 210 : 156, (h - 200) / rows - 12)));
  const cardW = (Math.min(w - 32, 896) - (wide && r.moments.length > 1 ? 12 : 0)) / (wide && r.moments.length > 1 ? 2 : 1);
  return (
    <div className="mx-auto w-full max-w-4xl">
      <Headline>{r.moments.length === 1 ? 'Moment des Abends' : 'Momente des Abends'}</Headline>
      <div className={cx('grid gap-3', wide && r.moments.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
        {r.moments.map((m, i) => (
          <Moment key={m.key} m={m} players={players} width={cardW} height={ch} delay={260 + i * 520} />
        ))}
      </div>
    </div>
  );
}

function Moment({ m, players, width, height, delay }: { m: RecapMoment; players: Map<string, Player>; width: number; height: number; delay: number }) {
  const c = players.get(m.playerIds[0] ?? '')?.color ?? '#7c4dff';
  const cards = m.playerIds.slice(0, 2);
  const cw = Math.round(Math.min(height * 0.62, width * (cards.length > 1 ? 0.23 : 0.31)));
  return (
    <div
      className="rc-card relative isolate flex flex-col justify-center overflow-hidden rounded-[26px] py-2 pl-5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.3),0_24px_44px_-26px_#000]"
      style={d(delay, { height, paddingRight: cw * (cards.length > 1 ? 1.42 : 1) + 22, background: `linear-gradient(115deg, color-mix(in oklab, ${c} 34%, #0d0b1a), color-mix(in oklab, ${c} 72%, #0d0b1a))` })}
    >
      <span className="flex items-center gap-1.5 text-sm font-semibold text-white/90">
        <GameTile type={m.type} size={18} /> {m.title}
      </span>
      <span className="display mt-0.5 whitespace-nowrap" style={{ fontSize: Math.max(24, Math.min(38, width * 0.088)) }}>
        {m.value}
      </span>
      <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-white/90">
        <b>{names(m.rival ? m.playerIds.slice(0, -m.rival.length) : m.playerIds, players)}</b>
        {m.rival && (
          <>
            {m.sub ? ' und ' : ' vor '}
            <b>{names(m.rival, players)}</b>
          </>
        )}
        {m.sub && ` · ${m.sub}`}
      </span>
      <span className="absolute right-4 -bottom-[14%] -z-10 flex" aria-hidden="true">
        {cards.map((id, i) => (
          <span key={id} style={{ transform: `rotate(${cards.length > 1 ? (i ? 9 : -7) : 8}deg) translateY(${i * 4}px)`, marginLeft: i ? -cw * 0.52 : 0 }}>
            <PlayerCard player={players.get(id)} width={cw} foot={null} />
          </span>
        ))}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------ Abend-Sieg */

function ChampionSlide({ r, players, w, h }: SlideProps) {
  const champs = r.night.standings.filter((s) => s.place === 1);
  const rest = r.night.standings.filter((s) => s.place !== 1);
  const n = champs.length;
  const wide = w >= 760 && w > h;
  const lines = rest.slice(0, wide ? 7 : 6);
  const spare = h - 88 - 100 - 118 - (wide ? 0 : lines.length * 42 + 16);
  const cw = Math.round(Math.max(96, Math.min(wide ? 230 : 180, spare / 1.68, ((wide ? w * 0.42 : w) - 64) / (n > 1 ? 0.55 + n * 0.72 : 1.9))));
  const label = names(champs.map((c) => c.playerId), players);
  const c0 = players.get(champs[0]?.playerId ?? '')?.color ?? '#f7cf62';
  const max = Math.max(0.01, champs[0]?.points ?? 0);
  return (
    <div className={cx('mx-auto w-full pb-20', wide ? 'grid max-w-5xl grid-cols-2 items-center gap-10' : 'flex max-w-md flex-col items-center')}>
      <div className="flex flex-col items-center text-center" style={{ paddingTop: cw * 0.28 }}>
        <div className="relative flex justify-center">
          <div className="burst pointer-events-none absolute left-1/2" style={{ top: '50%', width: Math.max(cw * 5, 460), aspectRatio: '1' }} aria-hidden="true">
            <Sunburst color={c0} className="spin-slow h-full w-full" />
          </div>
          {champs.map((s, i) => {
            const m = i - (n - 1) / 2;
            return (
              <div key={s.playerId} className="deal-in relative" style={d(120 + i * 130, { '--dr': '20deg', marginLeft: i ? -cw * 0.28 : 0 } as CSSProperties)}>
                <div style={{ transform: n > 1 ? `rotate(${m * 7}deg) translateY(${Math.abs(m) * 8}px)` : undefined }}>
                  <span className="crown-in absolute left-1/2 z-10" style={{ marginLeft: -cw * 0.2, top: -cw * 0.255, animationDelay: '800ms' }}>
                    <Crown size={cw * 0.4} />
                  </span>
                  <PlayerCard player={players.get(s.playerId)} width={cw} corner="1" foot={null} tilt live className="shine" />
                </div>
              </div>
            );
          })}
        </div>
        <h2 aria-label={label} className={cx('display relative mt-4 max-w-full text-balance', label.length > 18 ? 'text-[28px]' : label.length > 11 ? 'text-[38px]' : 'text-[clamp(46px,14vw,60px)]')}>
          <Letters text={label} color={c0} delay={620} />
        </h2>
        <p className="rc-in relative mt-0.5 text-base text-white/90" style={d(740)}>
          {n > 1 ? 'teilen sich den Abend' : 'gewinnt den Abend'} · <Num value={champs[0]?.points ?? 0} format={(v) => fmtNum(v, 2)} intro className="num text-lg" /> Liga-Punkte
        </p>
        <p className="rc-in relative text-sm text-white/75" style={d(820)}>
          {n > 1 ? 'Gleichstand' : `${fmtNum(champs[0]!.wins, Number.isInteger(champs[0]!.wins) ? 0 : 1)} ${champs[0]!.wins === 1 ? 'Sieg' : 'Siege'} in ${count(champs[0]!.games, 'Partie', 'Partien')}`}
        </p>
      </div>
      {lines.length > 0 && (
        <ol className={cx('relative w-full', !wide && 'mt-4')} aria-label="Weitere Plätze" start={n + 1}>
          {lines.map((s, i) => {
            const p = players.get(s.playerId);
            return (
              <li key={s.playerId} className="rc-in relative isolate flex items-center gap-2.5 px-2.5" style={d(1000 + i * 110, { height: wide ? 52 : 42 })}>
                <span className="bar-grow absolute inset-y-[3px] left-0 -z-10 rounded-xl" style={{ width: `${Math.max(5, (s.points / max) * 100)}%`, background: `linear-gradient(90deg, color-mix(in oklab, ${p?.color ?? '#94a3b8'} 22%, transparent), color-mix(in oklab, ${p?.color ?? '#94a3b8'} 60%, transparent))`, animationDelay: `${1050 + i * 110}ms` }} aria-hidden="true" />
                <span className="num w-5 text-center text-sm">{s.place}</span>
                <Avatar player={p} size={28} solid />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{p?.name ?? '?'}</span>
                <span className="num text-[17px]">{fmtNum(s.points, 2)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** Seiten nach ihrer Kennung (auch für den Render-Test) */
export const SLIDES = { titel: TitleSlide, partien: GamesSlide, elo: EloSlide, momente: MomentsSlide, sieg: ChampionSlide };
