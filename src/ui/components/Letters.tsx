/** Schrift aus einzelnen Metallbuchstaben: Sie kippen nacheinander ins Bild, dann läuft ein Glanz darüber. */
import type { CSSProperties } from 'react';
import { cx } from './ui';

export function Letters({ text, color, delay = 0, step = 42, className }: { text: string; color: string; /** ms bis zum ersten Buchstaben */ delay?: number; step?: number; className?: string }) {
  let i = 0;
  return (
    <span className={cx('l3d', className)} style={{ '--c': color, '--d': `${delay}ms`, '--step': `${step}ms` } as CSSProperties}>
      {text.split(' ').map((word, w) => (
        <span key={w}>
          {w > 0 && ' '}
          <span className="inline-block whitespace-nowrap">
            {[...word].map((ch, k) => (
              <span key={k} className="l3" data-c={ch} style={{ '--i': i++ } as CSSProperties}>
                <span>{ch}</span>
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}
