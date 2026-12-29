/** Datum und Uhrzeit einer Partie eingeben (Nachtrag, nachträgliche Korrektur). */
import { useState } from 'react';
import type { Game } from '../../domain/types';
import { gameTime } from '../../analytics/prepare';
import { setGameDate } from '../../store/store';
import { Button, Sheet, toast } from './ui';
import { haptic } from '../platform';

const pad = (n: number) => String(n).padStart(2, '0');
/** Zeitpunkt → Wert für <input type="datetime-local"> (Ortszeit) */
export const toLocalInput = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (s: string): number | null => {
  const t = new Date(s).getTime();
  return s && Number.isFinite(t) ? t : null;
};

export function DateTimeField({ label, value, onChange, max }: { label: string; value: string; onChange: (v: string) => void; max?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <input
        type="datetime-local"
        value={value}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full min-w-0 appearance-none well px-3 text-left text-ink outline-none [color-scheme:dark] focus:border-wiz/60"
      />
    </label>
  );
}

export function GameDateSheet({ game, onClose }: { game: Game; onClose: () => void }) {
  const [value, setValue] = useState(() => toLocalInput(gameTime(game)));
  const t = fromLocalInput(value);
  const future = t !== null && t > Date.now() + 60_000;
  return (
    <Sheet
      open
      onClose={onClose}
      title="Wann wurde gespielt?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            disabled={t === null || future}
            onClick={() => {
              setGameDate(game.id, t!);
              haptic('success');
              toast('Datum geändert – Verlauf und Elo neu sortiert', 'pos');
              onClose();
            }}
          >
            Speichern
          </Button>
        </>
      }
    >
      <DateTimeField label={game.status === 'finished' ? 'Ende der Partie' : 'Gespielt am'} value={value} onChange={setValue} max={toLocalInput(Date.now())} />
      {future && <p className="mt-2 text-xs text-warn">Der Zeitpunkt liegt in der Zukunft.</p>}
      <p className="mt-3 text-xs leading-relaxed text-dim">Das Datum bestimmt die Reihenfolge im Verlauf und in der Elo-Berechnung. Der zugeordnete Spielabend ändert sich dadurch nicht.</p>
    </Sheet>
  );
}
