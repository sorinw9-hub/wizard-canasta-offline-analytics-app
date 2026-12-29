/** Spielabend umbenennen, Datum und Saison ändern oder löschen (die Partien bleiben erhalten). */
import { useState } from 'react';
import { count, sessionName } from '../../analytics/format';
import type { GameSession } from '../../domain/types';
import { deleteSession, updateSession, useStore } from '../../store/store';
import { haptic } from '../platform';
import { IconTrash } from './icons';
import { Button, Sheet, TextField, toast } from './ui';

export function SessionSheet({ session, onClose }: { session: GameSession; onClose: () => void }) {
  const games = useStore((s) => s.games);
  const n = games.filter((g) => g.sessionId === session.id).length;
  const [name, setName] = useState(sessionName(session.name));
  const [date, setDate] = useState(session.date);
  const [season, setSeason] = useState(session.season ?? '');
  const [confirm, setConfirm] = useState(false);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(`${date}T12:00:00`).getTime());
  return (
    <Sheet
      open
      onClose={onClose}
      title="Spielabend bearbeiten"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            disabled={!name.trim() || !dateOk}
            onClick={() => {
              updateSession(session.id, { name, date, season });
              haptic('success');
              toast('Spielabend gespeichert', 'pos');
              onClose();
            }}
          >
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="Name" value={name} onChange={setName} maxLength={60} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Datum" type="date" value={date} onChange={setDate} />
          <TextField label="Saison (optional)" value={season} onChange={setSeason} placeholder="z. B. 2026" maxLength={40} />
        </div>
        <p className="text-xs leading-relaxed text-dim">Zugeordnet: {count(n, 'Partie', 'Partien')}. Wann eine Partie gespielt wurde, änderst du in der Partie selbst.</p>
        {confirm ? (
          <div className="notice" style={{ '--c': 'var(--color-neg)' } as React.CSSProperties}>
            <p className="text-sm text-ink">Spielabend löschen? {n > 0 ? 'Die Partien bleiben erhalten, gehören dann aber zu keinem Abend mehr.' : 'Es ist keine Partie zugeordnet.'}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button onClick={() => setConfirm(false)}>Behalten</Button>
              <Button
                variant="danger"
                onClick={() => {
                  deleteSession(session.id);
                  toast('Spielabend gelöscht, Partien bleiben erhalten');
                  onClose();
                }}
              >
                Löschen
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" className="self-start text-neg" icon={<IconTrash size={18} />} onClick={() => setConfirm(true)}>
            Spielabend löschen
          </Button>
        )}
      </div>
    </Sheet>
  );
}
