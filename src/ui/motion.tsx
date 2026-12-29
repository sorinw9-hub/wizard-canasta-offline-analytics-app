/**
 * Bewegung: Federn, Ziffernrollen, FLIP für Ranglisten, Einblenden beim Scrollen, weiche Zahlenwechsel in Diagrammen.
 * Meldet das System „Bewegung reduzieren“, steht alles sofort am Ziel.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

export const calm = (): boolean => typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Ease = 'soft' | 'snap' | 'bounce';
const easeCache = new Map<Ease, string>();
/** Federkurve aus dem Stylesheet, geprüft für die Web Animations API (sonst Bézier) */
export function ease(name: Ease): string {
  let v = easeCache.get(name);
  if (!v) {
    v = getComputedStyle(document.documentElement).getPropertyValue(`--ease-${name}`).trim();
    if (!v || !CSS.supports('transition-timing-function', v)) v = 'cubic-bezier(0.2, 0.9, 0.25, 1)';
    easeCache.set(name, v);
  }
  return v;
}

const canAnimate = (el: Element): boolean => typeof el.animate === 'function';

/* ------------------------------------------------- erstes Erscheinen */

const enter = new Map<Element, () => void>();
let io: IntersectionObserver | null = null;
/**
 * Ruft `cb` genau einmal auf: sofort, wenn das Element schon zu sehen ist, sonst beim ersten Pixel im Bild.
 * Bis dahin bleibt der Inhalt ganz normal sichtbar, nichts wird versteckt.
 */
export function onEnter(el: Element, cb: () => void): () => void {
  const r = el.getBoundingClientRect();
  if (r.bottom > 0 && r.top < window.innerHeight && (r.width > 0 || r.height > 0)) {
    cb();
    return () => undefined;
  }
  if (typeof IntersectionObserver === 'undefined') {
    cb();
    return () => undefined;
  }
  io ??= new IntersectionObserver(
    (es) => {
      for (const e of es)
        if (e.isIntersecting) {
          io!.unobserve(e.target);
          const f = enter.get(e.target);
          enter.delete(e.target);
          f?.();
        }
    },
    { rootMargin: '0px 0px 24px 0px' },
  );
  enter.set(el, cb);
  io.observe(el);
  return () => {
    enter.delete(el);
    io?.unobserve(el);
  };
}

let batch: HTMLElement[] = [];
function playBatch() {
  const els = batch
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
  batch = [];
  els.forEach(({ el, r }, i) => {
    // Karten richten sich beim Hereinkommen aus der Tiefe auf; hohe kippen weniger, sonst ragen ihre Kanten über den Rand
    const lean = Math.min(11, 2600 / Math.max(1, r.height)).toFixed(1);
    el.animate([{ opacity: 0, transform: `perspective(1000px) translateY(38px) rotateX(${lean}deg) scale(0.965)` }, { opacity: 1, transform: 'perspective(1000px)' }], { duration: 720, delay: Math.min(i, 9) * 55, easing: ease('soft'), fill: 'backwards' });
  });
}

/** Karte hebt sich beim ersten Erscheinen herein; Karten desselben Moments kommen gestaffelt. */
export function useReveal<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || calm() || !canAnimate(el)) return;
    return onEnter(el, () => {
      if (!batch.length) queueMicrotask(playBatch);
      batch.push(el);
    });
  }, []);
  return ref;
}

/** true ab dem ersten Erscheinen (für Zeichnungen, die beim Hinschauen loslegen) */
export function useEntered(ref: RefObject<Element | null>): boolean {
  const [on, setOn] = useState(calm);
  useLayoutEffect(() => (ref.current && !calm() ? onEnter(ref.current, () => setOn(true)) : undefined), [ref]);
  return on;
}

/* ------------------------------------------------------------- FLIP */

/**
 * Elemente mit `data-flip="…"` gleiten an ihren neuen Platz, wenn sich die Reihenfolge ändert.
 * Laufende Bewegungen addieren sich, darum gibt es auch bei schnellen Wechseln keinen Sprung.
 */
