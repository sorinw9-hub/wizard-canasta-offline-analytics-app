/** Zeichnungen der App: Logo, Titelbilder der Spiele, Kartenfarben, Liga-Wappen, Kartenrücken. Alles gezeichnet, nichts geladen. */
import { useId, useMemo, useState } from 'react';
import type { League } from '../../analytics/league';
import { useParallax } from '../motion';
import type { Metal } from '../solid';
import { CREST_PIC, CROWN_PIC, MEDAL_PIC, WIZ_PIC, type WizPic } from './sprites';
import { cx } from './ui';
import { WIZ_SIGN, type WizSign } from './wizsigns';

/* ------------------------------------------------------ Kartenfarben */

export const SUIT = {
  heart: 'M12 21.2C4.9 15.6 2.3 12.1 2.3 8.3 2.3 5.4 4.5 3.4 7.1 3.4c2 0 3.8 1.1 4.9 3 1.1-1.9 2.9-3 4.9-3 2.6 0 4.8 2 4.8 4.9 0 3.8-2.6 7.3-9.7 12.9Z',
  diamond: 'M12 1.8c2.2 3.9 4.9 7.2 8.2 10.2-3.3 3-6 6.3-8.2 10.2C9.8 18.3 7.1 15 3.8 12 7.1 9 9.8 5.7 12 1.8Z',
  spade: 'M12 1.9C9 6.4 2.8 9.4 2.8 14.2c0 2.8 2.2 4.7 4.7 4.7 1.4 0 2.6-.6 3.5-1.6-.2 2-1 3.6-2.6 4.8h7.2c-1.6-1.2-2.4-2.8-2.6-4.8.9 1 2.1 1.6 3.5 1.6 2.5 0 4.7-1.9 4.7-4.7C21.2 9.4 15 6.4 12 1.9Z',
  club: 'M12 2a4.5 4.5 0 0 0-3.7 7.1 4.6 4.6 0 1 0 2.6 8.3c-.2 1.9-1 3.4-2.4 4.7h7c-1.4-1.3-2.2-2.8-2.4-4.7a4.6 4.6 0 1 0 2.6-8.3A4.5 4.5 0 0 0 12 2Z',
} as const;
export type Suit = keyof typeof SUIT;
/** vierzackiger Stern im 24er-Raster */
export const STAR = 'M12 1.5c1.1 6 3.4 8.6 10.5 10.5C15.4 13.9 13.1 16.5 12 22.5 10.9 16.5 8.6 13.9 1.5 12 8.6 10.1 10.9 7.5 12 1.5Z';
/** Zeichen für Wizard, das keine Herzen und Piks kennt: Zauberhut, Narrenkappe, Mond */
const HAT = 'M13.6 2.2c.7-.4 1.600.2 1.400 1.100L14.300 6.700 19 16.800H5.800ZM2.800 19c2.100-1.300 5.400-2 9.200-2s7.100.7 9.200 2c.9.600.500 1.900-.600 2-5.700.6-11.500.6-17.200 0-1.100-.100-1.500-1.400-.600-2Z';
const CAP = 'M12 3.200c2.600 1.900 4.200 4.700 4.700 8.100 1-1.300 2.200-1.900 3.400-1.500 1.600.500 2 2.900 1.200 6a1.700 1.700 0 1 1-1.700-.500c.300-1.600 0-2.500-.600-2.500-.900 0-1.800 1.800-2.300 4.600H7.300C6.800 14.600 5.900 12.800 5 12.800c-.600 0-.900.900-.600 2.500a1.700 1.700 0 1 1-1.700.5c-.8-3.100-.400-5.500 1.200-6 1.200-.400 2.400.200 3.400 1.500.500-3.400 2.100-6.200 4.700-8.100ZM7.200 18.700h9.600v2.300H7.200Z';
const MOON = 'M15.800 2.300A10 10 0 1 0 21.700 15.600 8.200 8.200 0 1 1 15.800 2.300Z';

/* --------------------------------------------------------------- Logo */

export function Logo({ size = 40, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={cx('shrink-0', className)}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#53e4f5" />
          <stop offset="1" stopColor="#12a88a" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a294ff" />
          <stop offset="0.5" stopColor="#6d50f6" />
          <stop offset="1" stopColor="#b041f0" />
        </linearGradient>
      </defs>
      <g className="logo-back">
        <rect x="9" y="12" width="30" height="42" rx="7.5" fill={`url(#${id}a)`} transform="rotate(-13 24 33)" />
      </g>
      <g className="logo-front">
        <rect x="24" y="9" width="32" height="44" rx="8" fill={`url(#${id}b)`} stroke="var(--color-panel)" strokeWidth="2.5" transform="rotate(8 40 31)" />
        <path d={STAR} fill="#fff" transform="translate(28.5 19.5) scale(0.96)" />
      </g>
    </svg>
  );
}

