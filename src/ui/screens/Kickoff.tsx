/**
 * Einmarsch vor einer neuen Partie: Der Bildschirm teilt sich in schräge Bahnen, eine je Person oder Team. Sie schießen nacheinander
 * ins Bild, öffnen sich wieder und geben den Tisch frei, an dem dann ausgeteilt wird. Ein Tipp überspringt alles.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { count } from '../../analytics/format';
import { preGameForecast, trackResult } from '../../analytics/eloViews';
import { playerRecords, recordText, teamRecord } from '../../analytics/records';
import type { Game } from '../../domain/types';
import { endKickoff, leaveKickoff, useStore } from '../../store/store';
import { pulse, useCoverStage } from '../ambient';
import { GameTile, Rosette } from '../components/art';
import { Letters } from '../components/Letters';
import { PlayerCard } from '../components/PlayerCard';
import { cx, fmtElo, fmtInt } from '../components/ui';
import { sparks } from '../fly';
import { usePlayerMap, usePrepared } from '../hooks';
import { calm } from '../motion';
import { useViewport } from './Ceremony';

const STEP = 120;

/** Ungefähre Breite in der Titelschrift, in em */
const em = (text: string) => [...text].reduce((w, ch) => w + (/[MWmw]/.test(ch) ? 0.98 : /[iljIftr.\s]/.test(ch) ? 0.42 : /[A-Z&]/.test(ch) ? 0.8 : 0.66), 0);

export function KickoffOverlay() {
  const k = useStore((s) => s.kickoff);
  const game = useStore((s) => (s.kickoff ? s.games.find((g) => g.id === s.kickoff!.id) : undefined));
  const skip = k !== null && (!game || calm());
  useEffect(() => {
    if (skip) endKickoff();
  }, [skip]);
  return k && game && !skip ? createPortal(<Lineup key={k.id} game={game} out={k.out} />, document.body) : null;
}

