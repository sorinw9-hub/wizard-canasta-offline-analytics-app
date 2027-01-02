/** Bausteine der Wizard-Eingabe: Zahlenleiste, Sitz-Zeile, Stiche-Stepper, Wolke, Trumpf. Der Tisch steht in Table.tsx. */
import type { Player, Trump } from '../../../domain/types';
import { wizardScore } from '../../../engine/wizard';
import { ColorSign } from '../../components/art';
import { Avatar, Badge, Button, cx, fmtSigned } from '../../components/ui';
import { IconCheck, IconCloud, IconLock, IconMinus, IconPlus } from '../../components/icons';
import { haptic } from '../../platform';

export const TRUMP_META: Record<Trump, { label: string; color: string }> = {
  red: { label: 'Rot', color: '#EF4444' },
  yellow: { label: 'Gelb', color: '#EAB308' },
  green: { label: 'Grün', color: '#22C55E' },
  blue: { label: 'Blau', color: '#3B82F6' },
  none: { label: 'Kein Trumpf', color: '#64748B' },
};

/** Trumpf als kleine Karten; die gewählte Karte hebt sich heraus und färbt den Tisch */
export function TrumpPicker({ value, onChange }: { value: Trump | null; onChange: (t: Trump | null) => void }) {
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label="Trumpf">
      <span className="min-w-0 flex-1 truncate text-sm">
        <span className="text-muted">Trumpf</span> <b className={value ? 'text-ink' : 'font-medium text-dim'}>{value ? TRUMP_META[value].label : 'offen'}</b>
      </span>
      {(Object.keys(TRUMP_META) as Trump[]).map((t) => {
        const on = value === t;
        const c = TRUMP_META[t].color;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={TRUMP_META[t].label}
            title={TRUMP_META[t].label}
            onClick={() => {
              haptic('tap');
              onChange(on ? null : t);
            }}
            className="press flex h-12 w-11 items-center justify-center"
          >
            <span
              className={cx('flex h-10 w-7.5 items-center justify-center rounded-[7px] text-white transition-transform duration-500 ease-bounce', on ? '-translate-y-1 scale-110' : value ? 'opacity-45' : 'opacity-90')}
              style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${c} 82%, white), ${c} 55%, color-mix(in oklab, ${c} 70%, black))`, boxShadow: on ? `0 0 0 2px #fff, 0 8px 18px -6px ${c}` : 'inset 0 1px 0 rgb(255 255 255 / 0.4), 0 3px 8px -3px #000' }}
            >
              {t === 'none' ? (
                <svg viewBox="0 0 24 24" width={15} height={15} fill="currentColor" aria-hidden="true">
                  <path d="M5 10.700h14v2.600H5z" />
                </svg>
              ) : (
                <ColorSign color={t} h={21} />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Zahlenleiste 0..k mit gesperrtem Wert (bei k > 8 kompaktes Grid). */
export function NumberPad({ k, value, forbidden, onPick, wide }: { k: number; value: number | null; forbidden: number | null; onPick: (v: number, key: HTMLElement) => void; wide?: boolean }) {
  const cols = k <= (wide ? 8 : 6) ? k + 1 : k <= 11 ? 6 : 7;
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: k + 1 }, (_, v) => {
        const locked = forbidden === v;
        return (
          <button
            key={v}
            type="button"
            disabled={locked}
            aria-label={locked ? `${v} gesperrt` : `${v}`}
            onClick={(e) => {
              haptic('tap');
              onPick(v, e.currentTarget);
            }}
            className={cx(
              'press key num relative flex items-center justify-center rounded-[1.05rem] text-[22px]',
              k > 13 ? 'min-h-12' : 'min-h-14',
              locked ? 'bg-neg/10 text-neg/70 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-neg)_30%,transparent)]' : value === v ? 'key-on btn-wiz' : 'key-up text-ink',
            )}
          >
            {locked ? (
              <span className="flex flex-col items-center leading-none">
                <span className="text-lg line-through">{v}</span>
                <IconLock size={12} className="mt-0.5" />
              </span>
            ) : (
              v
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Stiche der Runde als kleine Karten: vergebene liegen auf, offene sind noch leer */
export function TrickPips({ k, taken }: { k: number; taken: number }) {
  return (
    <span className="flex flex-1 flex-wrap items-center justify-end gap-1" aria-hidden="true">
      {Array.from({ length: k }, (_, i) => (
        <i
          key={i}
          className="block h-[19px] w-[13px] rounded-[3.5px] transition-[background-color,box-shadow,transform] duration-500 ease-bounce"
          style={i < taken ? { background: 'linear-gradient(160deg, #a99bff, #6a4ff5)', boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 0.5)', transform: 'none' } : { background: 'transparent', boxShadow: 'inset 0 0 0 1.5px var(--color-line2)', transform: 'scale(0.9)' }}
        />
      ))}
    </span>
  );
}

export function SeatRow({
  p,
  active,
  dealer,
  right,
  onClick,
  sub,
  here,
}: {
  p?: Player;
  active?: boolean;
  dealer?: boolean;
  right: React.ReactNode;
  onClick?: () => void;
  sub?: React.ReactNode;
  /** diese Zeile soll beim Eingeben sichtbar bleiben */
  here?: boolean;
}) {
  const who = (
    <>
      <Avatar player={p} size={40} solid />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold">
          <span className="truncate">{p?.name ?? '?'}</span>
          {dealer && <Badge tone="wiz">Geber</Badge>}
        </span>
        {sub && <span className="block truncate text-xs text-dim">{sub}</span>}
      </span>
    </>
  );
  // Die ganze Zeile ist antippbar. Für Tastatur und Vorleser ist der Name der Knopf (sein Klick steigt zur Zeile auf),
  // damit die Tasten rechts daneben eigene Knöpfe bleiben.
  return (
    <div
      onClick={onClick}
      data-here={here ? '' : undefined}
      className="well flex min-h-16 items-center gap-3 px-3 transition-[background-color,box-shadow] duration-300"
      style={active ? { background: `color-mix(in oklab, ${p?.color ?? '#7c6cff'} 20%, var(--color-panel))`, boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${p?.color ?? '#7c6cff'} 75%, white 10%)` } : undefined}
    >
      {onClick ? (
        <button type="button" aria-pressed={!!active} className="flex min-w-0 flex-1 items-center gap-3 self-stretch py-1.5 text-left">
          {who}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-3 py-1.5">{who}</span>
      )}
      {right}
    </div>
  );
}

export function TrickStepper({ value, k, onChange, bid }: { value: number | null; k: number; onChange: (v: number) => void; bid: number }) {
  const hit = value !== null && value === bid;
  return (
    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label="Stiche = Ansage"
        onClick={() => {
          haptic('tap');
          onChange(bid);
        }}
        className={cx('press num flex h-12 min-w-12 items-center justify-center rounded-xl px-2 text-[15px]', hit ? 'btn-pos' : 'btn bg-raised text-muted')}
      >
        {hit ? <IconCheck size={20} strokeWidth={3} className="pop-in" /> : `=${bid}`}
      </button>
      <div className="flex items-center rounded-xl bg-black/25 shadow-[inset_0_1px_3px_rgb(0_0_0/0.5)]">
        <button type="button" aria-label="weniger Stiche" disabled={value !== null && value <= 0} className="press flex h-12 w-11 items-center justify-center text-muted disabled:opacity-25" onClick={() => { haptic('tap'); onChange(value === null ? 0 : Math.max(0, value - 1)); }}>
          <IconMinus />
        </button>
        <span className={cx('num w-9 text-center text-[22px]', value === null ? 'text-dim' : hit ? 'text-pos' : 'text-ink')}>{value ?? '–'}</span>
        <button type="button" aria-label="mehr Stiche" disabled={(value ?? 0) >= k} className="press flex h-12 w-11 items-center justify-center text-muted disabled:opacity-25" onClick={() => { haptic('tap'); onChange(Math.min(k, value === null ? 1 : value + 1)); }}>
          <IconPlus />
        </button>
      </div>
    </div>
  );
}

/** Ansage-Zeile im Stich-Modus: ursprüngliche → korrigierte Ansage (Wolke) und Punkte. */
export function BidSub({ bid, cloud, tricks }: { bid: number; cloud: number; tricks: number | null }) {
  return (
    <span className="flex flex-wrap gap-x-2 whitespace-normal">
      <span>
        Ansage{' '}
        {cloud ? (
          <span className="inline-flex items-center gap-1 font-semibold text-ink tnum">
            {bid - cloud} → {bid} <IconCloud size={12} />
          </span>
        ) : (
          <span className="tnum">{bid}</span>
        )}
      </span>
      {tricks !== null && <span className={cx('font-semibold tnum', bid === tricks ? 'text-pos' : 'text-neg')}>{fmtSigned(wizardScore(bid, tricks))}</span>}
    </span>
  );
}

/** Stich-Eingabe für einen Spieler + Wolke (Ansage ±1 relativ zur ursprünglichen Ansage). */
export function TrickPanel({
  name,
  k,
  bid,
  cloud,
  tricks,
  onTricks,
  onCloud,
  onNext,
}: {
  name: string;
  k: number;
  bid: number;
  cloud: number;
  tricks: number | null;
  onTricks: (v: number) => void;
  onCloud: (d: -1 | 0 | 1) => void;
  onNext: () => void;
}) {
  const orig = bid - cloud;
  return (
    <div className="card rise-in flex flex-col gap-3 p-3">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm">
          <span className="text-muted">Stiche für</span>
          <span className="font-semibold">{name}</span>
        </div>
        <NumberPad k={k} value={tricks} forbidden={null} onPick={onTricks} />
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm">
          <span className="text-muted">Wolke: Ansage korrigieren</span>
          <Badge tone="muted">angesagt {orig}</Badge>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Wolke">
          {([-1, 0, 1] as const).map((d) => {
            const nb = orig + d;
            const off = nb < 0 || nb > k;
            const act = cloud === d;
            return (
              <button
                key={d}
                type="button"
                disabled={off}
                aria-pressed={act}
                aria-label={d === 0 ? 'Ohne Wolke' : d > 0 ? 'Wolke plus 1' : 'Wolke minus 1'}
                onClick={() => {
                  haptic('tap');
                  onCloud(d);
                }}
                className={cx(
                  'press flex min-h-14 flex-col items-center justify-center rounded-xl px-2 text-sm font-semibold tnum disabled:opacity-25',
                  act ? 'btn-wiz' : 'btn bg-raised text-ink',
                )}
              >
                <span className="flex items-center gap-1">
                  {d !== 0 && <IconCloud size={15} />}
                  {d === 0 ? 'ohne Wolke' : d > 0 ? '+1' : '−1'}
                </span>
                <span className="text-xs font-medium">{off ? '–' : `Ansage ${nb}${tricks !== null ? ` · ${fmtSigned(wizardScore(nb, tricks))}` : ''}`}</span>
              </button>
            );
          })}
        </div>
      </div>
      <Button size="sm" onClick={onNext}>
        Weiter
      </Button>
    </div>
  );
}

export function MiniStep({ label, value, onChange, max }: { label: string; value: number; onChange: (v: number) => void; max: number }) {
  return (
    <div className="flex shrink-0 flex-col gap-0.5">
      <span className="text-2xs text-dim">{label}</span>
      <div className="flex items-center rounded-xl bg-black/25 shadow-[inset_0_1px_3px_rgb(0_0_0/0.45)]">
        <button type="button" aria-label={`${label} weniger`} className="press flex h-11 w-10 items-center justify-center text-muted disabled:opacity-25" disabled={value <= 0} onClick={() => onChange(value - 1)}>
          <IconMinus size={16} />
        </button>
        <span className="w-6 text-center font-semibold tnum">{value}</span>
        <button type="button" aria-label={`${label} mehr`} className="press flex h-11 w-10 items-center justify-center text-muted disabled:opacity-25" disabled={value >= max} onClick={() => onChange(value + 1)}>
          <IconPlus size={16} />
        </button>
      </div>
    </div>
  );
}
