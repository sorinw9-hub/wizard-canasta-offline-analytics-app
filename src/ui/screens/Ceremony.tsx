/**
 * Siegerehrung nach einer Partie: Karten werden verdeckt ausgeteilt und vom letzten bis zum ersten Platz umgedreht,
 * dann Krone, Konfetti, der Pokal mit eingraviertem Namen, Combo-Elo mit Liga und alles, was in dieser Partie neu dazukam. Ein Tipp überspringt bis zum Schlussbild.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { buildCeremony, type Ceremony, type CeremonyRow, type Highlight } from '../../analytics/ceremony';
import { leagueOf, leagueProgress, type League } from '../../analytics/league';
import { buildReportCard } from '../../analytics/report';
import type { Player } from '../../domain/types';
import { showCeremony, useStore } from '../../store/store';
import { Crown, LEAGUE_COLOR, LeagueCrest, Medal, medalTier, Sunburst } from '../components/art';
import { CardBack, FlipCard, PlayerCard } from '../components/PlayerCard';
import { Letters } from '../components/Letters';
import { cupLines, GAME_MARK, Solid } from '../components/Solid';
import { Avatar, cx, fmtElo, fmtInt, fmtSigned, IconButton } from '../components/ui';
import { IconHistory, IconSpark, IconTrophy } from '../components/icons';
import { useCoverStage } from '../ambient';
import { Confetti } from '../confetti';
import { Fireworks } from '../fireworks';
import { sparks } from '../fly';
import { useCrossBundle, usePlayerMap } from '../hooks';
import { calm, ease, Num } from '../motion';
import { haptic } from '../platform';
import type { SolidSpec } from '../solid';
import { ACH_ICON } from './PlayerProfile';

const DRUM_MS = 1700;
/** großer Auftritt des Pokals */
const CUP_MS = 3500;

/** Startet nach einer Partie von selbst. Bei „Bewegung reduzieren“ geht es dann gleich zum Report, der Knopf dort zeigt das Schlussbild. */
export function CeremonyOverlay() {
  const show = useStore((s) => s.celebrate);
  const skip = !!show?.auto && calm();
  useEffect(() => {
    if (skip) showCeremony(null);
  }, [skip]);
  return show && !skip ? <CeremonyFor key={show.id} id={show.id} /> : null;
}

function CeremonyFor({ id }: { id: string }) {
  const game = useStore((s) => s.games.find((g) => g.id === id));
  const { prep, bundle, ach } = useCrossBundle();
  const players = usePlayerMap();
  const [run, setRun] = useState(0);
  const data = useMemo(() => {
    if (!game) return null;
    const card = buildReportCard(game, prep);
    return { card, c: buildCeremony(card, prep, ach, bundle.records) };
  }, [game, prep, bundle, ach]);
  const empty = !game || !data || !data.c.winners.length;
  useEffect(() => {
    if (empty) showCeremony(null);
  }, [empty]);
  if (empty) return null;
  return createPortal(
    <Stage key={run} type={game.type} title={data.card.title} sub={data.card.subtitle} date={data.card.date} c={data.c} start={prep.eloStart} players={players} instant={run === 0 && calm()} onReplay={() => setRun((r) => r + 1)} onDone={() => showCeremony(null)} />,
    document.body,
  );
}

interface StageProps {
  type: 'wizard' | 'canasta';
  title: string;
  sub: string;
  /** steht mit auf dem Pokal */
  date: string;
  c: Ceremony;
  start: number;
  players: Map<string, Player>;
  instant: boolean;
  onReplay: () => void;
  onDone: () => void;
}

/** Ein Knall beleuchtet kurz den Himmel an seiner Stelle */
export function skyGlow(el: HTMLElement | null, x: number, y: number, color: string) {
  if (!el || typeof el.animate !== 'function') return;
  el.style.background = `radial-gradient(46vmax 46vmax at ${x}px ${y}px, color-mix(in oklab, ${color} 42%, transparent), transparent 70%)`;
  el.animate([{ opacity: 0 }, { opacity: 0.8, offset: 0.12 }, { opacity: 0 }], { duration: 760, easing: 'ease-out' });
}

