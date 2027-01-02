import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { LIGHTS, useAmbient, type Light } from '../ambient';
import { cx, IconButton } from './ui';
import { IconChevronLeft } from './icons';

/** Feste Zeilen unter dem Kopf. `fold` schiebt sich beim Scrollen unter den Kopf, `bar` bleibt stehen. */
export interface Shelf {
  fold?: ReactNode;
  bar?: ReactNode;
}

/**
 * Seitenrahmen: Kopf + eigener Scrollbereich, dahinter das Licht der Seite.
 * Im Regal stehen Zeilen, die immer sichtbar bleiben. Der Inhalt läuft an seiner Unterkante weich aus und liegt nie dahinter.
 */
export function Page({
  title,
  subtitle,
  back,
  actions,
  children,
  bodyClass,
  noScroll,
  accent,
  lights,
  shelf,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: () => void;
  actions?: ReactNode;
  children: ReactNode;
  bodyClass?: string;
  noScroll?: boolean;
  accent?: 'wiz' | 'can';
  /** eigenes Licht statt des Standards */
  lights?: Light[];
  shelf?: Shelf;
}) {
  const body = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const rack = useRef<HTMLDivElement>(null);
  const fold = useRef<HTMLDivElement>(null);
  useAmbient(lights ?? (accent === 'wiz' ? LIGHTS.wizard : accent === 'can' ? LIGHTS.canasta : back ? LIGHTS.calm : LIGHTS.home));
  const shelved = !!shelf;
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || noScroll) return;
    let on: boolean | null = null;
    let full = 0;
    let top = 0;
    let was = -1;
    const check = () => {
      const y = el.scrollTop;
      if (y > 6 !== on) {
        on = y > 6;
        el.classList.toggle('fade-top', on);
        head.current?.toggleAttribute('data-scrolled', on);
        rack.current?.toggleAttribute('data-scrolled', on);
      }
      const up = Math.max(0, Math.min(y, top));
      if (!rack.current || up === was) return;
      was = up;
      rack.current.style.transform = up ? `translateY(${-up}px)` : '';
      el.style.setProperty('--edge', `${full - up}px`);
      if (!fold.current) return;
      fold.current.style.opacity = String(Math.max(0, 1 - up / Math.max(1, top * 0.72)));
      fold.current.style.visibility = up >= top && top > 0 ? 'hidden' : '';
    };
    const measure = () => {
      full = rack.current?.offsetHeight ?? 0;
      top = fold.current?.offsetHeight ?? 0;
      el.style.setProperty('--shelf', `${full}px`);
      el.style.setProperty('--fold', `${top}px`);
      was = -1;
      check();
    };
    measure();
    el.addEventListener('scroll', check, { passive: true });
    const ro = rack.current && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (rack.current) ro?.observe(rack.current);
    return () => {
      el.removeEventListener('scroll', check);
      ro?.disconnect();
    };
  }, [noScroll, shelved]);
  return (
    <div className="vt-page flex h-full min-h-0 flex-col">
      <header ref={head} className="page-head safe-top relative z-20 shrink-0">
        <div className="flex min-h-16 items-center gap-2 px-3 safe-x sm:px-5">
          {back && (
            <IconButton label="Zurück" onClick={back} className="go-back -ml-1">
              <IconChevronLeft />
            </IconButton>
          )}
          <div className={cx('min-w-0 flex-1', !back && 'pl-1')}>
            <h1 className={cx('display truncate leading-tight', back ? 'text-[19px]' : 'page-title text-[26px]')}>{title}</h1>
            {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      </header>
      <div className={cx('relative min-h-0 flex-1', shelf && 'overflow-hidden')}>
        {shelf && (
          <div ref={rack} className="shelf">
            {shelf.fold && <div ref={fold}>{shelf.fold}</div>}
            {shelf.bar}
          </div>
        )}
        <div ref={body} className={cx('h-full', !noScroll && 'scroll-y page-body', bodyClass)}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Standard-Inhaltsbreite mit Padding */
export function Content({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto w-full max-w-[1500px] p-3 pb-32 safe-x sm:p-5 sm:pb-32 lg:pb-10', className)}>{children}</div>;
}
