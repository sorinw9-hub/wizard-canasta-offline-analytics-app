import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { calm, ease } from './motion';

export type Route =
  | { name: 'home' }
  | { name: 'new'; type: 'wizard' | 'canasta'; back?: boolean }
  | { name: 'live'; id: string }
  | { name: 'history' }
  | { name: 'game'; id: string }
  | { name: 'analytics' }
  | { name: 'players' }
  | { name: 'player'; id: string }
  | { name: 'settings' };

const KEY = 'stichwerk.route';
let route: Route = (() => {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Route | null;
    return r && typeof r === 'object' && 'name' in r ? r : { name: 'home' };
  } catch {
    return { name: 'home' };
  }
})();
/** Was gerade gezeichnet ist (beim Seitenwechsel folgt es der Route um ein Bild) */
let shown: Route = route;
const ls = new Set<() => void>();
/** In-Memory-Verlauf für „Zurück“ (Profil → Partie → zurück zum Profil). */
let stack: Route[] = [];
const MAX_STACK = 40;

const same = (a: Route, b: Route) => JSON.stringify(a) === JSON.stringify(b);

/* ------------------------------------------------------- Seitenwechsel */

type Dir = 'forward' | 'back' | 'tab';
interface Transition {
  finished: Promise<void>;
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
  skipTransition(): void;
}

let lastTap: Element | null = null;
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => (lastTap = e.target instanceof Element ? e.target : null), { capture: true, passive: true });

const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
};
/** Das passende Element an der angetippten Stelle, sonst das erste sichtbare */
const pick = (sel: string): HTMLElement | null =>
  lastTap?.closest('button, a, [role="button"]')?.querySelector<HTMLElement>(sel) ?? [...document.querySelectorAll<HTMLElement>(sel)].find(onScreen) ?? null;
const hero = (kind: string) => document.querySelector<HTMLElement>(`[data-hero="${kind}"]`);

/** Element, das beim Wechsel von der einen auf die andere Seite „mitwandert“ (Spielerbild, Titelbild) */
function shared(a: Route, b: Route): { name: string; from: HTMLElement | null; to: () => HTMLElement | null } | null {
  if (b.name === 'player' && a.name !== 'player') return { name: 'hero-avatar', from: pick(`[data-avatar="${CSS.escape(b.id)}"]`), to: () => hero('avatar') };
  if (a.name === 'player' && b.name !== 'player') return { name: 'hero-avatar', from: hero('avatar'), to: () => pick(`[data-avatar="${CSS.escape(a.id)}"]`) };
  if (b.name === 'new') return { name: 'hero-cover', from: pick(`[data-cover="${b.type}"]`), to: () => hero('cover') };
  if (a.name === 'new' && b.name === 'home') return { name: 'hero-cover', from: hero('cover'), to: () => pick(`[data-cover="${a.type}"]`) };
  return null;
}

type ViewDoc = Document & { startViewTransition(cb: () => void): Transition };
const still = () => typeof document === 'undefined' || calm() || document.visibilityState !== 'visible';
const viewDoc = (): ViewDoc | null => (still() || !('startViewTransition' in document) ? null : (document as unknown as ViewDoc));
const IN: Record<Dir, string> = { forward: 'translateX(56px)', back: 'translateX(-56px)', tab: 'translateY(18px) scale(0.99)' };
/** Der neue Stand gleitet selbst herein */
const glide = (el: Element | null, dir: Dir, from = 0) => el?.animate?.({ opacity: [from, 1], transform: [IN[dir], 'none'] }, { duration: 420, easing: ease('soft') });

let running = 0;
/**
 * Nur der alte Stand wird fotografiert (Name „page“) und gleitet als Bild hinaus. Der neue ist von Anfang an echt:
 * Fotografierte Elemente nehmen keine Eingaben an, ein schnelles zweites Tippen ginge sonst verloren.
 * `el`: was hinausgleitet, `run`: baut den neuen Stand, `after`: läuft direkt danach und liefert, was am Ende aufzuräumen ist.
 */
