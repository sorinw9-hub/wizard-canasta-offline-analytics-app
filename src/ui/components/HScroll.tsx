import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconChevronRight } from './icons';
import { cx } from './ui';

/**
 * Waagerecht scrollbarer Bereich mit Hinweis: Solange rechts noch etwas liegt, blendet der Rand aus und ein Pfeil
 * (antippbar) zeigt, dass es weitergeht. Ohne Überlauf ist nichts davon zu sehen.
 */
export function HScroll({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 8);
      el.toggleAttribute('data-scrolled', el.scrollLeft > 2);
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', check);
      ro?.disconnect();
    };
  }, []);
  return (
    <div className={cx('relative', className)}>
      <div ref={ref} className={cx('overflow-x-auto no-scrollbar', more && 'fade-right')}>
        {children}
      </div>
      {more && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Weitere Spalten zeigen"
          onClick={() => ref.current?.scrollBy({ left: ref.current.clientWidth * 0.6, behavior: 'smooth' })}
          className="press float pop-in hit absolute top-1 right-1 z-[3] flex h-8 w-8 items-center justify-center rounded-full text-ink"
        >
          <IconChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
