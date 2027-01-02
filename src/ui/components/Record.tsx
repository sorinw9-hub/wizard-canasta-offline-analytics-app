/** Record: Siege–Niederlagen auf einen Blick, im Wizard dazu die Plätze je Spielerzahl */
import { recordRate, recordText, tableName, type CanastaRecord, type PlayerRecord, type Tally, type WizardRecord } from '../../analytics/records';
import { count } from '../../analytics/format';
import { Num } from '../motion';
import { GameTile } from './art';
import { cx, fmtDate, fmtPct, InfoTip, keepPairs } from './ui';

const LAST = 5;
const GAME = {
  wizard: { title: 'Wizard-Record', info: 'recordWizard', color: 'var(--color-wiz)' },
  canasta: { title: 'Canasta-Record', info: 'recordCanasta', color: 'var(--color-can)' },
} as const;

const spoken = ({ w, l, t }: Tally): string => `${w} gewonnen, ${l} verloren${t ? `, ${t} unentschieden` : ''}`;

/** „24–9“: Gewonnenes hell, der Rest zurückgenommen */
export function RecordNum({ r, intro, className, style }: { r: Tally; intro?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={cx('num whitespace-nowrap', className)} style={style}>
      <span className="sr-only">{spoken(r)}</span>
      <span aria-hidden="true">
        {intro ? <Num value={r.w} intro /> : r.w}
        <span className="opacity-65">
          –{intro ? <Num value={r.l} intro /> : r.l}
          {r.t > 0 && `–${r.t}`}
        </span>
      </span>
    </span>
  );
}

/* Gold, Silber, Bronze; danach neutral. Die Zahl steht immer dabei, Farbe trägt nie allein. */
const METAL = ['linear-gradient(180deg, #ffe694, #e0a52b)', 'linear-gradient(180deg, #f1f5fb, #a8b4c6)', 'linear-gradient(180deg, #f0b98d, #b66d3f)'];
const metal = (place: number): React.CSSProperties => (place <= 3 ? { background: METAL[place - 1], color: '#1c1405' } : { background: 'rgb(255 255 255 / 0.17)', color: '#fff' });

/** Plätze an einem Tisch: ein Feld je möglichem Platz, darin wie oft */
export function PlaceSlots({ places, size = 26, className }: { places: readonly number[]; size?: number; className?: string }) {
  return (
    <span className={cx('inline-flex gap-0.5 align-middle', className)} role="img" aria-label={places.map((n, i) => `Platz ${i + 1}: ${n}-mal`).join(', ')}>
      {places.map((n, i) => (
        <Field key={i} place={i + 1} n={n} style={{ width: size, height: size * 0.85 }} />
      ))}
    </span>
  );
}

function Field({ place, n, style }: { place: number; n: number; style?: React.CSSProperties }) {
  return (
    <span
      title={`Platz ${place}: ${n}-mal`}
      className={cx('num flex items-center justify-center rounded-md text-xs', n ? 'shadow-[inset_0_1px_0_0_rgb(255_255_255/0.45)]' : 'shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.13)]')}
      style={{ ...style, ...(n ? metal(place) : undefined) }}
    >
      {n ? `${n}×` : ''}
    </span>
  );
}

const disc = 'num flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-xs';

/** Die letzten Partien, neueste rechts: im Wizard der Platz, in Canasta S, N oder R */
function Recent({ rec }: { rec: PlayerRecord[keyof PlayerRecord] }) {
  if (!rec) return null;
  const items =
    'tables' in rec
      ? rec.results.slice(-LAST).map((x) => ({ x, text: String(x.place), say: `Platz ${x.place} von ${x.n}`, style: metal(x.place) }))
      : rec.results.slice(-LAST).map((x) => ({
          x,
          text: { w: 'S', l: 'N', t: 'R' }[x.res],
          say: { w: 'Sieg', l: 'Niederlage', t: 'Remis' }[x.res],
          style: x.res === 't' ? { background: 'rgb(255 255 255 / 0.2)', color: '#fff' } : { background: `var(--color-${x.res === 'w' ? 'pos' : 'neg'})`, color: '#12060a' },
        }));
  return (
    <ol className="flex gap-1" aria-label={`Letzte ${items.length} Partien, neueste zuletzt`}>
      {items.map(({ x, text, say, style }) => (
        <li key={x.gameId} className={disc} style={style} title={`${say} · ${fmtDate(x.t)}`}>
          <span className="sr-only">{say}</span>
          <span aria-hidden="true">{text}</span>
        </li>
      ))}
    </ol>
  );
}

/** Breite eines Records in em: Ziffern 0,612, Striche 0,542 (an der Schrift gemessen) */
const widthEm = (text: string): number => [...text].reduce((s, c) => s + (c === '–' ? 0.542 : 0.612), 0.02);

/** Die große Zahl füllt höchstens die Breite der Kachel. Die Zeile bleibt dabei gleich hoch, so liegen beide Kacheln auf einer Linie. */
function BigRecord({ r }: { r: Tally }) {
  return (
    <p className="@container num mt-1.5 flex items-baseline text-[42px] leading-none text-white md:text-[50px]">
      <span aria-hidden="true">&#8203;</span>
      <RecordNum r={r} intro={r.w + r.l + r.t > 0} className={cx('leading-none', !(r.w + r.l + r.t) && 'opacity-45')} style={{ fontSize: `min(1em, ${(100 / widthEm(recordText(r))).toFixed(2)}cqw)` }} />
    </p>
  );
}