/* --------------------------------------------------------- Titelbilder */

/**
 * Titelbilder bestehen aus Ebenen (Himmel, Ringe, Schein, Karten, Sterne). Jede ist ein eigenes Element, damit sie sich ohne
 * Neuzeichnen drehen und beim Scrollen oder Zeigen verschieden weit verschieben: Das gibt Tiefe. Gezeichnet wird im Raster 420 × 240,
 * `--s` ist die Länge einer Einheit.
 */
const at420 = (x: number, y: number) => ({ left: `calc(${x} * var(--s))`, top: `calc(${y} * var(--s))` });

const Pip = ({ d, x, y, s, fill, opacity }: { d: string; x: number; y: number; s: number; fill: string; opacity?: number }) => <path d={d} fill={fill} opacity={opacity} transform={`translate(${x - 12 * s} ${y - 12 * s}) scale(${s})`} />;

function FanCard({ i, n, wiz, className, children }: { i: number; n: number; wiz?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cx('fan', wiz && 'fan-wiz')} style={{ '--i': i - (n - 1) / 2, '--k': i } as React.CSSProperties}>
      <span className={cx('fan-card', className)}>
        <svg viewBox={wiz ? '0 0 100 155' : '0 0 86 160'} className="absolute inset-0 h-full w-full">
          {children}
        </svg>
        <span className="face-gloss" style={{ opacity: wiz ? 0.3 : 0.5 }} />
      </span>
    </span>
  );
}

function Face({ rank, d, fill }: { rank: string; d: string; fill: string }) {
  return (
    <>
      <rect x={4.5} y={4.5} width={77} height={151} rx={6.5} fill="none" stroke={fill} strokeOpacity={0.22} strokeWidth={0.9} />
      <text x={13} y={26} fontSize={19} fontWeight={800} fill={fill} textAnchor="middle">
        {rank}
      </text>
      <Pip d={d} x={13} y={37} s={0.5} fill={fill} />
      <Pip d={d} x={47} y={72} s={2.15} fill={fill} />
      <g transform="rotate(180 43 80)">
        <text x={13} y={26} fontSize={19} fontWeight={800} fill={fill} textAnchor="middle">
          {rank}
        </text>
        <Pip d={d} x={13} y={37} s={0.5} fill={fill} />
      </g>
    </>
  );
}

const WIZ_COLORS = ['blue', 'red', 'yellow', 'green'] as const;
/** Tinte der Eckzeichen je Karte: Fläche und Umriss. Zauberer und Narren sind weiß, Zahlen tragen ihre Farbe. */
const WIZ_INK: Record<WizPic, readonly [string, string]> = { W: ['#fff', '#0d080b'], N: ['#fff', '#0d080b'], blue: ['#a9c6f7', '#153f86'], red: ['#ff8c7d', '#96101a'], yellow: ['#ffe894', '#94600a'], green: ['#9be8ab', '#0a6b35'] };

/** Zeichen einer Ecke, mittig um x = 15: W, Narrenkappe oder Zahl mit dem Zeichen der Farbe darunter */
function cornerSigns(pic: WizPic, rank: string): { sign: WizSign; x: number; y: number; s: number }[] {
  if (pic === 'W' || pic === 'N') {
    const s = pic === 'W' ? 0.168 : 0.186;
    return [{ sign: pic, x: 15.6 - (WIZ_SIGN[pic][0] * s) / 2, y: 6.6, s }];
  }
  const s = 0.18;
  const digits = [...rank] as WizSign[];
  const w = digits.reduce((sum, c) => sum + WIZ_SIGN[c][0], -3 * (digits.length - 1)) * s;
  // 6 und 9 tragen einen Punkt, der beim Ausrichten nicht mitzählt
  const body = rank === '6' || rank === '9' ? 69 * s : w;
  let x = Math.max(4.6, 14.5 - body / 2);
  const row = digits.map((sign) => {
    const at = { sign, x, y: 7.2, s };
    x += (WIZ_SIGN[sign][0] - 3) * s;
    return at;
  });
  return [...row, { sign: pic, x: Math.max(4.6, 14.5 - body / 2) + body / 2 - (WIZ_SIGN[pic][0] * 0.125) / 2, y: 30, s: 0.125 }];
}

/** Die vier Ecken einer Karte: oben rechts dasselbe noch einmal, unten steht alles auf dem Kopf */
const CORNERS = ['', 'translate(70.5 0)', 'rotate(180 50 77.5)', 'translate(-70.5 0) rotate(180 50 77.5)'];

