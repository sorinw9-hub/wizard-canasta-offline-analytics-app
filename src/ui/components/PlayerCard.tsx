/** Spieler als Sammelkarte: Farbe und Rosette der Person, Kürzel als Kartenindex, Liga-Wappen. */
import type { ReactNode } from 'react';
import { leagueOf, leagueProgress, type League } from '../../analytics/league';
import type { Player } from '../../domain/types';
import { textPx } from '../charts/core';
import { useTilt } from '../motion';
import { Foil, LEAGUE_COLOR, LeagueCrest, Rosette, STAR, SUIT } from './art';
import { cx, fmtElo, InfoTip } from './ui';

/** Weg zur nächsten Liga */
export function LeagueBar({ elo, start, info }: { elo: number; start: number; info?: boolean }) {
  const p = leagueProgress(elo, start);
  const [, mid] = LEAGUE_COLOR[p.league.id];
  const [nh, nm] = LEAGUE_COLOR[(p.next ?? p.league).id];
  return (
    <div className="flex items-center gap-2.5">
      <LeagueCrest league={p.league} size={36} title={false} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex justify-between gap-2 text-xs">
          <span className="flex items-center gap-1 font-semibold text-ink">
            {p.league.name}
            {info && <InfoTip k="league" />}
          </span>
          <span className="truncate text-muted tnum">{p.next ? `noch ${p.missing} bis ${p.next.name}` : 'höchste Liga'}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-black/30">
          <div className="bar-grow h-full rounded-full transition-[width] duration-700 ease-soft" style={{ width: `${Math.max(4, p.share * 100)}%`, background: `linear-gradient(90deg, ${mid}, ${p.next ? nm : nh})` }} />
        </div>
      </div>
      {p.next && <LeagueCrest league={p.next} size={28} title={false} className="opacity-50 grayscale-[0.35]" />}
    </div>
  );
}

/** Metallrand in den Farben der Liga; ohne Liga ein heller Rand */
function Rim({ league, u }: { league: League | null; u: number }) {
  const [hi, mid, lo] = league ? LEAGUE_COLOR[league.id] : ['#ffffff', '#ffffff99', '#ffffff40'];
  return <span className="rim" style={{ padding: Math.max(1.4, 2.1 * u), backgroundImage: `conic-gradient(from 215deg, ${mid}, ${hi} 9%, ${lo} 24%, ${mid} 38%, ${hi} 52%, ${lo} 68%, ${mid} 82%, ${hi} 91%, ${mid})` }} aria-hidden="true" />;
}

/** funkelnde Sterne auf den Karten der höchsten Ligen: x, y in Prozent, Größe */
const GLINTS = [
  [18, 30, 9],
  [82, 38, 7],
  [30, 66, 6],
  [73, 70, 10],
  [55, 19, 6],
] as const;

/** Kartenfläche in Spielerfarbe mit Gravur und Folie; Größe bestimmt der Inhalt oder `style`. */
export function CardFace({ color, id, children, className, style, tilt, pattern = 0.24, league, live }: { color: string; id: string; children?: ReactNode; className?: string; style?: React.CSSProperties; tilt?: boolean; pattern?: number; league?: League['id']; /** Folie wandert von selbst */ live?: boolean }) {
  const ref = useTilt<HTMLDivElement>(tilt ? 12 : 0);
  return (
    <div ref={tilt ? ref : undefined} className={cx('face relative', tilt && 'face-tilt', className)} style={style}>
      {/* Der Druck liegt in einer eigenen Ebene, damit Folie und Licht nur ihn einfärben und die Schrift scharf bleibt */}
      <span
        className="face-print"
        aria-hidden="true"
        style={{ background: `radial-gradient(130% 90% at 18% 0%, color-mix(in oklab, ${color} 80%, white), transparent 58%), linear-gradient(165deg, ${color}, color-mix(in oklab, ${color} 48%, #05060c) 92%)` }}
      >
        <Rosette id={id} className="top-1/2 left-1/2 aspect-square w-[165%] -translate-x-1/2 -translate-y-1/2" style={{ opacity: pattern }} />
        <Foil id={id} league={league} live={live} />
        {/* Lackglanz oben, wie bei einer beschichteten Karte */}
        <span className="face-gloss" />
      </span>
      {children}
      {tilt && <span className="face-sheen" aria-hidden="true" />}
    </div>
  );
}