function Tile({ type, rec, className }: { type: 'wizard' | 'canasta'; rec: WizardRecord | CanastaRecord | null; className?: string }) {
  const g = GAME[type];
  return (
    <section
      data-record={type}
      className={cx('flex min-w-0 flex-col rounded-3xl p-3.5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.14)] sm:p-4', className)}
      style={{ background: `radial-gradient(120% 110% at 0% 0%, color-mix(in oklab, ${g.color} 42%, transparent), transparent 72%), rgb(0 0 0 / 0.42)` }}
    >
      <h3 className="flex items-center gap-1 text-[13px] leading-tight font-semibold text-white max-[380px]:text-xs">
        <span className="min-w-0 flex-1">{g.title}</span>
        <InfoTip k={g.info} n={rec?.games} />
      </h3>
      <BigRecord r={rec ?? { w: 0, l: 0, t: 0 }} />
      <p className="mt-1 text-xs leading-snug text-white/85">{!rec ? 'noch keine Partie' : type === 'wizard' ? 'Duelle am Tisch' : rec.t ? 'Siege–Niederlagen–Remis' : 'Siege–Niederlagen'}</p>
      {rec && (
        <div className="mt-auto pt-2.5">
          <div className="flex items-center gap-2">
            <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/18">
              <span className="bar-grow absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${recordRate(rec)}%` }} />
            </span>
            <span className="num text-[13px] text-white">{fmtPct(recordRate(rec), 0)}</span>
          </div>
          <div className="mt-3">
            <Recent rec={rec} />
          </div>
        </div>
      )}
    </section>
  );
}

/** Wie oft welcher Platz, je Spielerzahl eine Zeile: Man sieht, ob Platz 3 der letzte oder die Mitte war */
function PlacesByTable({ r, className }: { r: WizardRecord; className?: string }) {
  const max = r.tables[r.tables.length - 1]!.n;
  return (
    <section
      data-record="plaetze"
      className={cx('flex min-w-0 flex-col rounded-3xl p-3.5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.14)] sm:p-4', className)}
      style={{ background: 'radial-gradient(90% 110% at 0% 0%, color-mix(in oklab, var(--color-wiz) 24%, transparent), transparent 72%), rgb(0 0 0 / 0.42)' }}
    >
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px] leading-tight font-semibold text-white">
        Wizard: Plätze nach Spielerzahl
        <span className="text-xs font-normal text-white/80 tnum">{count(r.games, 'Partie', 'Partien')}</span>
      </h3>
      <table className="-mx-1 mt-1.5 w-[calc(100%+0.5rem)] table-fixed border-separate border-spacing-x-1 border-spacing-y-[5px]">
        <colgroup>
          <col className="w-[3.9rem]" />
          {Array.from({ length: max }, (_, i) => (
            <col key={i} />
          ))}
          <col className="w-[3.2rem]" />
        </colgroup>
        <thead>
          <tr className="text-2xs text-white/75">
            <th scope="col" className="text-left font-medium">
              Platz
            </th>
            {Array.from({ length: max }, (_, i) => (
              <th key={i} scope="col" className="font-medium tnum">
                {i + 1}.
              </th>
            ))}
            <th scope="col" className="text-right font-medium">
              Record
            </th>
          </tr>
        </thead>
        <tbody>
          {r.tables.map((t) => (
            <tr key={t.n}>
              <th scope="row" className="text-left text-[13px] font-semibold whitespace-nowrap text-white">
                {tableName(t.n)}
              </th>
              {Array.from({ length: max }, (_, i) => (
                <td key={i} className="p-0">
                  {i < t.n && (
                    <>
                      <span className="sr-only">{t.places[i]}-mal</span>
                      <span aria-hidden="true">
                        <Field place={i + 1} n={t.places[i]!} style={{ height: 24 }} />
                      </span>
                    </>
                  )}
                </td>
              ))}
              <td className="text-right text-[13px] text-white">
                <RecordNum r={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-auto pt-1.5 text-xs leading-snug text-white/80">{keepPairs(`Jeder Mitspieler zählt als Duell: Platz 1 von 5 ist 4–0, Platz 3 von 5 ist 2–2.${r.t > 0 ? ' An dritter Stelle stehen Gleichstände.' : ''}`)}</p>
    </section>
  );
}

/** Beide Records nebeneinander, darunter (am Handy) oder dazwischen die Plätze nach Spielerzahl */
export function RecordRow({ r, className }: { r: PlayerRecord; className?: string }) {
  return (
    <div className={cx('grid grid-cols-2 gap-2 md:gap-3', r.wizard && 'md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]', className)}>
      <Tile type="wizard" rec={r.wizard} />
      <Tile type="canasta" rec={r.canasta} className={r.wizard ? 'md:order-3' : undefined} />
      {r.wizard && <PlacesByTable r={r.wizard} className="col-span-2 md:order-2 md:col-span-1" />}
    </div>
  );
}

/** Kleine Zeile für Listen: Spiel, Record, Elo */
export function RecordLine({ type, r, elo }: { type: 'wizard' | 'canasta'; r: Tally; elo?: string }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap" title={`${GAME[type].title}: ${spoken(r)}`}>
      <GameTile type={type} size={16} />
      <RecordNum r={r} className="text-[13px] text-ink" />
      {elo && <span className="text-xs text-muted tnum">{elo}</span>}
    </span>
  );
}