/** Vorderseite einer Wizard-Karte ohne das Bild: die Eckzeichen mit Umriss und dunklem Schein */
export function WizFace({ pic, rank }: { pic: WizPic; rank: string }) {
  const id = useId();
  const [fill, line] = WIZ_INK[pic];
  const signs = cornerSigns(pic, rank);
  const layer = (key: string, props: React.SVGProps<SVGGElement>) => (
    <g key={key} {...props}>
      {signs.map((_, i) => (
        <use key={i} href={`#${id}${i}`} />
      ))}
    </g>
  );
  return (
    <>
      <defs>
        {signs.map((c, i) => (
          <path key={i} id={`${id}${i}`} d={WIZ_SIGN[c.sign][1]} transform={`translate(${c.x.toFixed(2)} ${c.y}) scale(${c.s})`} fillRule="evenodd" />
        ))}
        <g id={`${id}c`} strokeLinejoin="round">
          {layer('far', { stroke: '#000', strokeOpacity: 0.3, strokeWidth: 44 })}
          {layer('near', { stroke: '#000', strokeOpacity: 0.5, strokeWidth: 30 })}
          {layer('line', { stroke: line, strokeWidth: 17 })}
          {layer('fill', { fill })}
        </g>
      </defs>
      {CORNERS.map((t, i) => (
        <use key={i} href={`#${id}c`} transform={t || undefined} />
      ))}
    </>
  );
}

/** Zeichen einer Wizard-Farbe, wie es auf den Karten unter der Zahl steht */
export function ColorSign({ color, h, className }: { color: (typeof WIZ_COLORS)[number]; h: number; className?: string }) {
  const [w, d] = WIZ_SIGN[color];
  return (
    <svg viewBox={`0 0 ${w} 100`} width={Math.round(w * h) / 100} height={h} fill="currentColor" aria-hidden="true" className={className}>
      <path d={d} fillRule="evenodd" />
    </svg>
  );
}

/** Eine Hand Wizard: Narr, aus jeder Farbe eine Zahl von 1 bis 13, obenauf der Zauberer */
function dealHand(): [WizPic, string][] {
  const colors: WizPic[] = [...WIZ_COLORS];
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [colors[i], colors[j]] = [colors[j]!, colors[i]!];
  }
  const ranks = Array.from({ length: 13 }, (_, i) => i + 1);
  return [['N', ''], ...colors.map<[WizPic, string]>((c) => [c, String(ranks.splice(Math.floor(Math.random() * ranks.length), 1)[0])]), ['W', '']];
}

/** Fächer aus Wizard-Karten; jedes Mal wird neu ausgeteilt */
function WizardFan() {
  const [hand] = useState(dealHand);
  return hand.map(([pic, rank], i) => (
    <FanCard key={pic} wiz i={i} n={hand.length} className={printClass(`wiz-${pic}`, WIZ_PIC[pic], 'background')}>
      <WizFace pic={pic} rank={rank} />
    </FanCard>
  ));
}

/** Joker: Narrenkappe mit Schellen */
function JokerFace() {
  return (
    <>
      <rect x={5} y={5} width={76} height={150} rx={7} fill="none" stroke="#d9a520" strokeWidth={1.5} />
      {'JOKER'.split('').map((c, i) => (
        <text key={i} x={13.500} y={21 + i * 11.500} fontSize={10.500} fontWeight={800} fill="#1b2430" textAnchor="middle">
          {c}
        </text>
      ))}
      <g transform="translate(5 8)">
        <path d="M41 74C33 52 24 45 12 52c-4 2.500-6 7-6 12 8-6 17-1 21 16Z" fill="#d93544" />
        <path d="M41 74C49 52 58 45 68 52c4 2.500 5 7 5 12-8-6-16-1-20 16Z" fill="#1597a8" />
        <path d="M27 80C27 58 32 40 41 28c9 12 13 30 12 52-8 4-18 4-26 0Z" fill="#eab830" />
        <path d="M41 28c9 12 13 30 12 52-3.500 1.800-7.500 2.700-12 2.800Z" fill="#c98f12" opacity={0.55} />
        <path d="M24 77c10 6 23 6 33 0l1.500 7.500c-11 6.500-25 6.500-36 0Z" fill="#1b2430" />
        {[
          [6, 66],
          [73, 66],
          [41, 26],
        ].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={4.800} fill="#f6d06a" stroke="#a8770e" strokeWidth={0.900} />
            <path d={`M${x! - 2.6} ${y! + 1}h5.200`} stroke="#8a5f0a" strokeWidth={1} />
          </g>
        ))}
        <Pip d={STAR} x={40.500} y={112} s={1.500} fill="#e0a91c" />
        <Pip d={STAR} x={40.500} y={112} s={0.700} fill="#fff3cf" />
      </g>
    </>
  );
}

