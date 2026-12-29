/** Wahl zwischen Spielen: Die farbige Pille gleitet unter das gewählte Zeichen. */
import { useRef, type ReactNode } from 'react';
import { haptic } from '../platform';
import { IconCards, IconWizardHat } from './icons';
import { cx, usePill } from './ui';

export interface PlayOption<T extends string> {
  value: T;
  label: string;
  color: string;
  Icon: (p: { size?: number }) => ReactNode;
}

export const PLAY = {
  wizard: { value: 'wizard', label: 'Wizard', color: '#6a4df0', Icon: IconWizardHat },
  canasta: { value: 'canasta', label: 'Canasta', color: '#0b8193', Icon: IconCards },
} as const;

export function Plays<T extends string>({ value, onChange, options, label = 'Spiel', className }: { value: T; onChange: (v: T) => void; options: readonly PlayOption<T>[]; label?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const pill = usePill(box, '[aria-checked="true"]', value);
  return (
    <div ref={box} className={cx('plays well', className)} role="radiogroup" aria-label={label} style={{ '--c': options.find((t) => t.value === value)?.color } as React.CSSProperties}>
      {pill && <span className="pill absolute top-0 left-0" style={pill} aria-hidden="true" />}
      {options.map(({ value: v, label: text, Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          className="play press"
          onClick={() => {
            haptic('tap');
            // Ein Tipp auf die schon gewählte Seite soll keinen Wechsel in sich selbst auslösen
            if (v !== value) onChange(v);
          }}
        >
          <Icon size={18} />
          {text}
        </button>
      ))}
    </div>
  );
}
