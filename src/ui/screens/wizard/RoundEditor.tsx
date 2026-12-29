/** Nachträgliche Korrektur einer Runde: Ansagen, Stiche, Wolke und Trumpf. */
import { useState } from 'react';
import type { Player, WizardGame, WizardRound } from '../../../domain/types';
import { bidOrder, cardsInRound, dealerOf, roundCloud, wizardScore } from '../../../engine/wizard';
import { updateGame } from '../../../store/store';
import { editRound } from '../../../store/transitions';
import { Avatar, Badge, Button, cx, fmtSigned, Sheet, toast } from '../../components/ui';
import { IconCloud } from '../../components/icons';
import { Num } from '../../motion';
import { haptic } from '../../platform';
import { MiniStep, TrumpPicker } from './parts';

/** Wolke je Sitz: Tippen wechselt zwischen „ohne“, „um 1 erhöht“ und „um 1 gesenkt“. Die Ansage bleibt die gewertete. */
function CloudCycle({ bid, cloud, k, name, onChange }: { bid: number; cloud: number; k: number; name: string; onChange: (c: number) => void }) {
  const opts = [0, 1, -1].filter((c) => c === 0 || (bid - c >= 0 && bid - c <= k));
  return (
    <button
      type="button"
      onClick={() => {
        haptic('tap');
        onChange(opts[(opts.indexOf(cloud) + 1) % opts.length]!);
      }}
      aria-label={`Wolke für ${name}: ${cloud ? `angesagt ${bid - cloud}, gewertet ${bid}` : 'keine'}`}
      className={cx('press flex h-[46px] w-full items-center justify-center gap-1.5 px-2 text-sm font-semibold tnum', cloud ? 'opt opt-on' : 'well text-dim')}
    >
      <IconCloud size={16} />
      {cloud ? `${bid - cloud} → ${bid}` : 'ohne'}
    </button>
  );
}

export function RoundEditor({ game, index, onClose, players }: { game: WizardGame; index: number; onClose: () => void; players: Map<string, Player> }) {
  const orig = game.rounds[index]!;
  const n = game.seats.length;
  const k = cardsInRound(index);
  const [rd, setRd] = useState<WizardRound>(() => ({ ...orig, bids: [...orig.bids], tricks: [...orig.tricks], cloud: roundCloud(orig, n) ?? new Array<number>(n).fill(0) }));
  const [errors, setErrors] = useState<string[]>([]);
  const dealer = dealerOf(game.config.firstDealer, n, index);
  const order = bidOrder(n, dealer);
  const cloud = rd.cloud!;
  const tSum = rd.tricks.reduce((a, b) => a + b, 0);
  const missing = k - tSum;
  const at = (arr: number[], seat: number, v: number) => arr.map((y, i) => (i === seat ? v : y));
  const clamp = (v: number) => Math.max(0, Math.min(k, v));
  const setBid = (seat: number, v: number) =>
    setRd((x) => {
      const b = clamp(v);
      const c = x.cloud![seat]!;
      return { ...x, bids: at(x.bids, seat, b), cloud: b - c < 0 || b - c > k ? at(x.cloud!, seat, 0) : x.cloud };
    });
  // Wer die Stiche selbst anfasst, weiß es besser als die Schätzung vom Zettel
  const setTricks = (seat: number, v: number) => setRd((x) => ({ ...x, tricks: at(x.tricks, seat, clamp(v)), estimated: undefined }));
  const save = () => {
    const { cloud: c, estimated, ...rest } = rd;
    const res = editRound(game, index, { ...rest, ...(c!.some((v) => v !== 0) ? { cloud: c } : {}), ...(estimated ? { estimated: true } : {}) });
    if ('errors' in res) {
      setErrors(res.errors);
      haptic('error');
      return;
    }
    updateGame<WizardGame>(game.id, () => res.game);
    haptic('success');
    toast(`Runde ${index + 1} aktualisiert – alle Folgewerte neu berechnet`, 'pos');
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Runde ${index + 1} korrigieren (${k} ${k === 1 ? 'Karte' : 'Karten'})`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="wizard" onClick={save}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <div className="notice font-semibold tnum" style={{ '--c': missing === 0 ? 'var(--color-pos)' : missing > 0 ? 'var(--color-warn)' : 'var(--color-neg)' } as React.CSSProperties}>
          Σ Stiche {tSum} / {k}
          {missing === 1 ? ' · ein Stich ohne Gewinner (Bombe)' : missing > 1 ? ` · ${missing} Stiche fehlen, eine Bombe erklärt nur einen` : missing < 0 ? ` · ${-missing} zu viel` : ''}
        </div>
        {rd.estimated && (
          <div className="well flex flex-wrap items-center gap-2 px-3 py-2 text-sm text-muted">
            <span className="min-w-48 flex-1">Die Stiche sind geschätzt: Zu den Punkten vom Zettel passten mehrere Verteilungen.</span>
            <Button size="sm" onClick={() => setRd((x) => ({ ...x, estimated: undefined }))}>
              Stimmt so
            </Button>
          </div>
        )}
        {order.map((s) => {
          const name = players.get(game.seats[s]!)?.name ?? '?';
          return (
            <div key={s} className="rounded-xl p-2.5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.08)]" style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${players.get(game.seats[s]!)?.color ?? '#64748B'} 22%, var(--color-surface)), var(--color-surface) 60%)` }}>
              <div className="flex items-center gap-2">
                <Avatar player={players.get(game.seats[s]!)} size={30} solid />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                {s === dealer && <Badge tone="wiz">Geber</Badge>}
                <Num value={wizardScore(rd.bids[s]!, rd.tricks[s]!)} format={(v) => fmtSigned(v)} className={cx('num text-right text-lg', rd.bids[s] === rd.tricks[s] ? 'text-pos' : 'text-neg')} />
              </div>
              <div className="mt-1 flex items-end gap-2">
                <MiniStep label="Ansage" value={rd.bids[s]!} onChange={(v) => setBid(s, v)} max={k} />
                <MiniStep label="Stiche" value={rd.tricks[s]!} onChange={(v) => setTricks(s, v)} max={k} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:max-w-40">
                  <span className="text-2xs text-dim">Wolke</span>
                  <CloudCycle bid={rd.bids[s]!} cloud={cloud[s]!} k={k} name={name} onChange={(c) => setRd((x) => ({ ...x, cloud: at(x.cloud!, s, c) }))} />
                </div>
              </div>
            </div>
          );
        })}
        <p className="px-1 text-xs leading-relaxed text-dim">„Ansage“ ist die gewertete Ansage. Wurde sie durch die Wolke geändert, tippe auf das Wolken-Feld: „1 → 2“ heißt angesagt 1, gewertet 2.</p>
        {game.config.trackTrump && <TrumpPicker value={rd.trump} onChange={(t) => setRd((x) => ({ ...x, trump: t }))} />}
        {errors.length > 0 && <div className="notice" style={{ '--c': 'var(--color-neg)' } as React.CSSProperties}>{errors.join(' · ')}</div>}
      </div>
    </Sheet>
  );
}