const CAN_FAN = ['spade', 'heart', 'club', 'diamond', 'spade', 'heart'] as const;
export type CoverType = 'wizard' | 'canasta' | 'cross';
/** Funkelnde Zeichen am Himmel: Form, Lage im 420 × 240 Raster, Größe */
const MARKS: Record<CoverType, readonly (readonly [string, number, number, number])[]> = {
  wizard: [
    [STAR, 168, 42, 15],
    [STAR, 206, 196, 10],
    [STAR, 392, 34, 17],
    [STAR, 128, 128, 8],
    [STAR, 236, 26, 9],
    [STAR, 402, 206, 12],
  ],
  canasta: [
    [SUIT.heart, 150, 54, 17],
    [SUIT.spade, 196, 30, 12],
    [SUIT.club, 122, 118, 12],
    [SUIT.diamond, 394, 34, 15],
  ],
  cross: [
    [STAR, 168, 42, 14],
    [SUIT.heart, 206, 194, 13],
    [STAR, 392, 34, 16],
    [SUIT.spade, 134, 122, 12],
    [SUIT.diamond, 238, 24, 11],
    [SUIT.club, 402, 204, 13],
  ],
};

/**
 * Titelbild eines Spiels: füllt seinen Kasten, das Motiv sitzt rechts. Ohne `cards` klappt der Fächer zu und taucht ab.
 * `bare` lässt den Fächer ganz weg: Himmel, Ringe und Licht als Hintergrund für Kopfbereiche, Mitte per --fx (Abstand vom rechten Rand).
 */
export function Cover({ type, className, cards = true, bare = false, style }: { type: CoverType; className?: string; cards?: boolean; bare?: boolean; style?: React.CSSProperties }) {
  const wiz = type !== 'canasta';
  const ref = useParallax<HTMLSpanElement>('.cover-host');
  return (
    <span ref={ref} aria-hidden="true" className={cx('cover', `cover-${type}`, bare && 'cover-bare', className)} data-cards={cards || bare ? undefined : 'off'} style={style}>
      <span className="cover-stage">
        <span className="cover-par" style={{ '--par': 30 } as React.CSSProperties}>
          {wiz ? <Astrolabe signs={type === 'wizard' ? [HAT, MOON, CAP, HAT, MOON, CAP, HAT, CAP] : SUITS} /> : <Rays />}
        </span>
        <span className="cover-par" style={{ '--par': 16 } as React.CSSProperties}>
          <span className="cover-glow" style={at420(306, 116)} />
        </span>
        <span className="cover-par" style={{ '--par': 46 } as React.CSSProperties}>
          {MARKS[type].filter(([, x]) => !bare || x > 150).map(([d, x, y, r], i) => (
            <svg key={i} viewBox="0 0 24 24" className="twinkle" data-far={x < 240 || undefined} style={{ ...at420(x, y), width: `calc(${r} * var(--s))`, '--k': i } as React.CSSProperties} fill="#fff">
              <path d={d} />
            </svg>
          ))}
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} className="cover-dust" style={{ ...at420(196 + ((i * 83) % 210), 214 - ((i * 47) % 70)), '--k': i } as React.CSSProperties} />
          ))}
        </span>
        {!bare && (
          <span className="cover-par" style={{ '--par': -9 } as React.CSSProperties}>
            <span className="cover-fan">
              {wiz ? (
                <WizardFan />
              ) : (
                <>
                  {CAN_FAN.map((su, i) => (
                    <FanCard key={i} i={i} n={7}>
                      <Face rank="K" d={SUIT[su]} fill={su === 'heart' || su === 'diamond' ? '#d93544' : '#1b2430'} />
                    </FanCard>
                  ))}
                  <FanCard i={6} n={7}>
                    <JokerFace />
                  </FanCard>
                </>
              )}
            </span>
          </span>
        )}
      </span>
      <span className="cover-shade" />
    </span>
  );
}

