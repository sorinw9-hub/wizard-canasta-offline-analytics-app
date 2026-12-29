/**
 * Farbiges Licht hinter dem Inhalt. Jede Seite wählt Farben und Positionen; beim Wechsel wandern gleiche Farben weiter,
 * neue blenden ein und alte aus. Zeichnet die Grafikkarte das Material des Tischdesigns (`backdrop.ts`), beleuchtet es dieses;
 * sonst liegen hier einfache Lichtkreise, die im Stillstand nichts kosten.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { themeOf } from '../domain/types';
import { useStore } from '../store/store';
import { startBackdrop, type Backdrop } from './backdrop';
import { calm } from './motion';

export interface Light {
  /** CSS-Farbe */
  c: string;
  /** Mitte in Prozent der Fläche */
  x: number;
  y: number;
  /** Durchmesser in Prozent der längeren Kante */
  s: number;
  /** Deckkraft 0…1 */
  o: number;
}

const A = 'var(--amb-a)';
const B = 'var(--amb-b)';
export const LIGHTS = {
  home: [
    { c: A, x: 12, y: -4, s: 130, o: 0.62 },
    { c: B, x: 96, y: 22, s: 105, o: 0.44 },
  ],
  calm: [
    { c: A, x: 78, y: -14, s: 120, o: 0.48 },
    { c: B, x: 4, y: 4, s: 90, o: 0.3 },
  ],
  wizard: [
    { c: 'var(--color-wiz)', x: 18, y: -8, s: 125, o: 0.55 },
    { c: 'var(--color-wiz2)', x: 98, y: 14, s: 95, o: 0.34 },
  ],
  canasta: [
    { c: 'var(--color-can)', x: 82, y: -10, s: 125, o: 0.4 },
    { c: 'var(--color-can2)', x: 4, y: 12, s: 95, o: 0.32 },
  ],
} satisfies Record<string, Light[]>;

/* Seiten legen ihr Licht auf einen Stapel; das oberste gilt. */
let layers: { id: number; lights: Light[] }[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const top = (): Light[] => layers[layers.length - 1]?.lights ?? LIGHTS.home;

/** Licht dieser Seite, solange sie zu sehen ist */
export function useAmbient(lights: Light[]): void {
  const id = useRef(0);
  const key = JSON.stringify(lights);
  useLayoutEffect(() => {
    id.current = ++seq;
    layers = [...layers, { id: id.current, lights }];
    emit();
    return () => {
      layers = layers.filter((l) => l.id !== id.current);
      emit();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    layers = layers.map((l) => (l.id === id.current ? { ...l, lights } : l));
    emit();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/* -------------------------------------------------- Zugriff von außen */

let stage: Backdrop | null = null;
let covers = 0;

/** Farbwelle durch das Material, ausgehend von einem Element oder Punkt (z. B. bei einem Treffer oder Führungswechsel) */
export function pulse(from: Element | { x: number; y: number } | null, color: string, power = 1): void {
  if (!stage || !from) return;
  let at = from as { x: number; y: number };
  if (from instanceof Element) {
    const r = from.getBoundingClientRect();
    if (!r.width && !r.height) return;
    at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  stage.wave(at.x, at.y, color, power);
}

/** Farbwelle, sobald ein Bild auf dem Bildschirm ankommt (Karte im Profil, Siegerkarte einer Partie) */
export function useArrival<T extends Element>(key: string, color: string | undefined, power = 0.9): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!color) return;
    const id = setTimeout(() => pulse(ref.current, color, power), 340);
    return () => clearTimeout(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

/** Solange etwas Undurchsichtiges den Bildschirm füllt (Siegerehrung, Rückblick), ruht der Hintergrund. */
export function useCoverStage(): void {
  useEffect(() => {
    stage?.covered(++covers > 0);
    return () => stage?.covered(--covers > 0);
  }, []);
}

interface Shown extends Light {
  key: string;
  off?: boolean;
}

export function Ambient() {
  const lights = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), top, top);
  const design = themeOf(useStore((s) => s.settings.theme));
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ design, lights });
  now.current = { design, lights };
  /** wait = wird vorbereitet, on = Material läuft, off = nur Lichtkreise */
  const [gl, setGl] = useState<'wait' | 'on' | 'off'>('wait');
  useEffect(() => {
    // Erst die Seite zeigen, dann das Material übersetzen (kostet einmal ein paar Millisekunden)
    const t = setTimeout(() => {
      if (!canvas.current) return;
      stage = startBackdrop(canvas.current, now.current, calm, () => {
        stage = null;
        setGl('off');
      });
      stage?.covered(covers > 0);
      setGl(stage ? 'on' : 'off');
    }, 60);
    return () => {
      clearTimeout(t);
      stage?.destroy();
      stage = null;
    };
  }, []);
  useLayoutEffect(() => stage?.design(design), [design]);
  useLayoutEffect(() => stage?.lights(lights), [lights]);
  // Nach dem Überblenden braucht es die Lichtkreise nicht mehr
  const [plain, setPlain] = useState(true);
  useEffect(() => {
    if (gl !== 'on') return setPlain(true);
    const t = setTimeout(() => setPlain(false), 1300);
    return () => clearTimeout(t);
  }, [gl]);
  return (
    <>
      {plain && <Lamps lights={lights} />}
      {gl !== 'off' && <canvas ref={canvas} className="stage-gl" style={{ opacity: gl === 'on' ? 1 : 0 }} aria-hidden="true" />}
    </>
  );
}

/** Einfache Lichtkreise ohne Grafikkarte */
function Lamps({ lights }: { lights: Light[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [list, setList] = useState<Shown[]>([]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const seen = new Map<string, number>();
    const next = lights.map<Shown>((l) => {
      const n = seen.get(l.c) ?? 0;
      seen.set(l.c, n + 1);
      return { ...l, key: `${l.c}#${n}` };
    });
    const keys = new Set(next.map((l) => l.key));
    setList((old) => [...next, ...old.filter((l) => !keys.has(l.key)).map((l) => ({ ...l, off: true }))]);
  }, [lights]);
  useEffect(() => {
    if (!list.some((l) => l.off)) return;
    const t = setTimeout(() => setList((o) => o.filter((l) => !l.off)), 1000);
    return () => clearTimeout(t);
  }, [list]);
  const edge = Math.max(size.w, size.h);
  return (
    <div ref={box} className="amb" aria-hidden="true">
      {edge > 0 &&
        list.map((l) => (
          <i
            key={l.key}
            style={
              {
                '--c': l.c,
                opacity: l.off ? 0 : l.o,
                transform: `translate3d(${((l.x / 100) * size.w).toFixed(0)}px, ${((l.y / 100) * size.h).toFixed(0)}px, 0) scale(${((edge * l.s) / 100 / 256).toFixed(3)})`,
              } as React.CSSProperties
            }
          />
        ))}
    </div>
  );
}
