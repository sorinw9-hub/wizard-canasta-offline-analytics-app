/**
 * Konfetti aus Kartenfarben: Papierschnipsel, Herz, Pik, Karo, Kreuz und Sterne fallen, drehen und kippen sich.
 * Eine einzige Leinwand, ein Bild pro Schritt; danach räumt sie sich selbst weg. Aus bei „Bewegung reduzieren“.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { STAR, SUIT } from './components/art';
import { calm } from './motion';

type Shape = 'paper' | keyof typeof SUIT | 'star';
const SHAPES: Shape[] = ['paper', 'heart', 'paper', 'spade', 'paper', 'diamond', 'star', 'paper', 'club', 'paper'];

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Drehung in der Fläche und Kippen um die eigene Achse */
  a: number;
  va: number;
  t: number;
  vt: number;
  s: number;
  shape: Shape;
  c: string;
  wait: number;
}

/** kleiner fester Zufall, damit jeder Regen und jedes Feuerwerk gleich gut aussieht */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822519);
    s = Math.imul(s ^ (s >>> 13), 3266489917);
    s ^= s >>> 16;
    return ((s >>> 0) % 1e6) / 1e6;
  };
}

export type ConfettiKind = 'cannons' | 'rain';

/** `cannons`: zwei Salven von den unteren Ecken und Nachregen, `rain`: ruhiger Regen von oben */
export function makeBits(w: number, h: number, colors: readonly string[], kind: ConfettiKind, seed = 7): Bit[] {
  const r = rng(seed);
  const small = w < 600;
  const n = kind === 'cannons' ? (small ? 130 : 210) : small ? 60 : 100;
  const g = Math.sqrt(h / 844);
  return Array.from({ length: n }, (_, i) => {
    const rain = kind === 'rain' || i % 4 === 3;
    const left = i % 2 === 0;
    const pow = (0.62 + r() * 0.62) * 1330 * g;
    const dir = left ? -Math.PI / 2 + 0.12 + r() * 0.62 : -Math.PI / 2 - 0.12 - r() * 0.62;
    return {
      x: rain ? r() * w : left ? -8 : w + 8,
      y: rain ? -30 - r() * 60 : h * 0.86,
      vx: rain ? (r() - 0.5) * 60 : Math.cos(dir) * pow * (small ? 0.62 : 1),
      vy: rain ? 60 + r() * 90 : Math.sin(dir) * pow,
      a: r() * 6.28,
      va: (r() - 0.5) * 9,
      t: r() * 6.28,
      vt: 3 + r() * 8,
      s: (small ? 9 : 11) + r() * (small ? 8 : 11),
      shape: SHAPES[Math.floor(r() * SHAPES.length)]!,
      c: colors[Math.floor(r() * colors.length)] ?? '#f7cf62',
      wait: rain ? r() * (kind === 'rain' ? 2.4 : 2.8) + (kind === 'rain' ? 0 : 0.5) : i % 3 === 0 ? 0.42 + r() * 0.12 : r() * 0.1,
    };
  });
}

export function Confetti({ colors, kind = 'cannons', z = 80, seed }: { colors: readonly string[]; kind?: ConfettiKind; z?: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = colors.join();
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    if (!cv || !g || calm()) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = w * dpr;
    cv.height = h * dpr;
    const paths = new Map<Shape, Path2D>([...(Object.keys(SUIT) as (keyof typeof SUIT)[]).map((k) => [k, new Path2D(SUIT[k])] as const), ['star', new Path2D(STAR)]]);
    let bits = makeBits(w, h, colors, kind, seed);
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      for (const b of bits) {
        if (b.wait > 0) {
          b.wait -= dt;
          continue;
        }
        const drag = Math.exp(-1.55 * dt);
        b.vx *= drag;
        b.vy = b.vy * drag + 620 * dt;
        b.t += b.vt * dt;
        b.a += b.va * dt * 0.5;
        b.x += (b.vx + Math.sin(b.t * 0.7) * 34) * dt;
        b.y += b.vy * dt;
        const flip = Math.cos(b.t);
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.a);
        g.scale(1, Math.abs(flip) < 0.08 ? 0.08 : flip);
        g.globalAlpha = Math.max(0, Math.min(1, (h + 10 - b.y) / 120));
        g.fillStyle = b.c;
        if (b.shape === 'paper') g.fillRect(-b.s * 0.32, -b.s * 0.55, b.s * 0.64, b.s * 1.1);
        else {
          const k = (b.s * 1.25) / 24;
          g.scale(k, k);
          g.translate(-12, -12);
          g.fill(paths.get(b.shape)!);
        }
        // Rückseite dunkler: gibt dem Schnipsel Tiefe
        if (flip < 0) {
          g.fillStyle = 'rgba(0,0,0,0.22)';
          if (b.shape === 'paper') g.fillRect(-b.s * 0.32, -b.s * 0.55, b.s * 0.64, b.s * 1.1);
          else g.fill(paths.get(b.shape)!);
        }
        g.restore();
      }
      bits = bits.filter((b) => b.wait > 0 || b.y < h + 20);
      if (bits.length) raf = requestAnimationFrame(step);
      else g.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key, kind, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (typeof document === 'undefined') return null;
  return createPortal(<canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 h-full w-full" style={{ zIndex: z }} />, document.body);
}