const SUITS = [SUIT.spade, SUIT.club, SUIT.heart, SUIT.club, SUIT.diamond, SUIT.spade, SUIT.diamond, SUIT.heart];
/** Zwei Ringe mit Gradstrichen und Sternzeichen, die sich gegeneinander drehen. `signs`: die acht Zeichen zwischen den vier Sternen */
function Astrolabe({ signs }: { signs: readonly string[] }) {
  const ring = (n: number, r0: number, r1: number, major: number, len: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const r = i % major === 0 ? r1 + len : r1;
      return `M${(306 + Math.cos(a) * r0).toFixed(1)} ${(116 + Math.sin(a) * r0).toFixed(1)}L${(306 + Math.cos(a) * r).toFixed(1)} ${(116 + Math.sin(a) * r).toFixed(1)}`;
    }).join('');
  return (
    <>
      <svg viewBox="0 0 420 240" className="cover-spin">
        <g fill="none" stroke="#fff" strokeOpacity={0.34} strokeWidth={1}>
          <circle cx={306} cy={116} r={122} />
          <circle cx={306} cy={116} r={146} strokeOpacity={0.2} />
          <path d={ring(72, 122, 126, 6, 5)} />
        </g>
        {Array.from({ length: 12 }, (_, i) => {
          const a = ((i + 0.5) / 12) * Math.PI * 2;
          const d = i % 3 === 0 ? STAR : signs[i - Math.floor(i / 3) - 1]!;
          return <Pip key={i} d={d} x={306 + Math.cos(a) * 136} y={116 + Math.sin(a) * 136} s={i % 3 === 0 ? 0.42 : 0.34} fill="#fff" opacity={0.5} />;
        })}
      </svg>
      <svg viewBox="0 0 420 240" className="cover-spin cover-back">
        <g fill="none" stroke="#fff" strokeWidth={1}>
          <circle cx={306} cy={116} r={98} strokeDasharray="2 7" strokeOpacity={0.45} />
          <circle cx={306} cy={116} r={172} strokeOpacity={0.16} />
          <path d={ring(36, 172, 177, 3, 5)} strokeOpacity={0.24} />
          <path d="M306 18 390.900 165H221.100ZM306 214 221.100 67H390.900Z" strokeOpacity={0.16} />
        </g>
      </svg>
    </>
  );
}

/** Strahlen und Bögen im Art-déco-Stil; die Strahlen wandern langsam */
function Rays() {
  const N = 44;
  const rays = Array.from({ length: N }, (_, i) => {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 0.5) / N) * Math.PI * 2;
    const p = (a: number, r: number) => `${(306 + Math.cos(a) * r).toFixed(1)} ${(250 + Math.sin(a) * r).toFixed(1)}`;
    return `M${p(a0, 96)}L${p(a0, 430)}L${p(a1, 430)}L${p(a1, 96)}Z`;
  }).join('');
  const id = useId();
  return (
    <>
      <svg viewBox="0 0 420 240" className="cover-spin cover-rays">
        <defs>
          <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={306} cy={250} r={430}>
            <stop offset="0.2" stopColor="#fff" stopOpacity={0.17} />
            <stop offset="0.6" stopColor="#fff" stopOpacity={0.09} />
            <stop offset="1" stopColor="#fff" stopOpacity={0} />
          </radialGradient>
        </defs>
        <path d={rays} fill={`url(#${id})`} />
      </svg>
      <svg viewBox="0 0 420 240" className="cover-layer">
        <g fill="none" stroke="#fff" strokeOpacity={0.26}>
          {[126, 150, 156, 196, 202].map((r) => (
            <circle key={r} cx={306} cy={250} r={r} />
          ))}
        </g>
      </svg>
    </>
  );
}

/* -------------------------------------------------------- Liga-Wappen */

export const LEAGUE_COLOR: Record<League['id'], [string, string, string]> = {
  // hell, Grundton, dunkel
  bronze: ['#ffc79a', '#cf8250', '#7a4224'],
  silber: ['#ffffff', '#b9c4d6', '#66728a'],
  gold: ['#fff3bd', '#f2c14b', '#9a6a10'],
  platin: ['#e3fffb', '#6fdccf', '#1d7c78'],
  diamant: ['#eaf3ff', '#76a9ff', '#2c55c9'],
  legende: ['#ffe6fb', '#ff6fd0', '#8b2bd8'],
};

/** Vorgerendertes 3D-Bild aus `sprites.ts` */
function Pic({ src, w, h = w, alt = '', className }: { src: string; w: number; h?: number; alt?: string; className?: string }) {
  return <img src={src} alt={alt} aria-hidden={alt ? undefined : true} draggable={false} decoding="sync" className={cx('pointer-events-none max-w-none shrink-0 select-none', className)} style={{ width: w, height: h }} />;
}

/** Geschliffener Stein in einer Fassung; mit jeder Liga kommt etwas dazu (Schwingen, Krone, schwebende Steine). */
export function LeagueCrest({ league, size = 28, className, title = true }: { league: League; size?: number; className?: string; title?: boolean }) {
  return <Pic src={CREST_PIC[league.id]} w={size} alt={title ? `Liga ${league.name}` : ''} className={className} />;
}

/* ------------------------------------------------------- Kartenrücken */

const backs = new Map<string, HTMLCanvasElement | null>();
const backUrls = new Map<string, string>();
/** Kleiner, stabiler Zufall aus der Spieler-ID */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Rosette aus verflochtenen Wellenlinien, wie auf Kartenrücken und Banknoten. Jede Person bekommt ein eigenes Muster.
 * Weiß auf durchsichtig; wird je Muster nur einmal gezeichnet.
 */