export function Lineup({ game, out }: { game: Game; out: boolean }) {
  const players = usePlayerMap();
  const prep = usePrepared();
  const { w, h } = useViewport();
  const vs = useRef<HTMLSpanElement>(null);
  useCoverStage();
  const wiz = game.type === 'wizard';
  const sides = useMemo(() => (game.type === 'wizard' ? game.seats.map((p) => [p]) : game.config.sides), [game]);
  const rated = useMemo(() => {
    const res = trackResult(prep, game.type);
    const fc = preGameForecast(prep, game.type, sides, Date.now());
    return sides.map((ids, i) => (ids.some((id) => res.history.has(id)) ? fc[i]!.r : null));
  }, [prep, game.type, sides]);
  // Record im Team: nur Partien in genau dieser Besetzung
  const records = useMemo(() => {
    const all = playerRecords(prep);
    return sides.map((ids) => (ids.length > 1 ? teamRecord(prep.canasta, ids) : all.get(ids[0]!)?.[game.type]));
  }, [prep, game.type, sides]);
  const n = sides.length;
  const dealer = game.seats[game.config.firstDealer];
  const color = (ids: readonly string[], i = 0) => players.get(ids[i] ?? ids[0] ?? '')?.color ?? '#64748B';

  // Bahnen kommen nacheinander, stehen kurz und öffnen sich dann
  const landed = 100 + n * STEP + 420;
  useEffect(() => {
    const t = [setTimeout(leaveKickoff, landed + 1250)];
    if (n === 2)
      t.push(
        setTimeout(() => {
          sparks(vs.current, ['#ffffff', color(sides[0]!), color(sides[1]!)], { n: 26, reach: 190 });
          pulse(vs.current, '#ffffff', 0.6);
        }, landed + 60),
      );
    window.addEventListener('keydown', leaveKickoff);
    return () => {
      t.forEach(clearTimeout);
      window.removeEventListener('keydown', leaveKickoff);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- läuft einmal ab
  useEffect(() => {
    if (!out) return;
    const t = setTimeout(endKickoff, 640);
    return () => clearTimeout(t);
  }, [out]);

  const tall = h > w;
  // Hochkant steht die Titelzeile über der ersten Bahn, die deshalb etwas höher ist
  const [notch] = useState(() => (typeof document === 'undefined' ? 0 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0));
  const head = tall ? 34 + notch : 0;
  const size = ((tall ? h : w) - head) / n;
  const lean = Math.min(tall ? 44 : 64, size * 0.17);
  const tilt = (Math.atan2(2 * lean, tall ? w : h) * 180) / Math.PI;
  const title = wiz ? `Wizard · ${game.type === 'wizard' ? count(game.config.rounds, 'Runde', 'Runden') : ''}` : `Canasta${game.type === 'canasta' && game.config.target ? ` · Ziel ${fmtInt(game.config.target)}` : ''}`;

  return (
    <div className="kick" data-out={out || undefined} data-tall={tall || undefined} onClick={leaveKickoff} role="status" aria-label={`${title}: ${sides.map((s) => s.map((id) => players.get(id)?.name ?? '?').join(' & ')).join(wiz ? ', ' : ' gegen ')}`}>
      {sides.map((ids, i) => {
        // Gekippte Kästen statt zugeschnittener Flächen: Die äußeren reichen über den Bildschirm hinaus
        const from = i === 0 ? -3 * lean : head + i * size;
        const to = i === n - 1 ? (tall ? h : w) + 3 * lean : head + (i + 1) * size;
        const mid = head + (i + 0.5) * size - from;
        const turn = i % 2 ? 1 : -1;
        const names = ids.map((id) => players.get(id)?.name ?? '?');
        const cardH = tall ? Math.min(size * 0.82, Math.max(214, w * 0.3)) : Math.min(h * (ids.length > 2 ? 0.36 : 0.42), size * (ids.length > 1 ? 0.72 : 0.98));
        const spread = 1 + (ids.length - 1) * 0.55;
        const cw = Math.round(Math.min(cardH / 1.4, tall ? (w * (ids.length > 1 ? 0.45 : 0.4)) / spread : 999));
        const fan = cw * spread;
        const room = tall ? w - 40 - fan - 22 - (ids.length > 1 ? cw * 0.1 : 0) : size * 0.86;
        const longest = Math.max(...names.map((x, k) => em(k ? `& ${x}` : x)));
        const cap = tall ? (w > 700 ? 76 : 50) : Math.min(Math.max(46, size * 0.13), h * 0.095);
        const fs = Math.max(17, Math.min(cap, size * (ids.length > 1 ? 0.15 : 0.3), room / longest));
        return (
          <section
            key={ids.join('+')}
            className="kick-band"
            style={
              {
                ...(tall ? { left: 0, right: 0, top: from, height: to - from } : { top: 0, bottom: 0, left: from, width: to - from }),
                transform: tall ? `skewY(${-tilt}deg)` : `skewX(${-tilt}deg)`,
                // Entlang der schrägen Kante, damit zwischen den Bahnen nie eine Lücke aufgeht
                '--in': tall ? `${turn * w * 1.04}px ${-turn * lean * 2.08}px` : `${-turn * lean * 2.08}px ${turn * h * 1.04}px`,
                '--out': tall ? `${-turn * w * 1.04}px ${turn * lean * 2.08}px` : `${turn * lean * 2.08}px ${-turn * h * 1.04}px`,
                '--c': color(ids),
                '--c2': color(ids, 1),
                '--d': `${40 + i * STEP}ms`,
                '--o': `${(n - 1 - i) * 34}ms`,
              } as CSSProperties & Record<`--${string}`, string>
            }
          >
            <div className="absolute inset-0" style={{ transform: tall ? `skewY(${tilt}deg)` : `skewX(${tilt}deg)` }}>
              <Rosette id={ids[0]!} className="kick-rose" />
              <b className="kick-mark display" style={{ right: i === n - 1 && !tall ? 3 * lean + 8 : 8, bottom: i === n - 1 && tall ? 3 * lean - 8 : tall ? lean * 0.4 : -12 }} aria-hidden="true">
                {players.get(ids[0]!)?.initials}
              </b>
              <div className={cx('kick-body', tall ? 'flex-row' : 'flex-col text-center')} style={tall ? { top: mid + (i === 0 ? 5 : 0), left: ids.length > 1 ? cw * 0.1 : 0, right: 0 } : { left: mid, top: '51%', width: size }}>
                <span className="kick-cards" style={{ width: fan, height: cw * 1.4, left: tall ? 0 : lean * 0.18 }}>
                  {ids.map((id, k) => (
                    <span key={id} className="absolute" style={{ left: k * cw * 0.55, rotate: `${(k - (ids.length - 1) / 2) * 9 - (ids.length === 1 ? 4 : 0)}deg`, zIndex: k }}>
                      <PlayerCard player={players.get(id)} width={cw} foot={null} />
                    </span>
                  ))}
                </span>
                <span className={cx('relative flex min-w-0 flex-col gap-1.5', tall ? 'items-start' : 'items-center')} style={tall ? undefined : { width: size, left: -lean * 0.36 }}>
                  <span className="display leading-[1.02] break-words" style={{ fontSize: fs }}>
                    {names.map((x, k) => (
                      <span key={ids[k]} className="block">
                        <Letters text={k ? `& ${x}` : x} color={`color-mix(in oklab, ${color(ids, k)} 58%, white)`} delay={180 + i * STEP + k * 120} step={26} />
                      </span>
                    ))}
                  </span>
                  <span className="kick-sub">
                    <span className="whitespace-nowrap">{rated[i] === null ? 'erste Partie' : `${records[i] ? `${recordText(records[i])} · ` : ''}Elo ${fmtElo(rated[i]!)}`}</span>
                    {dealer !== undefined && ids.includes(dealer) && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="dealer h-6 w-6">G</span>
                        {ids.length > 1 ? `${players.get(dealer)?.name ?? '?'} gibt` : 'gibt zuerst'}
                      </span>
                    )}
                  </span>
                </span>
              </div>
            </div>
            {i > 0 && <i className="kick-edge" />}
          </section>
        );
      })}
      {n === 2 && (
        <span ref={vs} className="kick-vs" style={{ '--d': `${landed - 120}ms`, top: tall ? head + size : '50%', fontSize: tall ? w * 0.22 : Math.min(w * 0.09, h * 0.22) } as CSSProperties} aria-hidden="true">
          <Letters text="VS" color="#aebbd6" delay={landed - 60} step={70} className="display leading-none" />
        </span>
      )}
      <span className="kick-title">
        <GameTile type={game.type} size={24} />
        {title}
      </span>
    </div>
  );
}