export function PlayerCard({
  player,
  width,
  corner,
  elo,
  start = 1500,
  provisional,
  foot,
  tilt,
  live,
  className,
}: {
  player: Pick<Player, 'id' | 'name' | 'initials' | 'color'> | undefined;
  /** Breite in px; alles andere richtet sich danach */
  width: number;
  /** Kartenindex oben links (z. B. Platz), sonst das Kürzel */
  corner?: ReactNode;
  elo?: number;
  start?: number;
  provisional?: boolean;
  /** Zeile unter dem Namen; ohne Angabe steht dort die Elo, `null` lässt sie weg */
  foot?: ReactNode;
  tilt?: boolean;
  /** Folie schillert von selbst (nur für wenige große Karten) */
  live?: boolean;
  className?: string;
}) {
  const color = player?.color ?? '#64748B';
  const ini = player?.initials ?? '?';
  const league: League | null = elo === undefined ? null : leagueOf(elo, start);
  const u = width / 100;
  // Breite Kürzel (MW, OPA) werden kleiner, damit sie nie an den Rahmen stoßen
  const narrow = ini.length > 2;
  const iniSize = Math.min(narrow ? 34 : 43, 74 / (textPx(ini, 1) * (narrow ? 0.95 : 1.2)));
  return (
    <CardFace color={color} id={player?.id ?? '?'} tilt={tilt} live={live} league={league?.id} className={className} style={{ width, height: width * 1.4, borderRadius: width * 0.105 }}>
      <span className="pointer-events-none absolute border border-white/28" style={{ inset: 5.4 * u, borderRadius: width * 0.066 }} aria-hidden="true" />
      <Rim league={league} u={u} />
      {corner !== undefined && (
        <span className="face-pop display absolute text-white" style={{ left: 10 * u, top: 9 * u, fontSize: 19 * u, textShadow: '0 1px 3px rgb(0 0 0 / 0.4)' }}>
          {corner}
        </span>
      )}
      {league && (
        <span className="face-pop crest-spot absolute" style={{ right: 6.5 * u, top: 7 * u, opacity: provisional ? 0.85 : 1 }}>
          <LeagueCrest league={league} size={28 * u} />
        </span>
      )}
      {league && (league.id === 'diamant' || league.id === 'legende') && (
        <span aria-hidden="true">
          {GLINTS.map(([x, y, sz], i) => (
            <svg key={i} viewBox="0 0 24 24" className="glint" style={{ left: `${x}%`, top: `${y}%`, width: sz * u, height: sz * u, animationDelay: `${i * 640}ms` }} fill="#fff">
              <path d={STAR} />
            </svg>
          ))}
        </span>
      )}
      {/* Kürzel geprägt: dunkler Schatten darunter, darüber der helle Verlauf */}
      <span className="face-pop absolute inset-x-0" aria-hidden="true" style={{ top: (45 + (43 - iniSize) * 0.45) * u }}>
        {[0, 1].map((k) => (
          <span
            key={k}
            className={cx('display block text-center', k ? 'emboss absolute inset-0' : 'text-white')}
            style={{ fontSize: iniSize * u, fontWeight: 900, fontStretch: narrow ? '92%' : '120%', letterSpacing: '-0.05em', ...(k ? { backgroundImage: `linear-gradient(178deg, #fff 38%, color-mix(in oklab, ${color} 34%, #fff) 82%)` } : { textShadow: `0 ${Math.max(1, 1.1 * u)}px 0 color-mix(in oklab, ${color} 55%, #000), 0 ${2.6 * u}px ${9 * u}px rgb(0 0 0 / 0.42)` }) }}
          >
            {ini}
          </span>
        ))}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex flex-col items-center rounded-b-[inherit] text-center text-white" style={{ padding: `${16 * u}px ${8 * u}px ${10.5 * u}px`, background: 'linear-gradient(to top, rgb(0 0 0 / 0.55), transparent)' }}>
        <span className="w-full truncate font-bold" style={{ fontSize: Math.max(12.5, 12.5 * u), lineHeight: 1.2 }}>
          {player?.name ?? '?'}
        </span>
        {foot !== undefined ? foot : elo !== undefined && <span className="num opacity-90" style={{ fontSize: Math.max(12, 11.5 * u), lineHeight: 1.25 }}>{fmtElo(elo)}</span>}
      </span>
    </CardFace>
  );
}

/* -------------------------------------------------- Rückseite und Wenden */

/** Rückseite einer Karte in den Farben des Spiels */
export function CardBack({ type, width, className }: { type: 'wizard' | 'canasta'; width: number; className?: string }) {
  const wiz = type === 'wizard';
  const u = width / 100;
  return (
    <div
      className={cx('face relative h-full w-full', className)}
      style={{ borderRadius: width * 0.105 }}
    >
      <span
        className="face-print"
        aria-hidden="true"
        style={{ background: wiz ? 'radial-gradient(120% 80% at 20% 0%, #8f7bff, transparent 60%), linear-gradient(160deg, #4a2fc0, #2a1670 60%, #571d86)' : 'radial-gradient(120% 80% at 20% 0%, #45d5e8, transparent 60%), linear-gradient(160deg, #0c7f8f, #07414e 60%, #0f6b52)' }}
      >
        <Rosette id={wiz ? 'wizard' : 'canasta'} className="top-1/2 left-1/2 aspect-square w-[165%] -translate-x-1/2 -translate-y-1/2" style={{ opacity: 0.34 }} />
        <Foil id={wiz ? 'wizard' : 'canasta'} league={wiz ? 'legende' : 'platin'} live />
      </span>
      <span className="pointer-events-none absolute border border-white/35" style={{ inset: 4.5 * u, borderRadius: width * 0.075 }} aria-hidden="true" />
      <span className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/30" style={{ width: 40 * u, height: 40 * u, boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.4)' }}>
        <svg width={24 * u} height={24 * u} viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d={wiz ? STAR : SUIT.heart} />
        </svg>
      </span>
    </div>
  );
}

/** Karte, die sich umdreht: `up` zeigt die Vorderseite */
export function FlipCard({ up, width, back, children, delay = 0, className }: { up: boolean; width: number; back: ReactNode; children: ReactNode; delay?: number; className?: string }) {
  return (
    <div className={cx('flip', up && 'flip-up', className)} style={{ width, height: width * 1.4, '--d': `${delay}ms` } as React.CSSProperties}>
      <div className="flip-lift">
        <div className="flip-in">
          <div className="flip-side flip-back">{back}</div>
          <div className="flip-side" aria-hidden={!up}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