export function rosetteCanvas(id: string): HTMLCanvasElement | null {
  const hit = backs.get(id);
  if (hit !== undefined) return hit;
  if (typeof document === 'undefined') return null;
  const s = seedOf(id);
  const N = 720;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.translate(N / 2, N / 2);
  g.rotate(((s >>> 3) % 60) / 60);
  const rings = [
    { r: 0.42, a: 0.06, n: 16 + (s % 9) * 2, k: 6 },
    { r: 0.31, a: 0.075, n: 9 + ((s >>> 5) % 7), k: 8 },
    { r: 0.185, a: 0.07, n: 6 + ((s >>> 9) % 6), k: 7 },
    { r: 0.082, a: 0.05, n: 3 + ((s >>> 13) % 5), k: 6 },
  ];
  g.lineWidth = 1.35;
  for (const [ri, ring] of rings.entries())
    for (let k = 0; k < ring.k; k++) {
      g.beginPath();
      for (let i = 0; i <= 720; i++) {
        const t = (i / 720) * Math.PI * 2;
        const w = Math.cos(ring.n * t + (k / ring.k) * Math.PI * 2);
        const w2 = 0.35 * Math.cos(ring.n * 2 * t - (k / ring.k) * Math.PI * 2);
        const r = N * (ring.r + ring.a * (w + w2) * 0.74);
        const x = Math.cos(t) * r;
        const y = Math.sin(t) * r;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.strokeStyle = `rgba(255,255,255,${0.62 - ri * 0.05})`;
      g.stroke();
    }
  g.lineWidth = 2;
  for (const r of [0.492, 0.25]) {
    g.beginPath();
    g.arc(0, 0, N * r, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.stroke();
  }
  backs.set(id, cv);
  return cv;
}

/** Rosette als Bild-URL für Hintergründe */
function rosette(id: string): string {
  let url = backUrls.get(id);
  if (url === undefined) {
    url = rosetteCanvas(id)?.toDataURL('image/png') ?? '';
    if (typeof document !== 'undefined') backUrls.set(id, url);
  }
  return url;
}

let sheet: HTMLStyleElement | undefined;
const prints = new Map<string, string>();
/**
 * Klasse, die ein erzeugtes Bild als Hintergrund oder Maske setzt. Das Bild steht damit einmal im Stilblatt statt an jedem
 * Element: Safari liest den langen Bildtext sonst bei jeder Karte und jeder Zeile neu, das waren bis zu 160 ms je Seitenwechsel.
 */
export function printClass(name: string, url: string, as: 'background' | 'mask'): string {
  if (!url || typeof document === 'undefined') return '';
  const key = `${as}:${name}`;
  let cls = prints.get(key);
  if (!cls) {
    cls = `print-${prints.size}`;
    prints.set(key, cls);
    if (!sheet) document.head.append((sheet = document.createElement('style')));
    const css = as === 'mask' ? `-webkit-mask-image:url(${url});mask-image:url(${url})` : `background-image:url(${url})`;
    sheet.sheet?.insertRule(`.${cls}{${css}}`, sheet.sheet.cssRules.length);
  }
  return cls;
}

let felt: string | undefined;
/** Kachel mit feinen Fasern: gibt Filz und Leder eine Oberfläche */
export function feltTile(): string {
  if (felt !== undefined) return felt;
  felt = '';
  if (typeof document === 'undefined') return felt;
  const N = 192;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  if (!g) return felt;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.lineWidth = 0.9;
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const a = rnd() * Math.PI;
    const l = 1.5 + rnd() * 4;
    g.strokeStyle = rnd() > 0.5 ? `rgba(255,255,255,${(0.05 + rnd() * 0.13).toFixed(3)})` : `rgba(0,0,0,${(0.07 + rnd() * 0.2).toFixed(3)})`;
    // An den Rändern doppelt zeichnen, damit die Kachel nahtlos anschließt
    for (const [ox, oy] of [[0, 0], [x > N - 6 ? -N : N, 0], [0, y > N - 6 ? -N : N]] as const) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
      g.stroke();
    }
  }
  return (felt = cv.toDataURL('image/png'));
}

/**
 * Farbverlauf der Folie je Liga: Metall in den unteren, volles Farbenspiel in den oberen Ligen. Der Verlauf ist 3,6-mal so breit wie
 * die Karte; damit immer mehrere Farben zugleich zu sehen sind, wiederholt er sich in schmalen Bändern.
 */