export function useFlip<T extends HTMLElement>(dep: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  const pos = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const quiet = calm();
    const next = new Map<string, { x: number; y: number }>();
    for (const el of box.querySelectorAll<HTMLElement>('[data-flip]')) {
      const key = el.dataset.flip!;
      const p = { x: el.offsetLeft, y: el.offsetTop };
      next.set(key, p);
      const old = pos.current.get(key);
      if (quiet || !old || !canAnimate(el)) continue;
      const dx = old.x - p.x;
      const dy = old.y - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }], { duration: 700, easing: ease('snap'), composite: 'add' });
    }
    pos.current = next;
  }, [dep]);
  return ref;
}

/* ---------------------------------------------------- Ziffernrollen */

interface Cell {
  c: string;
  from?: number;
  to?: number;
}

const DIGIT = /^\d$/;

/** Walzen für den Wechsel von `a` nach `b`, Stelle für Stelle von rechts ausgerichtet */
export function rollCells(a: string, b: string, up: boolean): Cell[] {
  const A = [...a];
  const B = [...b];
  return B.map((c, i) => {
    if (!DIGIT.test(c)) return { c };
    const old = A[A.length - B.length + i];
    const x = old !== undefined && DIGIT.test(old) ? Number(old) : 0;
    const y = Number(c);
    // Immer in Zählrichtung drehen: Die Walze hat zwei Umdrehungen
    return up ? { c, from: x, to: y >= x ? y : y + 10 } : { c, from: x >= y ? x : x + 10, to: y };
  });
}

/**
 * Zahl mit rollenden Ziffern. Im Dokument steht immer der fertige Text; die Walzen liegen nur während der Bewegung darüber.
 * `intro`: beim ersten Erscheinen einmal von null hochrollen.
 */