function leave(el: HTMLElement | null, dir: Dir, run: () => void, after?: (current: boolean) => (() => void) | undefined) {
  const doc = viewDoc();
  if (!doc) {
    run();
    after?.(true);
    return;
  }
  const root = document.documentElement;
  const id = ++running;
  let clear: (() => void) | undefined;
  if (el) {
    el.style.viewTransitionName = 'page';
    root.style.setProperty('--vt-h', `${Math.round(window.innerHeight - el.getBoundingClientRect().top)}px`);
  }
  root.dataset.vt = dir;
  const t = doc.startViewTransition(() => {
    if (el) el.style.viewTransitionName = '';
    flushSync(run);
    clear = after?.(id === running);
  });
  // Solange das Bild entsteht, landet jedes Tippen auf <html>. Auf Navigation und Umschalter wird es danach nachgeholt,
  // auf „Zurück“ nur beim Öffnen einer Seite: Wer es doppelt antippt, soll nicht zwei Seiten zurückspringen.
  const again = `nav button, [role="radio"]${dir === 'forward' ? ', .go-back' : ''}`;
  let missed: [number, number] | null = null;
  const note = (e: MouseEvent) => {
    if (e.target === root) missed = [e.clientX, e.clientY];
  };
  root.addEventListener('click', note, true);
  const quiet = () => undefined;
  t.ready.catch(quiet).then(() => {
    root.removeEventListener('click', note, true);
    if (missed) document.elementFromPoint(...missed)?.closest<HTMLElement>(again)?.click();
  });
  t.updateCallbackDone.catch(quiet);
  t.finished.catch(quiet).then(() => {
    clear?.();
    if (id === running) delete root.dataset.vt;
  });
}

const pageEl = () => document.querySelector<HTMLElement>('.vt-page');

function show(dir: Dir, cut: boolean) {
  const from = shown;
  const run = () => {
    shown = route;
    ls.forEach((l) => l());
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };
  if (cut || same(from, route) || still()) {
    run();
    return;
  }
  const pair = viewDoc() && shared(from, route);
  if (pair?.from) pair.from.style.viewTransitionName = pair.name;
  leave(pageEl(), dir, run, (current) => {
    glide(pageEl(), dir);
    if (!pair?.from) return undefined;
    pair.from.style.viewTransitionName = '';
    const target = current ? pair.to() : null;
    if (!target) return undefined;
    target.style.viewTransitionName = pair.name;
    return () => (target.style.viewTransitionName = '');
  });
}

/**
 * Inhalt innerhalb einer Seite wechseln (z. B. Wizard → Canasta in Analytics); Kopf und Auswahl bleiben stehen.
 * Der alte Inhalt bleibt sichtbar, bis der neue fertig gezeichnet ist.
 */
export function swap(el: HTMLElement | null, dir: 'forward' | 'back', update: () => void) {
  if (!el || still()) {
    update();
    return;
  }
  const box = el.closest('.scroll-y');
  // Weiter unten in der Seite läge das Bild des alten Inhalts über dem Kopf: dann gleitet nur der neue herein
  const deep = !!box && box.scrollTop > 6;
  const run = () => {
    flushSync(update);
    box?.scrollTo({ top: 0 });
  };
  if (deep) {
    run();
    glide(el, dir, 0.4);
  } else leave(el, dir, run, () => void glide(el, dir));
}

function set(r: Route, dir: Dir, cut = false) {
  route = r;
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* privater Modus */
  }
  show(dir, cut);
}

/** Navigation; reset = Tab-Wechsel (leert den Verlauf), cut = ohne Übergang, weil etwas anderes den Wechsel verdeckt. */
export function navigate(r: Route, opts?: { reset?: boolean; replace?: boolean; cut?: boolean }) {
  if (opts?.reset) stack = [];
  else if (!opts?.replace && !same(route, r)) stack = [...stack, route].slice(-MAX_STACK);
  set(r, opts?.reset || opts?.replace ? 'tab' : 'forward', opts?.cut);
}

/** Tipp auf den schon offenen Reiter: an den Anfang der Seite, dort steht auch die weggefaltete Spielwahl wieder */
export const toTop = () => document.querySelector('.vt-page .page-body')?.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });

/** Zurück zur vorherigen Ansicht, sonst zum Fallback. */
export function goBack(fallback: Route) {
  const prev = stack[stack.length - 1];
  stack = stack.slice(0, -1);
  set(prev ?? fallback, 'back');
}

export const openPlayer = (id: string) => navigate({ name: 'player', id });
export const openGame = (id: string) => navigate({ name: 'game', id });

export const currentRoute = (): Route => route;

export const useRoute = () =>
  useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => shown,
    () => shown,
  );
