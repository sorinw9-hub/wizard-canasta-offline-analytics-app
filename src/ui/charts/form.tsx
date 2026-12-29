/** Formbarometer: Alle starten in der Mitte (50) und gleiten zu ihrer aktuellen Form. */
import { FORM_DELTA, FORM_START, type FormRow } from '../../analytics/crossAnalytics';
import type { Player } from '../../domain/types';
import { Avatar, fmtNum } from '../components/ui';
import { IconFlame } from '../components/icons';
import { useEntered } from '../motion';
import { openPlayer } from '../nav';
import { useSize } from './core';

const PIN = 38;
const LOW = FORM_START - FORM_DELTA;
const HIGH = FORM_START + FORM_DELTA;

/** Reihe je Person, damit sich Köpfe mit ähnlicher Form nicht verdecken (unterste freie Reihe) */
export function pinRows(xs: readonly number[], gap: number): number[] {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const ends: number[] = [];
  const out = new Array<number>(xs.length).fill(0);
  for (const [x, i] of order) {
    let r = ends.findIndex((e) => x - e >= gap);
    if (r < 0) r = ends.length;
    ends[r] = x;
    out[i] = r;
  }
  return out;
}

export function FormBarometer({ rows, players }: { rows: FormRow[]; players: Map<string, Player> }) {
  const [ref, w] = useSize<HTMLDivElement>();
  const on = useEntered(ref);
  const inner = Math.max(0, w - PIN);
  const x = (v: number) => PIN / 2 + (inner * v) / 100;
  const lanes = pinRows(rows.map((r) => x(r.now)), PIN + 2);
  const depth = Math.max(1, ...lanes.map((l) => l + 1));
  const top = depth * (PIN + 6) + 6;
  return (
    <div ref={ref} className="relative" style={{ height: top + 44 }} role="img" aria-label={`Formbarometer: ${rows.map((r) => `${players.get(r.playerId)?.name ?? '?'} ${fmtNum(r.now, 0)}`).join(', ')}`}>
      {w > 0 && (
        <>
          <span
            className="absolute inset-x-0 h-3.5 rounded-full"
            style={{ top, background: `linear-gradient(90deg, var(--color-form-lo), color-mix(in oklab, var(--color-form-lo) 45%, var(--color-raised)) ${LOW}%, var(--color-raised) 46%, var(--color-raised) 54%, color-mix(in oklab, var(--color-form-hi) 45%, var(--color-raised)) ${HIGH}%, var(--color-form-hi))`, boxShadow: 'inset 0 1px 2px rgb(0 0 0 / 0.4)' }}
          />
          {[LOW, FORM_START, HIGH].map((v) => (
            <span key={v} className="absolute w-px bg-ink/45" style={{ left: x(v), top: top - 3, height: 20 }} />
          ))}
          {(
            [
              [LOW / 2, 'Formtief'],
              [FORM_START, 'wie erwartet'],
              [(100 + HIGH) / 2, 'Topform'],
            ] as const
          ).map(([v, l]) => (
            <span key={l} className="absolute -translate-x-1/2 text-xs whitespace-nowrap text-muted" style={{ left: x(v), top: top + 22 }}>
              {l}
            </span>
          ))}
          {rows.map((r, i) => {
            const p = players.get(r.playerId);
            const up = lanes[i]! * (PIN + 6);
            const now = on ? r.now : FORM_START;
            return (
              <button
                key={r.playerId}
                type="button"
                onClick={() => openPlayer(r.playerId)}
                aria-label={`${p?.name ?? '?'}: Form ${fmtNum(r.now, 0)}, Profil öffnen`}
                className="hit group absolute! left-0 transition-transform duration-[1100ms] ease-snap"
                style={{ top: top - PIN - 6 - up, width: PIN, height: PIN, transform: `translateX(${(x(now) - PIN / 2).toFixed(1)}px)`, transitionDelay: `${i * 70}ms`, zIndex: 10 - lanes[i]! }}
              >
                <span className="absolute left-1/2 w-0.5 -translate-x-1/2 rounded-full" style={{ top: PIN - 2, height: up + 8, background: p?.color ?? 'var(--color-line2)', opacity: 0.55 }} aria-hidden="true" />
                <span className="press relative block rounded-full">
                  <Avatar player={p} size={PIN} solid className="ring-2 ring-panel" />
                </span>
                {r.status === 'hot' && <IconFlame size={17} className="absolute -top-2 -right-1.5 text-warn" />}
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}