export function Num({ value, format = (v) => String(Math.round(v)), intro, className, style, ms = 760 }: { value: number; format?: (v: number) => string; intro?: boolean; className?: string; style?: React.CSSProperties; ms?: number }) {
  const text = format(value);
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<{ text: string; value: number } | null>(null);
  const [fx, setFx] = useState<{ cells: Cell[]; key: number } | null>(null);
  const start = (from: string, up: boolean) => setFx((f) => ({ cells: rollCells(from, text, up), key: (f?.key ?? 0) + 1 }));
  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = { text, value };
    if (calm()) return;
    if (p) {
      if (p.text !== text) start(p.text, value >= p.value);
      return;
    }
    if (intro && ref.current && /[1-9]/.test(text)) return onEnter(ref.current, () => start(text.replace(/\d/g, '0'), true));
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fx) return;
    const t = setTimeout(() => setFx((f) => (f?.key === fx.key ? null : f)), ms + fx.cells.length * 45 + 60);
    return () => clearTimeout(t);
  }, [fx, ms]);
  return (
    <span ref={ref} className={`roll ${fx ? 'roll-on' : ''} ${className ?? ''}`} style={style}>
      <span className="roll-base">{text}</span>
      {fx && (
        <span key={fx.key} className="roll-fx" aria-hidden="true">
          {fx.cells.map((c, i) =>
            c.to === undefined ? (
              <i key={i} data-c={c.c} />
            ) : (
              <i key={i} className="d" style={{ '--from': c.from, '--to': c.to, '--dur': `${ms}ms`, '--delay': `${(fx.cells.length - 1 - i) * 45}ms` } as React.CSSProperties} />
            ),
          )}
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------- weiche Zahlenwechsel */

export const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3.2);

/** Reihe auf n Stützstellen umrechnen (gleiche relative Lage) */
export function resample(v: readonly number[], n: number): number[] {
  if (!v.length) return new Array<number>(n).fill(0);
  if (v.length === n) return [...v];
  return Array.from({ length: n }, (_, i) => {
    const p = n === 1 ? v.length - 1 : (i / (n - 1)) * (v.length - 1);
    const k = Math.floor(p);
    return v[k]! + ((v[k + 1] ?? v[k]!) - v[k]!) * (p - k);
  });
}

/** Werte gleiten vom gezeigten Stand zum neuen; Lücken (NaN) springen. */
export function useTween(target: readonly number[], ms = 620): readonly number[] {
  const [shown, setShown] = useState<readonly number[]>(target);
  const cur = useRef<readonly number[]>(target);
  const key = target.join();
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (calm()) {
      cur.current = target;
      setShown(target);
      return;
    }
    const from = resample(cur.current, target.length);
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      const e = easeOut(t);
      cur.current = target.map((y, i) => (Number.isFinite(from[i]!) && Number.isFinite(y) ? from[i]! + (y - from[i]!) * e : y));
      setShown(cur.current);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    step(t0);
    return () => cancelAnimationFrame(raf);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown.length === target.length ? shown : target;
}

/**
 * Mehrere benannte Reihen gleichzeitig: Jede gleitet von ihrem gezeigten Stand zum neuen. Ändert sich die Länge, wird die alte
 * Kurve auf die neue Zahl von Punkten umgerechnet; neue Reihen stehen sofort. Lücken sind NaN.
 */
export function useTweenRows(rows: readonly { id: string; v: readonly number[] }[], ms = 700): Map<string, readonly number[]> {
  const target = new Map(rows.map((r) => [r.id, r.v]));
  const cur = useRef(target);
  const [, tick] = useState(0);
  const key = rows.map((r) => `${r.id}:${r.v.join()}`).join('|');
  const last = useRef(key);
  const moving = useRef(false);
  useLayoutEffect(() => {
    if (last.current === key) return;
    last.current = key;
    if (calm()) {
      cur.current = target;
      return;
    }
    const from = new Map(rows.map((r) => [r.id, cur.current.has(r.id) ? resample(cur.current.get(r.id)!, r.v.length) : r.v]));
    const t0 = performance.now();
    let raf = 0;
    moving.current = true;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      const e = easeOut(t);
      cur.current = new Map(rows.map((r) => [r.id, r.v.map((y, i) => (Number.isFinite(from.get(r.id)![i]!) && Number.isFinite(y) ? from.get(r.id)![i]! + (y - from.get(r.id)![i]!) * e : y))]));
      if (t >= 1) moving.current = false;
      tick((x) => x + 1);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    step(t0);
    return () => {
      moving.current = false;
      cancelAnimationFrame(raf);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Bis die Bewegung beginnt (und danach) zählen die echten Werte
  return moving.current ? cur.current : target;
}

/**
 * Zeichnung von links nach rechts beim ersten Erscheinen: liefert eine Ref für das Rechteck eines clipPath.
 * Ohne Bewegung oder ohne Skript-Animation steht das Rechteck einfach auf voller Breite.
 * `onFrame` bekommt die gezeichnete Breite (für die Köpfe an den Linienspitzen), am Ende einmal null.
 */
export function useDrawIn(box: RefObject<Element | null>, width: number, ms = 1100, onFrame?: (drawn: number | null) => void): RefObject<SVGRectElement | null> {
  const rect = useRef<SVGRectElement>(null);
  const done = useRef(false);
  const w = useRef(width);
  w.current = width;
  const frame = useRef(onFrame);
  frame.current = onFrame;
  useEffect(() => {
    if (done.current || !box.current || width <= 0) return;
    if (calm()) {
      done.current = true;
      frame.current?.(null);
      return;
    }
    let raf = 0;
    const off = onEnter(box.current, () => {
      done.current = true;
      const t0 = performance.now() + 90;
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - t0) / ms));
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2.4) / 2;
        rect.current?.setAttribute('width', String(Math.max(0, w.current * e)));
        frame.current?.(t < 1 ? w.current * e : null);
        if (t < 1) raf = requestAnimationFrame(step);
        else raf = 0;
      };
      step(performance.now());
    });
    return () => {
      off();
      if (raf) {
        cancelAnimationFrame(raf);
        rect.current?.setAttribute('width', String(w.current));
        frame.current?.(null);
      }
    };
  }, [width > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  return rect;
}

/**
 * Welle durch ein Raster: Elemente mit `data-wave="n"` klappen beim ersten Erscheinen nacheinander auf (n = Schritt).
 * Vorher stehen sie ganz normal da; es wird nichts versteckt.
 */
export function useWave<T extends HTMLElement>(step = 34): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || calm()) return;
    return onEnter(box, () => {
      for (const el of box.querySelectorAll<HTMLElement>('[data-wave]')) {
        if (!canAnimate(el)) return;
        el.animate([{ opacity: 0, transform: 'perspective(420px) rotateX(-78deg) scale(0.86)' }, { opacity: 1, offset: 0.45 }, { opacity: 1, transform: 'perspective(420px) rotateX(0deg) scale(1)' }], {
          duration: 620,
          delay: Math.min(24, Number(el.dataset.wave) || 0) * step,
          easing: ease('snap'),
          fill: 'backwards',
        });
      }
    });
  }, [step]);
  return ref;
}

