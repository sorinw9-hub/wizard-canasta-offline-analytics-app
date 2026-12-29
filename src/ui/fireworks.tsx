/**
 * Feuerwerk hinter der Bühne: Raketen steigen mit Funkenschweif auf und platzen als Kugel, Ring, Weide oder Kartenfarbe.
 * Eine Leinwand mit additivem Licht; die Spuren entstehen, weil das alte Bild langsam verblasst.
 * Nach dem letzten Funken hört es von selbst auf. Aus bei „Bewegung reduzieren“.
 */
import { useEffect, useRef } from 'react';
import { STAR, SUIT } from './components/art';
import { rng } from './confetti';
import { calm } from './motion';

export type ShellKind = 'peony' | 'ring' | 'willow' | 'heart' | 'spade' | 'diamond' | 'club' | 'star';

/** Punkte gleichmäßig auf dem Umriss eines gezeichneten Zeichens, Mitte 0/0, größte Ausdehnung 1 */
export function outline(d: string, n: number): [number, number][] | null {
  if (typeof document === 'undefined') return null;
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  if (typeof path.getTotalLength !== 'function') return null;
  const len = path.getTotalLength();
  if (!len) return null;
  return Array.from({ length: n }, (_, i) => {
    const p = path.getPointAtLength((i / n) * len);
    return [(p.x - 12) / 10.5, (p.y - 12) / 10.5];
  });
}

/** Richtungen der Funken einer Bombe; Länge 1 = volle Ausdehnung */
export function shell(kind: ShellKind, n: number, r: () => number): [number, number][] {
  if (kind === 'ring') {
    // Schräg gehaltener Ring mit einem Kern
    const tilt = r() * Math.PI;
    const flat = 0.28 + r() * 0.4;
    return Array.from({ length: n }, (_, i) => {
      if (i % 4 === 3) {
        const a = r() * Math.PI * 2;
        const k = 0.34 * Math.sqrt(r());
        return [Math.cos(a) * k, Math.sin(a) * k];
      }
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a);
      const y = Math.sin(a) * flat;
      return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
    });
  }
  if (kind !== 'peony' && kind !== 'willow') {
    const pts = outline(kind === 'star' ? STAR : SUIT[kind], n);
    if (pts) return pts;
  }
  // Kugel: gleich schnell in alle Raumrichtungen, von vorn gesehen
  return Array.from({ length: n }, () => {
    const z = r() * 2 - 1;
    const a = r() * Math.PI * 2;
    const k = Math.sqrt(1 - z * z) * (kind === 'willow' ? 0.72 + r() * 0.28 : 0.92 + r() * 0.08);
    return [Math.cos(a) * k, Math.sin(a) * k];
  });
}

const ORDER: ShellKind[] = ['peony', 'heart', 'ring', 'spade', 'willow', 'diamond', 'peony', 'club', 'star', 'ring'];

export interface Launch {
  /** Sekunden bis zum Start */
  t: number;
  x: number;
  /** Höhe des Knalls */
  y: number;
  kind: ShellKind;
  c: number;
  size: number;
}

/** Ablauf: eine Salve zum Auftakt, dann immer ruhiger, zum Schluss noch einmal drei */
export function program(w: number, h: number, colors: number, seconds: number, seed = 11): Launch[] {
  const r = rng(seed);
  const out: Launch[] = [];
  const add = (t: number, x: number, size: number) => {
    out.push({ t, x: w * x, y: h * (0.12 + r() * 0.25), kind: ORDER[out.length % ORDER.length]!, c: out.length % Math.max(1, colors), size });
  };
  add(0, 0.5, 1.15);
  add(0.16, 0.2, 0.9);
  add(0.3, 0.8, 0.9);
  let side = 0;
  for (let t = 1.25; t < seconds - 1.6; t += 0.62 + r() * 0.5 + t * 0.045) {
    side = 1 - side;
    add(t, (side ? 0.12 : 0.56) + r() * 0.32, 0.72 + r() * 0.42);
  }
  add(seconds - 0.9, 0.24, 1);
  add(seconds - 0.7, 0.76, 1);
  add(seconds - 0.45, 0.5, 1.25);
  return out;
}

interface Spark {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  /** verstrichene und ganze Lebenszeit */
  age: number;
  life: number;
  drag: number;
  fall: number;
  c: string;
  s: number;
  /** funkelt am Ende */
  glint: boolean;
  /** Sekunden, bis der Funke voll leuchtet; dichte Kugeln blenden sonst zu einem weißen Fleck zusammen */
  bloom: number;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  l: Launch;
}

/** weicher Lichtpunkt je Farbe, einmal gezeichnet */
function lamp(color: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 48;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.16, color);
  grad.addColorStop(1, 'transparent');
  g.fillStyle = grad;
  g.fillRect(0, 0, 48, 48);
  return cv;
}

