/** 3D-Körper in der Seite: erst das vorgerenderte Bild, dann (mit Grafikkarte) der echte Körper zum Drehen. */
import { isValidElement, useEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import type { League } from '../../analytics/league';
import { calm } from '../motion';
import { sparks } from '../fly';
import { haptic } from '../platform';
import { openStudio, turntable, type Glyph, type SolidSpec, type Turntable } from '../solid';
import { LEAGUE_COLOR } from './art';
import { IconCards, IconWizardHat } from './icons';
import { CREST_PIC, CROWN_PIC, CUP_PIC, MEDAL_PIC } from './sprites';
import { cx } from './ui';

/** Formen eines Icons für die Prägung herauslesen */
export function glyph(key: string, icon: (p: { size?: number }) => ReactNode): Glyph {
  const flat = (n: ReactNode): Glyph['shapes'] => {
    if (Array.isArray(n)) return n.flatMap(flat);
    if (!isValidElement(n)) return [];
    const { type, props } = n as ReactElement<Record<string, unknown> & { children?: ReactNode }>;
    return typeof type === 'string' && type !== 'g' && type !== 'svg' ? [{ type, props }] : flat(props.children);
  };
  return { key, shapes: flat(icon({})) };
}

/** Prägung auf den Pokalen je Spiel */
export const GAME_MARK = { wizard: glyph('hut', IconWizardHat), canasta: glyph('karten', IconCards) };

const picOf = (s: SolidSpec): string => (s.kind === 'cup' ? CUP_PIC[s.metal === 'aus' ? 'silber' : s.metal] : s.kind === 'medal' ? MEDAL_PIC[s.metal] : s.kind === 'crown' ? CROWN_PIC : CREST_PIC[s.league]);
/** Das Bild füllt sein Quadrat ganz, im Studio bleibt außen Luft: So groß steht es, damit der Wechsel nicht springt */
const FILL: Record<SolidSpec['kind'], number> = { cup: 0.855, medal: 0.905, crown: 0.88, crest: 0.96 };
const SPARK: Record<string, readonly string[]> = { gold: ['#ffe08a', '#fff', '#f7b733'], silber: ['#ffffff', '#cfe0ff', '#9fb4d8'], bronze: ['#ffd3b0', '#fff', '#e08a55'], aus: ['#8d94ab'] };

/** Namen für die Gravur: höchstens zwei Zeilen */
export const cupLines = (names: readonly string[]): string[] => (names.length === 2 ? [`${names[0]} &`, names[1]!] : names.length > 2 ? [names.slice(0, 2).join(', '), `& ${names.slice(2).join(', ')}`] : [...names]);

export function Solid({
  spec,
  size,
  label,
  a,
  b,
  enter = 1.25,
  zoom = 1,
  className,
  style,
}: {
  spec: SolidSpec;
  /** Kantenlänge in px */
  size: number;
  label: string;
  /** Seitenlichter, zum Beispiel in der Farbe der Person */
  a?: string;
  b?: string;
  /** Umdrehungen beim Hereinkommen */
  enter?: number;
  /** Vergrößerung von außen (transform), damit das Bild dabei scharf bleibt */
  zoom?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const scene = useRef({ spec, a, b, zoom });
  const table = useRef<Turntable | null>(null);
  const key = JSON.stringify([spec, a, b, zoom], (k, v: unknown) => (k === 'shapes' ? undefined : v));
  useEffect(() => {
    scene.current = { spec, a, b, zoom };
    table.current?.refresh();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let gone = false;
    void Promise.all([openStudio(), typeof document.fonts?.load === 'function' ? document.fonts.load('850 80px "Stichwerk Sans"').catch(() => null) : null]).then(([st]) => {
      const el = canvas.current;
      if (gone || !st || !el) return;
      table.current = turntable(el, st, () => scene.current, {
        quiet: calm,
        enter,
        zoom: () => scene.current.zoom,
        first: () => setLive(true),
        lost: () => setLive(false),
        fling: () => {
          const s = scene.current.spec;
          sparks(el, s.kind === 'crest' ? LEAGUE_COLOR[s.league] : SPARK[s.kind === 'crown' ? 'gold' : s.metal]!, { n: 18, reach: el.clientWidth * 0.55 });
          haptic('tap');
        },
      });
    });
    return () => {
      gone = true;
      table.current?.stop();
      table.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pic = size * FILL[spec.kind];
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size, ...style }} role="img" aria-label={label}>
      {!live && <img src={picOf(spec)} alt="" draggable={false} decoding="sync" className="pointer-events-none max-w-none select-none" style={{ width: pic, height: spec.kind === 'crown' ? pic * 0.75 : pic }} />}
      <canvas ref={canvas} className="solid absolute inset-0 h-full w-full" data-live={live || undefined} />
    </span>
  );
}

/** Farbe des Lichts hinter einem Körper */
const glowOf = (s: SolidSpec): string => (s.kind === 'crest' ? LEAGUE_COLOR[s.league as League['id']][1] : s.kind === 'crown' ? '#f2b838' : { gold: '#f2b838', silber: '#c9d3e4', bronze: '#cf7f49', aus: '#8d94ab' }[s.metal]);

/** Vitrine: ein Körper groß auf einem Podest, von oben beleuchtet */
export function Showcase({ spec, label, a, b, height = 300, size, className, children }: { spec: SolidSpec; label: string; a?: string; b?: string; height?: number; size?: number; className?: string; children?: ReactNode }) {
  const s = size ?? height * 0.92;
  return (
    <div className={cx('showcase', className)} style={{ height, '--c': glowOf(spec) } as CSSProperties}>
      <i className="showcase-beam" aria-hidden="true" />
      <i className="showcase-floor" aria-hidden="true" />
      <Solid spec={spec} size={s} label={label} a={a} b={b} className="relative" />
      {children}
    </div>
  );
}