const FOIL: Record<League['id'] | 'frei', readonly string[]> = {
  bronze: ['#7a3411', '#ff9d5c', '#ffe6c8', '#d8743a', '#7a3411'],
  silber: ['#4d5a78', '#c6d4ee', '#ffffff', '#8ea4cc', '#4d5a78'],
  gold: ['#8a4b00', '#ffb02e', '#fff6bd', '#ffd24a', '#ff8f3a', '#8a4b00'],
  platin: ['#0a7f86', '#37e0cf', '#f0fffb', '#6fc9ff', '#4f7dff', '#7df0b8', '#0a7f86'],
  diamant: ['#2b48d8', '#7ab6ff', '#e6fbff', '#c9a2ff', '#ff9ae6', '#6f8bff', '#2b48d8'],
  legende: ['#ff3f8e', '#ffb03c', '#fff27a', '#4dffa6', '#4bc4ff', '#a56bff', '#ff3f8e'],
  frei: ['#d84f9b', '#ffd98a', '#8dffd0', '#8fc4ff', '#b48dff', '#d84f9b'],
};
const foilImage = (id: League['id'] | 'frei'): string => {
  const c = FOIL[id];
  const step = 21 / (c.length - 1);
  return `repeating-linear-gradient(114deg, ${c.map((x, i) => `${x} ${(i * step).toFixed(2)}%`).join(', ')})`;
};
/** Wie stark die ganze Karte schillert: Je höher die Liga, desto mehr */
const HOLO: Record<League['id'] | 'frei', number> = { bronze: 0.16, silber: 0.2, gold: 0.24, platin: 0.32, diamant: 0.42, legende: 0.55, frei: 0.2 };

/** Hologramm-Folie auf den Gravurlinien einer Rosette: schillert beim Neigen, Tippen und Scrollen. `live` lässt sie von selbst wandern. */
export function Foil({ id, league, live, className }: { id: string; league?: League['id']; live?: boolean; className?: string }) {
  const url = useMemo(() => rosette(id), [id]);
  if (!url) return null;
  const bg = { backgroundImage: foilImage(league ?? 'frei') };
  return (
    <>
      <span aria-hidden="true" className={cx('holo', live && 'foil-live', className)} style={{ '--holo': HOLO[league ?? 'frei'] } as React.CSSProperties}>
        <i style={bg} />
      </span>
      <span aria-hidden="true" className={cx('foil', live && 'foil-live', printClass(id, url, 'mask'), className)}>
        <i style={bg} />
      </span>
    </>
  );
}

/** Muster schon einmal zeichnen, damit die Karte später sofort da ist */
export const warmRosette = (id: string): void => void rosette(id);

export function Rosette({ id, className, style }: { id: string; className?: string; style?: React.CSSProperties }) {
  const url = useMemo(() => rosette(id), [id]);
  if (!url) return null;
  return <span aria-hidden="true" className={cx('pointer-events-none absolute bg-contain bg-center bg-no-repeat', printClass(id, url, 'background'), className)} style={style} />;
}

/* ------------------------------------------------------------ Medaillen */

export type MedalTier = Metal;
/** Farbe des geprägten Zeichens */
const STRUCK: Record<MedalTier, string> = { gold: '#fff0b8', silber: '#ffffff', bronze: '#ffdfc8', aus: '#99a1b8' };
/** Seltenes glänzt golden, Häufiges bronzen */
export const medalTier = (rarity: number): MedalTier => (rarity <= 34 ? 'gold' : rarity <= 67 ? 'silber' : 'bronze');

/** Geprägte Medaille mit einem Zeichen in der Mitte */
export function Medal({ tier, size = 52, children, className }: { tier: MedalTier; size?: number; children: React.ReactNode; className?: string }) {
  const k = size / 52;
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size, color: STRUCK[tier] }}>
      <Pic src={MEDAL_PIC[tier]} w={size} className="absolute inset-0" />
      {/* erhaben: unten Schatten, oben eine helle Kante */}
      <span className="relative flex" style={{ transform: `scale(${k.toFixed(3)})`, filter: tier === 'aus' ? 'drop-shadow(0 1px 1px rgb(0 0 0 / 0.8))' : 'drop-shadow(0 1.2px 0.8px rgb(0 0 0 / 0.8)) drop-shadow(0 -0.6px 0 rgb(255 255 255 / 0.5))' }}>
        {children}
      </span>
    </span>
  );
}

/* --------------------------------------------------------- Spiel-Kachel */

/** Platz als Medaille (1 bis 3), danach als schlichte Zahl */
export function PlaceMedal({ place, size = 34, className }: { place: number; size?: number; className?: string }) {
  if (place > 3)
    return (
      <span className={cx('num inline-flex shrink-0 items-center justify-center rounded-full bg-black/25 text-muted', className)} style={{ width: size, height: size, fontSize: size * 0.42 }}>
        {place}
      </span>
    );
  return (
    <Medal tier={place === 1 ? 'gold' : place === 2 ? 'silber' : 'bronze'} size={size} className={className}>
      <span className="num text-[23px] leading-none">{place}</span>
    </Medal>
  );
}