export function Fireworks({ colors, seconds = 9, onBurst, seed, className }: { colors: readonly string[]; seconds?: number; onBurst?: (x: number, y: number, color: string) => void; seed?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const burst = useRef(onBurst);
  burst.current = onBurst;
  const key = colors.join();
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    if (!cv || !g || calm()) return;
    const w = cv.clientWidth || window.innerWidth;
    const h = cv.clientHeight || window.innerHeight;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    g.lineCap = 'round';
    const small = w < 600;
    const fall = h * 0.86;
    const pal = colors.length ? colors : ['#f7cf62'];
    const lamps = new Map([...pal, '#ffd98a'].map((c) => [c, lamp(c)] as const));
    const r = rng((seed ?? 11) + 5);
    let queue = program(w, h, pal.length, seconds, seed);
    let rockets: Rocket[] = [];
    let live: Spark[] = [];
    let flashes: { x: number; y: number; c: string; r: number; age: number }[] = [];
    let raf = 0;
    let last = performance.now();
    let t = 0;
    let fade = 0;

    const explode = (k: Rocket) => {
      const { kind, size } = k.l;
      const c = pal[k.l.c % pal.length]!;
      const c2 = kind === 'willow' ? '#ffd98a' : (pal[(k.l.c + 1) % pal.length] ?? c);
      const n = Math.round((small ? 58 : 84) * (kind === 'willow' ? 1.15 : 1));
      const reach = Math.min(w, h) * (small ? 0.4 : 0.32) * size;
      const suit = kind !== 'peony' && kind !== 'ring' && kind !== 'willow';
      const drag = kind === 'willow' ? 1.25 : 2.1;
      shell(kind, n, r).forEach(([x, y], i) => {
        const j = suit ? 1 : 0.9 + r() * 0.2;
        live.push({ x: k.x, y: k.y, px: k.x, py: k.y, vx: x * reach * drag * j, vy: y * reach * drag * j, age: 0, life: (kind === 'willow' ? 2 : 1.25) + r() * 0.55, drag, fall: fall * (kind === 'willow' ? 0.2 : suit ? 0.1 : 0.15), c: kind === 'ring' && i % 4 === 3 ? c2 : kind === 'willow' ? c2 : c, s: (small ? 1.9 : 2.3) * (suit ? 1.15 : 1), glint: i % 3 === 0, bloom: kind === 'willow' ? 0.7 : suit ? 0.34 : 0.45 });
      });
      flashes.push({ x: k.x, y: k.y, c, r: reach * 0.75, age: 0 });
      burst.current?.(k.x, k.y, c);
    };

    const step = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      t += dt;
      while (queue.length && queue[0]!.t <= t) {
        const l = queue.shift()!;
        const vy = -Math.sqrt(2 * fall * (h + 12 - l.y));
        rockets.push({ x: l.x + (l.x < w / 2 ? -1 : 1) * w * 0.05, y: h + 12, vx: (l.x < w / 2 ? 1 : -1) * ((w * 0.05 * fall) / -vy), vy, l });
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Verblassen in festen Schritten: So bleibt kein grauer Rest stehen
      for (fade += dt; fade > 1 / 30; fade -= 1 / 30) {
        g.globalCompositeOperation = 'destination-out';
        g.fillStyle = 'rgb(0 0 0 / 0.17)';
        g.fillRect(0, 0, w, h);
      }
      g.globalCompositeOperation = 'lighter';
      rockets = rockets.filter((k) => {
        const y0 = k.y;
        const x0 = k.x;
        k.x += k.vx * dt;
        k.vy += fall * dt;
        k.y += k.vy * dt;
        g.strokeStyle = '#ffe2a6';
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(k.x, k.y);
        g.stroke();
        g.drawImage(lamps.get('#ffd98a')!, k.x - 11, k.y - 11, 22, 22);
        if (r() < 0.75) live.push({ x: k.x, y: k.y, px: k.x, py: k.y, vx: (r() - 0.5) * 46, vy: 30 + r() * 50, age: 0, life: 0.3 + r() * 0.35, drag: 1.4, fall: fall * 0.2, c: '#ffd98a', s: 1.2, glint: true, bloom: 0 });
        if (k.vy < -fall * 0.05) return true;
        explode(k);
        return false;
      });
      // Ein kurzer Blitz beim Knall, die Funken selbst werden erst beim Auseinanderfliegen hell
      flashes = flashes.filter((p) => {
        const q = (p.age += dt) / 0.2;
        if (q >= 1) return false;
        const k = p.r * (0.5 + q * 0.5);
        g.globalAlpha = 0.34 * (1 - q);
        g.drawImage(lamps.get(p.c)!, p.x - k, p.y - k, 2 * k, 2 * k);
        return true;
      });
      live = live.filter((p) => {
        p.age += dt;
        if (p.age >= p.life) return false;
        const f = Math.exp(-p.drag * dt);
        p.vx *= f;
        p.vy = p.vy * f + p.fall * dt;
        p.px = p.x;
        p.py = p.y;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const q = p.age / p.life;
        // Erst weißglühend, dann farbig, am Ende funkelnd
        const open = p.bloom ? Math.min(1, p.age / p.bloom) : 1;
        const a = (q < 0.55 ? 1 : (1 - q) / 0.45) * (0.3 + 0.7 * open);
        if (p.glint && q > 0.5 && r() < 0.45) return true;
        g.globalAlpha = a;
        g.strokeStyle = p.age < 0.05 ? '#fff' : p.c;
        g.lineWidth = p.s * (1 - q * 0.5);
        g.beginPath();
        g.moveTo(p.px, p.py);
        g.lineTo(p.x, p.y);
        g.stroke();
        if (p.s > 1.5) {
          const k = p.s * (3.6 - q * 1.6);
          g.globalAlpha = a * 0.5 * open * open;
          g.drawImage(lamps.get(p.c)!, p.x - k, p.y - k, 2 * k, 2 * k);
        }
        return true;
      });
      g.globalAlpha = 1;
      if (queue.length || rockets.length || live.length) raf = requestAnimationFrame(step);
      else cv.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key, seconds, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} aria-hidden="true" className={className ?? 'pointer-events-none absolute inset-0 h-full w-full'} />;
}
