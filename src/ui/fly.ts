/**
 * Kleine Bewegungen über der Oberfläche: Jetons fliegen von der Taste zum Platz, Funken sprühen an einem Element.
 * Alles läuft nur über Lage und Deckkraft und liegt über der Seite, ohne Eingaben aufzuhalten.
 */
import { calm } from './motion';
import { viewTop } from './shelf';

function layer(): HTMLElement {
  let el = document.getElementById('fly');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fly';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;inset:0;z-index:70;pointer-events:none;overflow:clip';
    document.body.appendChild(el);
  }
  return el;
}

/** Punkte einer Wurfbahn: Bogen nach oben, dabei größer und drehend. Ergebnis sind Keyframes relativ zum Ziel. */
export function arc(dx: number, dy: number, opts: { lift?: number; spin?: number; grow?: number; steps?: number; size?: number } = {}): Keyframe[] {
  const dist = Math.hypot(dx, dy);
  const { lift = Math.min(130, dist * 0.32), spin = 0, grow = 0.4, steps = 14, size = 1 } = opts;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const up = Math.sin(Math.PI * t);
    return {
      offset: t,
      transform: `translate(${(dx * (1 - t)).toFixed(1)}px, ${(dy * (1 - t) - up * lift).toFixed(1)}px) rotate(${(spin * (1 - t)).toFixed(1)}deg) scale(${((size + (1 - size) * t) * (1 + grow * up)).toFixed(3)})`,
    };
  });
}

/** Wirft eine Kopie von `to` aus der Richtung von `from` an ihren Platz; das Original erscheint erst bei der Landung. */
export function throwTo(from: DOMRect, to: Element | null, opts: { spin?: number; ms?: number; /** Größe beim Abwurf im Verhältnis zum Ziel */ size?: number; land?: () => void } = {}): void {
  if (!to || calm() || typeof to.animate !== 'function') {
    opts.land?.();
    return;
  }
  const r = to.getBoundingClientRect();
  if (!r.width || r.bottom < 0 || r.top > window.innerHeight) {
    opts.land?.();
    return;
  }
  const { spin = -540, ms = 520, size = 1 } = opts;
  const ghost = to.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-chip');
  ghost.classList.remove('pop-in');
  ghost.style.cssText += `;position:absolute;left:${r.left}px;top:${r.top}px;margin:0;will-change:transform`;
  layer().appendChild(ghost);
  const fly = ghost.animate(arc(from.left + from.width / 2 - r.left - r.width / 2, from.top + from.height / 2 - r.top - r.height / 2, { spin, size }), { duration: ms, easing: 'cubic-bezier(0.35, 0.1, 0.35, 1)', fill: 'both' });
  const hide = to.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ms + 80, fill: 'both' });
  const done = () => {
    ghost.remove();
    hide.cancel();
    to.animate([{ transform: 'scale(1.22, 0.8)' }, { transform: 'scale(0.92, 1.1)', offset: 0.35 }, { transform: 'scale(1.05, 0.97)', offset: 0.65 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    opts.land?.();
  };
  fly.onfinish = done;
  fly.oncancel = done;
}

/** Funken springen aus der Mitte eines Elements. Über die festen Zeilen am Seitenkopf fliegen sie nicht: Dort sollen die Kategorien frei bleiben. */
export function sparks(el: Element | null, colors: readonly string[], opts: { n?: number; reach?: number; delay?: number } = {}): void {
  if (!el || calm()) return;
  const r = el.getBoundingClientRect();
  const top = viewTop(el);
  if (!r.width || r.bottom < top || r.top > window.innerHeight) return;
  const { n = 14, reach = r.width * 0.95, delay = 0 } = opts;
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;inset:${top}px 0 0;overflow:clip`;
  layer().appendChild(box);
  let left = n;
  const gone = () => --left || box.remove();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    const a = (i / n) * Math.PI * 2 + (i % 3) * 0.21;
    const d = reach * (0.72 + 0.5 * (((i * 37) % 10) / 10));
    const long = i % 2 === 0;
    s.style.cssText = `position:absolute;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2 - top}px;width:${long ? 3 : 5}px;height:${long ? 13 : 5}px;margin:${long ? '-6px 0 0 -1.5px' : '-2.5px 0 0 -2.5px'};border-radius:9px;background:${colors[i % colors.length] ?? '#fff'};opacity:0;will-change:transform`;
    box.appendChild(s);
    const turn = (a * 180) / Math.PI + 90;
    const at = (k: number) => `translate(${(Math.cos(a) * d * k).toFixed(1)}px, ${(Math.sin(a) * d * k + k * k * 16).toFixed(1)}px) rotate(${turn.toFixed(0)}deg)`;
    const go = s.animate(
      [
        { transform: `${at(0.3)} scale(0.4)`, opacity: 1 },
        { transform: `${at(0.86)} scale(1)`, opacity: 1, offset: 0.45 },
        { transform: `${at(1.08)} scale(0.2)`, opacity: 0 },
      ],
      { duration: 620 + (i % 4) * 70, delay, easing: 'cubic-bezier(0.15, 0.75, 0.3, 1)', fill: 'backwards' },
    );
    go.onfinish = gone;
    go.oncancel = gone;
  }
}

/**
 * Ein Tipp schickt eine Lichtwelle vom Finger aus über die Taste. Gezeichnet wird über der Seite, die Taste selbst bleibt unberührt;
 * verschwindet sie durch den Tipp, verschwindet auch das Licht.
 */
export function startRipples(): () => void {
  const onClick = (e: MouseEvent) => {
    if (!(e.target instanceof Element) || calm() || (!e.clientX && !e.clientY)) return;
    const el = e.target.closest<HTMLElement>('.press');
    if (!el || typeof el.animate !== 'function') return;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const reach = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
    const box = document.createElement('i');
    box.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(el).borderRadius};overflow:hidden`;
    const wave = document.createElement('i');
    wave.style.cssText = `position:absolute;left:${x - reach}px;top:${y - reach}px;width:${2 * reach}px;height:${2 * reach}px;border-radius:50%;background:radial-gradient(closest-side, rgb(255 255 255 / 0.1), rgb(255 255 255 / 0.26) 74%, transparent)`;
    box.appendChild(wave);
    layer().appendChild(box);
    const go = wave.animate([{ transform: 'scale(0.12)', opacity: 1 }, { transform: 'scale(1.06)', opacity: 0 }], { duration: Math.min(720, 380 + reach * 1.1), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
    const end = () => box.remove();
    go.onfinish = end;
    go.oncancel = end;
    for (const t of [40, 110, 200]) setTimeout(() => !el.isConnected && go.cancel(), t);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