/* ------------------------------------------------------- 3D-Neigung */

/** Karte neigt sich zum Zeiger oder Finger; `--mx/--my` (0…1) lassen einen Glanz mitwandern. */
export function useTilt<T extends HTMLElement>(max = 9): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm()) return;
    let raf = 0;
    let x = 0.5;
    let y = 0.5;
    const paint = () => {
      raf = 0;
      el.style.setProperty('--ry', `${((x - 0.5) * 2 * max).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${((0.5 - y) * 2 * max).toFixed(2)}deg`);
      el.style.setProperty('--mx', x.toFixed(3));
      el.style.setProperty('--my', y.toFixed(3));
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      x = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      y = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
      el.classList.add('tilting');
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const leave = () => {
      x = 0.5;
      y = 0.5;
      el.classList.remove('tilting');
      if (!raf) raf = requestAnimationFrame(paint);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointercancel', leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointercancel', leave);
    };
  }, [max]);
  return ref;
}

/** Ebenen eines Bildes verschieben sich mit der Maus über dem nächsten Vorfahren `host` (setzt dort `--mx/--my`). */
export function useParallax<T extends HTMLElement>(host: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current?.closest<HTMLElement>(host);
    if (!el || calm()) return;
    let raf = 0;
    let at: { x: number; y: number } | null = null;
    const paint = () => {
      raf = 0;
      if (at) {
        el.style.setProperty('--mx', at.x.toFixed(3));
        el.style.setProperty('--my', at.y.toFixed(3));
      } else {
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
      }
    };
    const set = (next: typeof at) => {
      at = next;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      set({ x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))), y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height))) });
    };
    const leave = () => set(null);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [host]);
  return ref;
}

/* ---------------------------------------------------- Kreis-Überblendung */

/** Neuer Zustand breitet sich als Kreis vom angetippten Punkt aus (Wechsel des Tischdesigns); ohne Unterstützung sofort. */
export function reveal(x: number, y: number, run: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (!doc.startViewTransition || calm() || document.visibilityState !== 'visible') {
    run();
    return;
  }
  const html = document.documentElement;
  html.dataset.vt = 'reveal';
  const t = doc.startViewTransition(() => flushSync(run));
  const done = () => {
    if (html.dataset.vt === 'reveal') delete html.dataset.vt;
  };
  t.ready
    .then(() => {
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      html.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r.toFixed(0)}px at ${x}px ${y}px)`] }, { duration: 900, easing: 'cubic-bezier(0.35, 0, 0.15, 1)', pseudoElement: '::view-transition-new(root)' });
    })
    .catch(() => undefined);
  t.finished.then(done, done);
}