/** quadratische Kachel eines Spiels: Hut für Wizard, Karten für Canasta */
export function GameTile({ type, size = 44, className }: { type: 'wizard' | 'canasta'; size?: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} className={cx('shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={type === 'wizard' ? '#8b7bff' : '#2ad3ea'} />
          <stop offset="1" stopColor={type === 'wizard' ? '#7a2fd6' : '#0d8a72'} />
        </linearGradient>
      </defs>
      <rect width={44} height={44} rx={13} fill={`url(#${id})`} />
      <rect x={0.75} y={0.75} width={42.5} height={42.5} rx={12.25} fill="none" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.5} />
      {type === 'wizard' ? (
        <g>
          <path d="M23.5 8.2c.9-.5 1.9.3 1.7 1.3l-.7 3.2 6.2 14.2H13.1z" fill="#fff" />
          <path d="M9.6 30.2c2.6-2.4 7-3.8 12.4-3.8s9.800 1.400 12.400 3.800c1 .9.3 2.300-1 2.400-7.500.8-15.300.8-22.800 0-1.300-.1-2-1.500-1-2.400z" fill="#fff" />
          <path d="M21.2 16.5l1 2.700 2.700 1-2.700 1-1 2.700-1-2.700-2.700-1 2.700-1z" fill="#6a38e0" />
        </g>
      ) : (
        <g>
          <rect x={10} y={12} width={14} height={20} rx={3} fill="#fff" fillOpacity={0.55} transform="rotate(-12 17 22)" />
          <rect x={19.5} y={11.5} width={14.5} height={21} rx={3} fill="#fff" transform="rotate(9 26.750 22)" />
          <path d="M27.300 26.400c-3.100-2.300-4.400-3.800-4.100-5.600.2-1.300 1.300-2.100 2.500-1.900.8.100 1.400.6 1.700 1.300.4-.6 1.100-1 1.900-.8 1.200.2 2 1.300 1.800 2.500-.3 1.700-1.700 3-3.800 4.500z" fill="#0d8a72" />
        </g>
      )}
    </svg>
  );
}

/** Kalenderblatt eines Abends */
export function DayTile({ date, width = 54, className }: { date: string; width?: number; className?: string }) {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const u = width / 54;
  return (
    <span className={cx('relative flex shrink-0 flex-col overflow-hidden bg-gradient-to-b from-white to-[#d9d7e8] text-center text-[#17122a] shadow-[0_10px_20px_-10px_#000]', className)} style={{ width, height: 62 * u, borderRadius: 14 * u }} aria-hidden="true">
      <span className="bg-gradient-to-r from-[#6652f2] to-[#9a3fe2] leading-none font-bold text-white" style={{ padding: `${3 * u}px 0`, fontSize: 11 * u }}>
        {d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}
      </span>
      <span className="num leading-none" style={{ marginTop: 4 * u, fontSize: 25 * u }}>
        {d.getDate()}
      </span>
      <span className="leading-none font-semibold text-[#5b5478]" style={{ marginTop: 2 * u, fontSize: 10.5 * u }}>
        {d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}
      </span>
    </span>
  );
}

/* -------------------------------------------------------------- Krone */

export function Crown({ size = 40, className }: { size?: number; className?: string }) {
  return <Pic src={CROWN_PIC} w={size} h={size * 0.75} className={className} />;
}

/** Strahlenkranz, der hinter einer Karte langsam kreist */
export function Sunburst({ color, className, style }: { color: string; className?: string; /** left/top = Mittelpunkt */ style?: React.CSSProperties }) {
  const id = useId();
  const n = 18;
  const d = Array.from({ length: n }, (_, i) => {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 0.5) / n) * Math.PI * 2;
    const p = (a: number) => `${(Math.cos(a) * 100).toFixed(2)} ${(Math.sin(a) * 100).toFixed(2)}`;
    return `M0 0L${p(a0)}L${p(a1)}Z`;
  }).join('');
  return (
    <svg viewBox="-100 -100 200 200" className={cx('pointer-events-none', style && 'absolute -translate-x-1/2 -translate-y-1/2', className)} style={style} aria-hidden="true">
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="100">
          <stop offset="0.2" stopColor={color} stopOpacity="0.62" />
          <stop offset="0.62" stopColor={color} stopOpacity="0.2" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={d} fill={`url(#${id})`} />
      <circle r="100" fill={`url(#${id})`} opacity="0.55" />
    </svg>
  );
}