/** Fenstergröße, folgt Drehen und Größenänderung */
export function useViewport() {
  const read = () => (typeof window === 'undefined' ? { w: 390, h: 844 } : { w: window.innerWidth, h: window.innerHeight });
  const [v, setV] = useState(read);
  useEffect(() => {
    const on = () => setV(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

/** So breit bleibt der aufgezogene Vorhang an jeder Seite stehen (Anteil der Breite, siehe `.curtain`) */
const DRAPE = 0.52 * 0.085;
/** Der Vorhang braucht so lange, bis die ersten Karten zu sehen sind */
const CURTAIN = 620;

/** Lichtkegel der Bühne: Aufhängung in Prozent der Breite, Ruhelage und Schwenk in Grad */
const BEAMS = [
  { x: 14, rest: -18, sway: 12 },
  { x: 86, rest: 18, sway: 12 },
  { x: 50, rest: 0, sway: 9 },
] as const;

/**
 * Scheinwerfer: schwenken ruhig, suchen beim Trommelwirbel hektisch die Bühne ab und treffen sich genau dann auf der Siegerkarte.
 * `mode` wechselt nur die Bewegung, die Lage wird vom letzten Stand aus weitergeführt.
 */
function Beams({ mode, color, target, ms }: { mode: 'sway' | 'seek' | 'lock'; color: string; target: React.RefObject<HTMLElement | null>; ms: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || calm() || typeof el.animate !== 'function') return;
    const all = [...el.children] as HTMLElement[];
    const angle = (x: HTMLElement) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(x).transform);
      return (Math.atan2(m.b, m.a) * 180) / Math.PI;
    };
    const t = target.current?.getBoundingClientRect();
    const o = el.getBoundingClientRect();
    all.forEach((x, i) => {
      const b = BEAMS[i]!;
      const from = angle(x);
      for (const a of x.getAnimations()) a.cancel();
      if (mode === 'sway') {
        x.animate([{ transform: `rotate(${b.rest - b.sway}deg)` }, { transform: `rotate(${b.rest + b.sway}deg)` }], { duration: 6500, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out', delay: -i * 2100 });
        return;
      }
      const dx = t ? t.left + t.width / 2 - o.left - (b.x / 100) * o.width : 0;
      const dy = t ? t.top + t.height * 0.45 - o.top + o.height * 0.06 : 1;
      const aim = (-Math.atan2(dx, dy) * 180) / Math.PI;
      const R = (v: number) => ({ transform: `rotate(${v.toFixed(2)}deg)` });
      if (mode === 'seek') {
        const s = i === 1 ? -1 : 1;
        x.animate([R(from), { ...R(aim + s * 26), offset: 0.22 }, { ...R(aim - s * 20), offset: 0.48 }, { ...R(aim + s * 12), offset: 0.74 }, R(aim)], { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
      } else {
        x.animate([R(from), R(aim)], { duration: 380, easing: ease('snap'), fill: 'forwards' });
        x.animate([R(aim), R(aim + 3.5 - i * 2), R(aim - 3 + i), R(aim)], { duration: 7600, delay: 900, iterations: Infinity, easing: 'ease-in-out' });
      }
    });
  }, [mode, ms, target]);
  return (
    <div ref={box} className="absolute inset-0" aria-hidden="true">
      {BEAMS.map((b) => (
        <i key={b.x} className="beam" style={{ left: `${b.x}%`, '--c': color, transform: `rotate(${b.rest}deg)`, opacity: mode === 'sway' ? 0.62 : mode === 'seek' ? 0.85 : 1 } as CSSProperties} />
      ))}
    </div>
  );
}

export function Stage({ type, title, sub, date, c, start, players, instant, onReplay, onDone }: StageProps) {
  useCoverStage();
  const { w, h } = useViewport();
  const m = c.others.length;
  // Schritte: 0 austeilen · 1…m aufdecken · m+1 Spannung · m+2 Sieg · m+3 Pokal · m+4 Elo · m+5 Neues und Knöpfe
  const DRUM = m + 1;
  const WIN = m + 2;
  const CUP = m + 3;
  const ELO = m + 4;
  const END = m + 5;
  const [step, setStep] = useState(instant ? END : 0);
  const quiet = calm();
  useEffect(() => {
    if (step >= END) return;
    const wait = step === 0 ? CURTAIN + 1050 + m * 90 : step < m ? 720 : step === m ? 900 : step === DRUM ? DRUM_MS : step === WIN ? 2300 : step === CUP ? CUP_MS + 100 : 1250;
    const t = setTimeout(() => setStep((s) => Math.min(END, s + 1)), quiet ? 0 : wait);
    return () => clearTimeout(t);
  }, [step, END, DRUM, WIN, CUP, m, quiet]);
  useEffect(() => {
    if (step === WIN || step === CUP) haptic('success');
    else if (step > 0 && step <= m) haptic('tap');
  }, [step, WIN, CUP, m]);
  const go = useRef<HTMLButtonElement>(null);
  const end = step >= END;
  useEffect(() => {
    if (end) go.current?.focus({ preventScroll: true });
  }, [end]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (end) onDone();
      else setStep(END);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [end, END, onDone]);

  const won = step >= WIN;
  // Querformat: Der Sieger steht in der Mitte, die anderen links und rechts daneben. Hochkant: darunter.
  const flank = w >= 760 && w > h;
  // Handy quer: wenig Höhe, deshalb links die anderen, in der Mitte die Karte, rechts Name und Elo
  const flat = w > h && h < 500;
  const winIds = c.winners.flatMap((r) => r.playerIds);
  const n = winIds.length;
  const m2 = c.others.reduce((a, r) => a + r.playerIds.length, 0);
  const news = c.highlights.length > 0;
  // Links und rechts steht der Vorhang, dazwischen ist Platz für die Karten
  const drape = Math.round(w * DRAPE);
  const row = Math.round(Math.max(44, Math.min(w >= 760 ? 104 : 80, h * 0.115, (w - 2 * drape - 20 - (m - 1) * 10) / Math.max(1, m2))));
  const spare = h - 156 - 200 - (news ? (w >= 760 ? 112 : 92) : 0) - (flank || !m ? 0 : row * 1.4 + 58);
  const cw = flat ? Math.round(Math.max(96, (h - 156) / 1.66)) : Math.round(Math.max(104, Math.min(flank ? 236 : w >= 760 ? 210 : 176, spare / 1.66, (w - 56) / (n > 1 ? 0.55 + n * 0.72 : 2.1))));
  const hero = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const colorOf = (id: string | undefined) => (id ? players.get(id)?.color : undefined) ?? '#f7cf62';
  const base = type === 'wizard' ? '#7c4dff' : '#13b8c9';
  const wc = colorOf(winIds[0]);
  const confetti = useMemo(() => [...winIds.map((id) => colorOf(id)), '#f7cf62', '#ffffff', base], [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const winnerName = c.winners.map((r) => r.label).join(' & ');
  const tie = c.winners.length > 1;

  const glow = useCallback((x: number, y: number, color: string) => skyGlow(flash.current, x, y, color), []);
  // Funken, wenn die Krone aufsetzt
  useEffect(() => {
    if (!won || instant) return;
    const t = setTimeout(() => {
      hero.current?.querySelectorAll('.crown-in').forEach((k) => sparks(k, ['#ffe08a', '#fff', '#f7b733'], { n: 16, reach: cw * 0.62 }));
      haptic('tap');
    }, 1560);
    return () => clearTimeout(t);
  }, [won, instant]); // eslint-disable-line react-hooks/exhaustive-deps

  // Der Pokal steht am Ende rechts vor der Karte, bei mehreren Siegern etwas kleiner
  const cup = Math.round(cw * (n > 2 ? 0.58 : n > 1 ? 0.68 : 0.92));
  const cupX = n > 1 ? (0.36 * (n - 1) + 0.42) * cw : cw * 0.5 + cup * 0.2;
  const spec = useMemo<SolidSpec>(() => ({ kind: 'cup', metal: 'gold', lines: cupLines(c.winners.length > 1 && n > 2 ? c.winners.map((r) => r.label) : winIds.map((id) => players.get(id)?.name ?? '?')), small: `${type === 'wizard' ? 'Wizard' : 'Canasta'} · ${date}`, mark: GAME_MARK[type] }), [c, players, type, date]); // eslint-disable-line react-hooks/exhaustive-deps

  const small = (r: CeremonyRow, width: number) => {
    const turn = c.others.indexOf(r);
    return <SmallRow key={r.label + r.place} r={r} up={step >= turn + 1} width={width} type={type} players={players} delay={CURTAIN + turn * 90} showElo={step >= ELO} />;
  };
  const ranked = [...c.others].reverse();

  const winner = (
    <div className="relative flex shrink-0 flex-col items-center" style={{ paddingTop: cw * 0.26, marginInline: flat ? `0 ${Math.round(cw * 0.46)}px` : flank && m > 1 ? cw * 0.34 : undefined }}>
      {won && (
        <div className="burst pointer-events-none absolute left-1/2" style={{ top: cw * 0.96, width: Math.max(cw * 5, 460), aspectRatio: '1' }} aria-hidden="true">
          <Sunburst color={wc} className="spin-slow h-full w-full" />
        </div>
      )}
      {won && [0, 1, 2].map((i) => <i key={i} className="shock" style={{ top: cw * 0.96, width: cw * 1.5, '--c': i === 1 ? '#fff' : wc, animationDelay: `${420 + i * 170}ms` } as CSSProperties} aria-hidden="true" />)}
      <i className="cer-pool" style={{ top: cw * 1.68, width: cw * 2.5, height: cw * 0.42, '--c': won ? wc : base, opacity: won ? 1 : 0.4 } as CSSProperties} aria-hidden="true" />
      <div ref={hero} className={cx('relative flex justify-center', step === DRUM ? 'drum' : won && 'floaty')}>
        {winIds.map((id, i) => {
          const mid = (n - 1) / 2;
          return (
            <div key={id} className="deal-in relative" style={{ '--d': `${CURTAIN + m * 90 + 160 + i * 110}ms`, '--dr': '18deg', marginLeft: i ? -cw * 0.28 : 0, zIndex: n - Math.round(Math.abs(i - mid)) } as CSSProperties}>
              <div style={{ transform: n > 1 ? `rotate(${(i - mid) * 7}deg) translateY(${Math.abs(i - mid) * 8}px)` : undefined }}>
                {won && (
                  <span className="crown-in absolute left-1/2 z-10" style={{ marginLeft: -cw * 0.2, top: -cw * 0.255, animationDelay: `${1180 + i * 120}ms` }}>
                    <Crown size={cw * 0.4} />
                  </span>
                )}
                <FlipCard up={won} width={cw} back={<CardBack type={type} width={cw} />} delay={i * 120} className="flip-grand">
                  <PlayerCard player={players.get(id)} width={cw} corner="1" foot={null} tilt={end} live className={won ? 'shine' : undefined} />
                </FlipCard>
              </div>
            </div>
          );
        })}
      </div>
      {step >= CUP && <Trophy spec={spec} label={`Pokal für ${winnerName}`} color={wc} base={base} size={cup} x={cupX} bottom={-cw * 0.07} grand={Math.min(w * 0.96, cw * 2.3, h * 0.62) / cup} lift={step === CUP && !instant} hero={hero} />}
    </div>
  );

  // Name, Punkte und Elo unter der Siegerkarte
  const words = (
    <div className="relative mt-3.5 flex min-h-[8rem] w-full max-w-md flex-col items-center text-center">
      {step === DRUM && <p className="rise-in mt-2 text-lg font-semibold text-white/85">Und gewonnen {tie || n > 1 ? 'haben' : 'hat'} …</p>}
      {won && (
        <>
          <h2 aria-label={winnerName} className={cx('display max-w-full text-balance', winnerName.length > 16 ? 'text-[31px]' : winnerName.length > 11 ? 'text-[40px]' : 'text-[clamp(50px,15vw,64px)]')}>
            <Letters text={winnerName} color={wc} delay={620} />
          </h2>
          <p className="rise-in mt-2 text-lg text-white/85" style={{ animationDelay: '1150ms' }}>
            {tie && 'Gleichstand · '}
            <Num value={c.winners[0]!.score} format={fmtInt} intro className="num text-2xl text-white" ms={1100} /> Punkte
          </p>
        </>
      )}
      {step >= ELO && <WinnerElo rows={c.winners} start={start} players={players} />}
    </div>
  );
  // Nur eine andere Partei: im Querformat stehen beide nebeneinander statt einer schiefen Dreiergruppe
  const duel = flank && m === 1;

  return (
    <div role="dialog" aria-modal="true" aria-label="Siegerehrung" className="cer fixed inset-0 z-[60] animate-fade overflow-hidden text-white select-none" onClick={() => !end && setStep(END)}>
      <div className="cer-bg" style={{ '--c': base } as CSSProperties} aria-hidden="true" />
      <div className="cer-bg" style={{ '--c': wc, opacity: won ? 1 : 0 } as CSSProperties} aria-hidden="true" />
      <div className="cer-stars" aria-hidden="true" />
      <div ref={flash} className="pointer-events-none absolute inset-0 opacity-0" aria-hidden="true" />
      <Beams mode={step === DRUM ? 'seek' : won ? 'lock' : 'sway'} color={won ? wc : base} target={hero} ms={DRUM_MS} />
      {won && !quiet && <Fireworks colors={confetti} onBurst={glow} />}
      <div className="cer-floor" style={{ '--c': won ? wc : base } as CSSProperties} aria-hidden="true" />
      {won && !quiet && <i className="cer-flash" aria-hidden="true" />}
      <p className="sr-only" role="status">
        {end ? c.rows.map((r) => `Platz ${r.place}: ${r.label}, ${fmtInt(r.score)} Punkte`).join('. ') : ''}
      </p>

      <div className="no-scrollbar absolute inset-0 overflow-x-hidden overflow-y-auto">
        <div className="safe-x flex min-h-full flex-col items-center justify-center px-3 pt-[calc(4.25rem+env(safe-area-inset-top))] pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
          {flat ? (
            <div className="grid w-full max-w-4xl grid-cols-[1fr_auto_1fr] items-center gap-6" style={{ paddingInline: drape }}>
              <div className="relative z-[1] flex flex-wrap justify-center gap-2.5 justify-self-end" style={{ maxWidth: m === 1 ? undefined : m > 4 ? 172 : 112 }}>
                {ranked.map((r) => small(r, m === 1 ? 88 : 50))}
              </div>
              {winner}
              {words}
            </div>
          ) : duel ? (
            <div className="flex w-full max-w-5xl items-center justify-center gap-[clamp(2rem,6vw,6rem)]">
              <div className="flex max-w-md flex-1 flex-col items-center">
                {winner}
                {words}
              </div>
              <div className="relative z-[1] shrink-0">{small(ranked[0]!, Math.round(cw * 0.72))}</div>
            </div>
          ) : flank ? (
            <div className="flex w-full max-w-6xl items-end justify-center gap-5">
              <div className="relative z-[1] flex min-w-0 flex-1 items-end justify-end gap-4">{ranked.filter((_, i) => i % 2 === 0).reverse().map((r) => small(r, Math.round(cw * (ranked.indexOf(r) < 2 ? 0.62 : 0.5))))}</div>
              {winner}
              <div className="relative z-[1] flex min-w-0 flex-1 items-end justify-start gap-4">{ranked.filter((_, i) => i % 2 === 1).map((r) => small(r, Math.round(cw * (ranked.indexOf(r) < 2 ? 0.62 : 0.5))))}</div>
            </div>
          ) : (
            winner
          )}

          {!duel && !flat && words}

          {!flank && !flat && m > 0 && (
            <div className="relative mt-4 flex max-w-full items-start justify-center" style={{ gap: 10 }}>
              {ranked.map((r) => small(r, row))}
            </div>
          )}

          {end && news && (
            <div className="relative mt-4 w-full max-w-5xl">
              <div className="no-scrollbar -mx-3 snap-x overflow-x-auto pb-1" style={{ scrollPaddingInline: drape + 8 }}>
                <div className="mx-auto flex w-max gap-2" style={{ paddingInline: drape + 8 }}>
                  {c.highlights.slice(0, 8).map((x, i) => (
                    <HighlightChip key={x.key} x={x} players={players} delay={i * 90} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Vorhang: geht zu Beginn auf und rahmt danach die Bühne */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ '--c': base } as CSSProperties} aria-hidden="true">
        <i className="curtain curtain-l" />
        <i className="curtain curtain-r" />
      </div>

      <header className="safe-top pointer-events-none absolute inset-x-0 top-0">
        <div className="safe-x flex items-center gap-3 px-4 pt-3">
          <div className="min-w-0 flex-1">
            <div className="display text-xl">Siegerehrung</div>
            <div className="truncate text-xs text-white/75">
              {title} · {sub}
            </div>
          </div>
          {!end && <span className="shrink-0 rounded-full bg-black/35 px-3 py-1.5 text-xs font-semibold text-white/85">Tippen zum Überspringen</span>}
        </div>
      </header>

      {end && (
        <footer className="safe-bottom absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#06060c] from-60% to-transparent pt-8">
          <div className="rise-in safe-x mx-auto flex w-full max-w-md gap-2 px-4 pb-3">
            <button ref={go} type="button" onClick={onDone} className="btn-ink press flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl text-base font-bold">
              <IconTrophy size={20} /> Weiter zum Report
            </button>
            <IconButton label="Siegerehrung noch einmal abspielen" onClick={onReplay} className="min-h-14 min-w-14 rounded-2xl bg-white/12 text-white">
              <IconHistory />
            </IconButton>
          </div>
        </footer>
      )}
      {won && !quiet && <Confetti colors={confetti} />}
    </div>
  );
}

function SmallRow({ r, up, width, type, players, delay, showElo }: { r: CeremonyRow; up: boolean; width: number; type: 'wizard' | 'canasta'; players: Map<string, Player>; delay: number; showElo: boolean }) {
  const d = r.elo ? Math.round(r.elo.after - r.elo.before) : null;
  return (
    <div className="flex min-w-0 flex-col items-center">
      <div className="relative flex justify-center">
        {up && <i className="shock" style={{ top: width * 0.7, width: width * 1.25, '--c': players.get(r.playerIds[0]!)?.color ?? '#fff', animationDelay: '300ms' } as CSSProperties} aria-hidden="true" />}
        {r.playerIds.map((id, i) => (
          <div key={id} className="deal-in" style={{ '--d': `${delay + i * 60}ms`, marginLeft: i ? -width * 0.16 : 0 } as CSSProperties}>
            <FlipCard up={up} width={width} back={<CardBack type={type} width={width} />} delay={i * 90}>
              <PlayerCard player={players.get(id)} width={width} corner={r.place} foot={null} />
            </FlipCard>
          </div>
        ))}
      </div>
      <div className={cx('mt-1.5 text-center transition-opacity duration-500', up ? 'opacity-100' : 'opacity-0')} aria-hidden={!up}>
        <div className="num text-[17px] leading-tight">{fmtInt(r.score)}</div>
        <div className={cx('text-xs tnum transition-opacity duration-500', showElo && d !== null ? 'opacity-100' : 'opacity-0', d !== null && d > 0 ? 'text-pos' : d !== null && d < 0 ? 'text-neg' : 'text-white/70')}>{d !== null ? `Elo ${fmtSigned(d)}` : ' '}</div>
      </div>
    </div>
  );
}

/**
 * Pokalübergabe: Er steigt groß vor der abgedunkelten Bühne auf, dreht sich mit der Gravur nach vorn und stellt sich dann neben die Karte.
 * Danach dreht ihn der Finger. Wird übersprungen, geht der Rest im Zeitraffer.
 */
function Trophy({ spec, label, color, base, size, x, bottom, grand, lift, hero }: { spec: SolidSpec; label: string; color: string; base: string; size: number; /** Mitte, von der Mitte der Karte aus */ x: number; bottom: number; /** Vergrößerung beim Auftritt */ grand: number; lift: boolean; hero: React.RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const run = useRef<Animation | null>(null);
  const [big, setBig] = useState(lift && !calm());
  const [pop] = useState(!lift);
  /** Höhe, auf der das Licht steht */
  const [y, setY] = useState(320);
  useLayoutEffect(() => {
    const el = box.current;
    const to = hero.current?.getBoundingClientRect();
    if (!big || !el || !to || typeof el.animate !== 'function') return setBig(false);
    const r = el.getBoundingClientRect();
    setY(Math.round(to.top + to.height * 0.42));
    const dx = to.left + to.width / 2 - r.left - r.width / 2;
    const dy = to.top + to.height * 0.42 - r.top - r.height / 2;
    const at = (y: number, k: number) => ({ transform: `translate(${dx.toFixed(1)}px, ${(dy + y).toFixed(1)}px) scale(${k.toFixed(3)})` });
    const go = el.animate(
      [
        { ...at(window.innerHeight * 0.5, grand * 0.5), opacity: 0, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        { ...at(0, grand), opacity: 1, offset: 0.34, easing: 'linear' },
        { ...at(-6, grand * 1.03), opacity: 1, offset: 0.74, easing: 'cubic-bezier(0.62, 0, 0.18, 1)' },
        { transform: 'none', opacity: 1 },
      ],
      { duration: CUP_MS, fill: 'backwards' },
    );
    run.current = go;
    go.onfinish = () => {
      setBig(false);
      sparks(el, ['#ffe08a', '#fff', '#f7b733'], { n: 14, reach: size * 0.62 });
      haptic('tap');
    };
    return () => go.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!lift) run.current?.updatePlaybackRate?.(6);
  }, [lift]);
  return (
    <>
      {big && lift && <i className="cup-dim" style={{ '--c': color, '--y': `${y}px`, animationDuration: `${CUP_MS}ms` } as CSSProperties} aria-hidden="true" />}
      <div ref={box} className={cx('absolute left-1/2 z-[5]', pop && 'pop-in')} style={{ width: size, height: size, bottom, marginLeft: x - size / 2 }}>
        <i className="cup-shade" aria-hidden="true" />
        <Solid spec={spec} size={size} label={label} a={color} b={base} zoom={big ? grand : 1} enter={lift ? 1.75 : 0.5} />
      </div>
    </>
  );
}

/** Combo-Elo der Sieger: Zahl zählt hoch, der Balken füllt sich bis zur nächsten Liga */
function WinnerElo({ rows, start, players }: { rows: CeremonyRow[]; start: number; players: Map<string, Player> }) {
  const solo = rows.length === 1 && rows[0]!.playerIds.length === 1 ? rows[0]!.elo : null;
  const [at, setAt] = useState<'before' | 'after'>(calm() ? 'after' : 'before');
  useEffect(() => {
    const t = setTimeout(() => setAt('after'), 260);
    return () => clearTimeout(t);
  }, []);
  if (!solo)
    return (
      <div className="rise-in mt-2 flex flex-wrap justify-center gap-1.5">
        {rows.filter((r) => r.elo).map((r) => (
          <span key={r.label} className="rounded-full bg-white/12 px-3 py-1.5 text-sm font-semibold tnum">
            {rows.length > 1 && <Avatar player={players.get(r.playerIds[0]!)} size={18} solid className="mr-1.5 align-[-4px]" />}
            Combo-Elo {r.playerIds.length > 1 && 'Ø '}
            {fmtSigned(Math.round(r.elo!.after - r.elo!.before))}
          </span>
        ))}
      </div>
    );
  const diff = Math.round(solo.after - solo.before);
  const was = leagueOf(solo.before, start);
  const now = leagueOf(solo.after, start);
  const up = was.id !== now.id && solo.after > solo.before;
  const p = leagueProgress(solo[at], start);
  const [, mid] = LEAGUE_COLOR[p.league.id];
  return (
    <div className="rise-in mt-2.5 flex w-full max-w-[21rem] items-center gap-3 rounded-[1.4rem] bg-black/40 py-2.5 pr-4 pl-2.5 text-left shadow-[inset_0_1px_0_0_rgb(255_255_255/0.14)]">
      <Emblem from={was} to={now} size={60} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-sm whitespace-nowrap text-white/75">Combo-Elo</span>
          <Num value={solo[at]} format={fmtElo} className="num ml-auto text-2xl leading-none" ms={900} />
          <span className={cx('text-sm font-bold tnum', diff >= 0 ? 'text-pos' : 'text-neg')}>{fmtSigned(diff)}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full transition-[width] duration-1000 ease-soft" style={{ width: `${Math.max(4, p.share * 100)}%`, background: `linear-gradient(90deg, ${mid}, ${LEAGUE_COLOR[(p.next ?? p.league).id][1]})` }} />
        </div>
        <div className="mt-1 flex justify-between gap-2 text-xs">
          {up ? (
            <b className="rise-in" style={{ color: LEAGUE_COLOR[now.id][0], animationDelay: `${RISE}ms` }}>
              Aufstieg in {now.name}
            </b>
          ) : (
            <b>{p.league.name}</b>
          )}
          <span className="truncate text-white/75 tnum">{p.next ? `noch ${p.missing} bis ${p.next.name}` : 'höchste Liga'}</span>
        </div>
      </div>
    </div>
  );
}

/** Nach so vielen Millisekunden wird aus dem alten Wappen das neue */
const RISE = 1150;

/** Liga-Wappen; bei einem Aufstieg wirbelt das alte immer schneller herum, zerspringt und gibt das neue frei. */
function Emblem({ from, to, size }: { from: League; to: League; size: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const rise = from.id !== to.id && !calm();
  const [hi, mid] = LEAGUE_COLOR[to.id];
  useEffect(() => {
    if (!rise) return;
    const t = setTimeout(() => {
      sparks(box.current, [hi, mid, '#ffffff'], { n: 22, reach: size * 1.15 });
      haptic('success');
    }, RISE);
    return () => clearTimeout(t);
  }, [rise, hi, mid, size]);
  return (
    <span ref={box} className="relative block shrink-0" style={{ width: size, height: size, '--at': `${RISE}ms` } as CSSProperties}>
      {rise && (
        <>
          <span className="emblem-old absolute inset-0">
            <LeagueCrest league={from} size={size} title={false} />
          </span>
          <i className="shock" style={{ top: '50%', width: size * 1.3, '--c': hi, animationDelay: `${RISE}ms` } as CSSProperties} aria-hidden="true" />
          <span className="emblem-rays absolute top-1/2 left-1/2" style={{ width: size * 2.1, height: size * 2.1 }} aria-hidden="true">
            <Sunburst color={mid} className="spin-slow h-full w-full" />
          </span>
        </>
      )}
      <span className={cx('absolute inset-0', rise && 'emblem-new')}>
        <LeagueCrest league={to} size={size} title={false} />
      </span>
    </span>
  );
}

function HighlightChip({ x, players, delay }: { x: Highlight; players: Map<string, Player>; delay: number }) {
  const Icon = x.kind === 'achievement' ? ACH_ICON[x.a.icon] : IconSpark;
  const head = x.kind === 'league' ? 'Liga' : x.kind === 'record' ? 'Neuer Rekord' : 'Neuer Erfolg';
  return (
    <div className="pop-in flex w-[15.5rem] shrink-0 snap-center items-center gap-3 rounded-2xl bg-white/10 p-2.5 text-left shadow-[inset_0_1px_0_0_rgb(255_255_255/0.16)]" style={{ animationDelay: `${delay}ms` }}>
      {x.kind === 'league' ? <LeagueCrest league={x.move.to} size={46} title={false} /> : <Medal tier={x.kind === 'record' ? 'gold' : medalTier(x.a.rarity)} size={46}>{Icon({ size: 22 })}</Medal>}
      <span className="min-w-0 flex-1">
        <span className="block text-2xs text-white/65">{head}</span>
        <span className="line-clamp-2 text-sm leading-tight font-bold">{x.title}</span>
        <span className="mt-0.5 flex items-center gap-1 text-xs text-white/75">
          {x.playerIds.slice(0, 3).map((id) => (
            <Avatar key={id} player={players.get(id)} size={16} solid />
          ))}
          <span className="truncate">{x.sub}</span>
        </span>
      </span>
    </div>
  );
}
