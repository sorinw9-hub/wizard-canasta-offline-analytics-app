/**
 * Elo 3.1 sichtbar: Elo-Beleg je Partie, Hochrechnung während der Partie, Elo-Quellen im Profil,
 * Elo-Einsatz vor der Partie (inkl. Elo-Kurve).
 */
import { useMemo, useState } from 'react';
import {
  BELEG_HINT,
  BELEG_KEYS,
  BELEG_LABEL,
  EINSPIEL_SHOW,
  eloBeleg,
  eloCurves,
  eloSources,
  eloStakes,
  liveElo,
  marginClass,
  fmtLambda,
  STAKE_S,
  type BelegLine,
  type StakeSetup,
} from '../../analytics/eloBeleg';
import { ELO_TRACKS, trackResult, type EloTrack } from '../../analytics/eloViews';
import type { Game, Player } from '../../domain/types';
import { Avatar, Badge, Card, cx, fmtElo, fmtInt, fmtNum, fmtPct, fmtSigned, InfoTip, Segmented } from '../components/ui';
import { usePlayerMap, usePrepared } from '../hooks';
import { Num, useFlip } from '../motion';
import { DivergingBars, LineChart } from './charts';
import { TrackTabs } from '../screens/analytics/EloCards';

/** ±0,0 statt −0,0 bei Rundungs-Rauschen */
const sig1 = (x: number) => fmtSigned(Math.abs(x) < 0.05 ? 0 : x, 1);
const tone1 = (x: number) => (Math.abs(x) < 0.05 ? 'text-muted' : x > 0 ? 'text-pos' : 'text-neg');

function BarCell({ value, domain }: { value: number; domain: number }) {
  const pct = Math.min(50, (Math.abs(value) / Math.max(1e-9, domain)) * 50);
  return (
    <div className="well relative h-5 overflow-hidden rounded-md" aria-hidden="true">
      <div className="absolute inset-y-0 left-1/2 w-px bg-line2" />
      {/* beide Seiten bleiben stehen, damit ein Vorzeichenwechsel durch die Mitte gleitet */}
      {[1, -1].map((side) => (
        <div
          key={side}
          className="absolute inset-y-1 rounded-[4px] transition-[width] duration-700 ease-soft"
          style={{
            [side > 0 ? 'left' : 'right']: '50%',
            width: `${Math.abs(value) >= 0.05 && Math.sign(value) === side ? pct : 0}%`,
            background: `linear-gradient(${side > 0 ? 90 : 270}deg, color-mix(in oklab, ${side > 0 ? 'var(--color-pos)' : 'var(--color-neg)'} 50%, transparent), ${side > 0 ? 'var(--color-pos)' : 'var(--color-neg)'})`,
          }}
        />
      ))}
    </div>
  );
}

/** Beleg-Posten als Liste: Bezeichnung + Begründung, Balken um 0, Wert */
export function BelegRows({ lines, domain }: { lines: readonly BelegLine[]; domain?: number }) {
  const max = domain ?? Math.max(2, ...lines.map((l) => Math.abs(l.value)));
  return (
    <div role="list" className="flex flex-col">
      {lines.map((l) => (
        <div
          role="listitem"
          key={l.key}
          title={BELEG_HINT[l.key]}
          aria-label={`${l.label}: ${sig1(l.value)} Elo. ${l.detail}`}
          className="grid grid-cols-[minmax(0,1fr)_minmax(56px,22%)_56px] items-center gap-2 border-b border-white/[0.06] py-2 last:border-b-0"
        >
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink">{l.label}</div>
            <div className="text-2xs leading-snug text-dim">{l.detail}</div>
          </div>
          <BarCell value={l.value} domain={max} />
          <div className={cx('text-right text-sm font-semibold tnum', tone1(l.value))}>{sig1(l.value)}</div>
        </div>
      ))}
    </div>
  );
}

/** Personen-Auswahl als Avatar-Knöpfe (≥ 44 px) */
function PersonPicker({ ids, value, onChange, players, label }: { ids: readonly string[]; value: string; onChange: (id: string) => void; players: Map<string, Player>; label: string }) {
  return (
    <div className="-mx-1 flex gap-1 overflow-x-auto no-scrollbar px-1 pb-1" role="radiogroup" aria-label={label}>
      {ids.map((id) => {
        const p = players.get(id);
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(id)}
            className={cx('press chip shrink-0', on && 'chip-on')}
            style={{ '--c': p?.color } as React.CSSProperties}
          >
            <Avatar player={p} size={30} solid={on} />
            <span className="max-w-24 truncate">{p?.name ?? '?'}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================== Elo-Beleg einer Partie */

export function EloBelegCard({ game, className, order, initialPlayer }: { game: Game; className?: string; order?: readonly string[]; initialPlayer?: string }) {
  const prep = usePrepared();
  const players = usePlayerMap();
  const ids = order ?? game.seats;
  const [sel, setPid] = useState(initialPlayer && ids.includes(initialPlayer) ? initialPlayer : ids[0]!);
  const pid = ids.includes(sel) ? sel : ids[0]!;
  const [combo, setCombo] = useState(false);
  const v = useMemo(() => eloBeleg(prep, game, pid, combo), [prep, game, pid, combo]);
  const gameLabel = game.type === 'wizard' ? 'Wizard' : 'Canasta';
  if (!v) return null;
  const p = players.get(pid);
  const domain = Math.max(2, ...v.lines.map((l) => Math.abs(l.value)), Math.abs(v.delta));
  return (
    <Card
      className={className}
      title="Elo-Beleg"
      info="eloBeleg"
      subtitle="Woraus sich die Elo-Änderung zusammensetzt"
      actions={
        <Segmented
          size="sm"
          value={combo ? 'combo' : 'game'}
          onChange={(x) => setCombo(x === 'combo')}
          options={[
            { value: 'game', label: gameLabel },
            { value: 'combo', label: 'Combo' },
          ]}
        />
      }
    >
      <PersonPicker ids={ids} value={pid} onChange={setPid} players={players} label="Person für den Elo-Beleg wählen" />
      <div className="well mt-2 flex items-center gap-3 px-3 py-2.5" style={{ background: `linear-gradient(100deg, color-mix(in oklab, ${p?.color ?? '#64748B'} 24%, var(--color-surface)), var(--color-surface) 62%)` }}>
        <Avatar player={p} size={42} solid />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{p?.name ?? '?'}</div>
          <div className="text-xs text-dim tnum">
            {combo ? 'Combo' : gameLabel}-Elo {fmtElo(v.before)} → {fmtElo(v.after)} · σ{'\u00A0'}{fmtInt(v.rdBefore)}
          </div>
          {v.lambda >= EINSPIEL_SHOW && (
            <div className="mt-0.5 flex items-center gap-1">
              <Badge tone="muted">Einspielphase · zählt {fmtLambda(v.lambda)}</Badge>
              <InfoTip k="eloEinspiel" />
            </div>
          )}
        </div>
        <Num value={v.delta} format={sig1} className={cx('num text-[26px]', tone1(v.delta))} />
      </div>
      <div className="mt-1">
        <BelegRows lines={v.lines} domain={domain} />
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(56px,22%)_56px] items-center gap-2 border-t-2 border-white/[0.06] pt-2">
          <div className="text-sm font-semibold">Elo-Änderung</div>
          <BarCell value={v.delta} domain={domain} />
          <div className={cx('text-right text-sm font-bold tnum', tone1(v.delta))}>{sig1(v.delta)}</div>
        </div>
        <p className="mt-2 text-2xs leading-relaxed text-dim">
          {v.weightText}. Die Posten ergeben zusammen genau die Änderung (Rundung ±0,1).
        </p>
      </div>
      {v.pairs.length > 0 && (
        <details className="well group mt-3">
          <summary className="press flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-muted hover:text-ink">
            Vergleich mit {v.pairs.length === 1 ? 'dem Gegner' : `jedem der ${v.pairs.length} Gegner`}
            <span className="text-dim transition-transform group-open:rotate-90" aria-hidden="true">
              ›
            </span>
          </summary>
          <div className="overflow-x-auto no-scrollbar border-t border-white/[0.06]">
            <table className="w-full text-xs" aria-label="Vergleich mit jedem Gegner: Abstand, Ergebnis-Wert (Ist), Erwartung (Soll) und Elo">
              <thead>
                <tr className="text-2xs font-medium text-dim">
                  <th className="h-8 pr-1 pl-3 text-left font-semibold">Gegner</th>
                  <th className="px-1 text-right font-semibold">Abstand</th>
                  <th className="px-1 text-right font-semibold" title="Ergebnis-Wert S = Φ(Abstand / Glücks-Streuung)">
                    Ist
                  </th>
                  <th className="px-1 text-right font-semibold" title="Erwartung E aus den Ratings vor der Partie">
                    Soll
                  </th>
                  <th className="pr-3 pl-1 text-right font-semibold">Elo</th>
                </tr>
              </thead>
              <tbody>
                {v.pairs.map((x, i) => (
                  <tr key={i} className="border-t border-white/[0.06]">
                    <td className="h-11 pr-1 pl-3">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="flex shrink-0 -space-x-1.5">
                          {x.playerIds.map((id) => (
                            <Avatar key={id} player={players.get(id)} size={20} className="ring-1 ring-panel" />
                          ))}
                        </span>
                        <span className="min-w-0">
                          <span className="block max-w-20 truncate text-ink sm:max-w-28">{x.label}</span>
                          <span className="block text-2xs text-dim tnum">Elo {fmtElo(x.r)}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-1 text-right tnum">
                      {fmtSigned(x.margin)}
                      <span className="block text-2xs text-dim">{marginClass(x.margin, v.luck)}</span>
                    </td>
                    <td className="px-1 text-right whitespace-nowrap tnum">{fmtPct(x.S * 100, 0)}</td>
                    <td className="px-1 text-right whitespace-nowrap tnum text-muted">{fmtPct(x.E * 100, 0)}</td>
                    <td className={cx('pr-3 pl-1 text-right font-semibold tnum', tone1(x.contrib))}>{sig1(x.contrib)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-white/[0.06] px-3 py-2 text-2xs leading-relaxed text-dim">
            Ist = Ergebnis-Wert aus dem Abstand, Soll = Erwartung aus den Ratings. Elo je Gegner = Gewicht {fmtNum(v.K * v.w, 1)} × (Ist − Soll)
            {v.partners.length ? ` × Anteil-Faktor ${fmtNum(v.m, 2)}` : ''}
            {v.lambda > 1 + 1e-9 ? ` × Lernfaktor ${fmtNum(v.lambda, 2)}` : ''}.{' '}
            {v.luck ? `Glücks-Streuung des Abstands in dieser Partie: ±\u00A0${fmtInt(v.luck)} Punkte – so viel Vorsprung entsteht etwa allein durch die Karten.` : ''}
          </p>
        </details>
      )}
    </Card>
  );
}

/* ============================================================== Live: Elo, wenn jetzt Schluss wäre */

export function EloLiveCard({ game, totals, played, className }: { game: Game; totals: readonly number[]; played: number; className?: string }) {
  const prep = usePrepared();
  const players = usePlayerMap();
  const rows = useMemo(() => (game.status === 'finished' ? null : liveElo(prep, game, totals, played, Date.now())), [prep, game, totals, played]);
  const items = (rows ?? []).flatMap((r) => r.playerIds.map((id, i) => ({ id, d: r.deltas[i]!, lam: r.lambda }))).sort((a, b) => b.d - a.d);
  const list = useFlip<HTMLDivElement>(items.map((x) => x.id).join());
  if (!rows) return null;
  const anyNew = items.some((x) => x.lam >= EINSPIEL_SHOW);
  const max = Math.max(4, ...items.map((x) => Math.abs(x.d)));
  const unit = game.type === 'wizard' ? (played === 1 ? 'Runde' : 'Runden') : played === 1 ? 'Hand' : 'Händen';
  return (
    <Card className={className} title="Elo, wenn jetzt Schluss wäre" info="eloLive" n={played} subtitle={`nach ${played} ${unit} · Abstand, Gegner und Partner eingerechnet`} bodyClass="p-3">
      <div ref={list} role="list" className="relative flex flex-col gap-1">
        {items.map((x) => {
          const p = players.get(x.id);
          return (
            <div
              role="listitem"
              key={x.id}
              data-flip={x.id}
              aria-label={`${p?.name ?? '?'}: ${sig1(x.d)} Elo${x.lam >= EINSPIEL_SHOW ? `, Einspielphase ${fmtLambda(x.lam)}` : ''}`}
              className="grid grid-cols-[minmax(0,1fr)_minmax(64px,34%)_52px] items-center gap-2"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Avatar player={p} size={24} />
                <span className="truncate text-sm">{p?.name ?? '?'}</span>
                {x.lam >= EINSPIEL_SHOW && <span className="shrink-0 text-2xs font-semibold text-muted tnum">{fmtLambda(x.lam)}</span>}
              </span>
              <BarCell value={x.d} domain={max} />
              <span className="text-right">
                <Num value={x.d} format={sig1} className={cx('num text-sm', tone1(x.d))} />
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-2xs text-dim">
        Hochrechnung mit den Ratings vor der Partie. Gewertet wird erst beim Spielende.
        {anyNew ? ' ×-Zahl = Einspielphase: Wer neu ist oder lange nicht gespielt hat, bewegt sich stärker.' : ''}
      </p>
    </Card>
  );
}

/* ============================================================== Profil: Woher deine Elo kommt */

export function EloSourcesCard({ playerId, className }: { playerId: string; className?: string }) {
  const prep = usePrepared();
  const [track, setTrack] = useState<EloTrack>('combo');
  const available = useMemo(() => new Set(ELO_TRACKS.filter((t) => trackResult(prep, t.key).history.has(playerId)).map((t) => t.key)), [prep, playerId]);
  const eff: EloTrack = available.has(track) ? track : ([...available][0] ?? 'combo');
  const s = useMemo(() => eloSources(trackResult(prep, eff), playerId), [prep, eff, playerId]);
  if (!s) return null;
  const keys = BELEG_KEYS.filter((k) => (s.teamGames > 0 || (k !== 'partner' && k !== 'shareAdj')) && (k !== 'boost' || Math.abs(s.sums.boost) >= 0.05));
  const insights: string[] = [];
  const pg = s.perGame;
  if (pg.margin <= -0.4) insights.push(`Deine Siege sind oft knapp oder die Niederlagen deutlich: Der Abstand kostet dich im Schnitt ${fmtNum(Math.abs(pg.margin), 1)} je Partie.`);
  else if (pg.margin >= 0.4) insights.push(`Du gewinnst eher klar und verlierst eher knapp: Der Abstand bringt dir im Schnitt +${fmtNum(pg.margin, 1)} je Partie.`);
  if (pg.opp >= 0.3) insights.push(`Du spielst oft gegen Stärkere – das bringt dir Ø +${fmtNum(pg.opp, 1)} je Partie.`);
  else if (pg.opp <= -0.3) insights.push(`Du bist meist Favorit – Siege zählen deshalb weniger (Ø ${fmtNum(pg.opp, 1)} je Partie).`);
  if (s.teamGames > 0 && pg.partner >= 0.2) insights.push('Deine Canasta-Partner sind im Schnitt schwächer als du – eure Siege zählen dadurch mehr.');
  else if (s.teamGames > 0 && pg.partner <= -0.2) insights.push('Deine Canasta-Partner sind im Schnitt stärker als du – Siege mit ihnen zählen etwas weniger.');
  if (s.sums.boost >= 2) insights.push(`In der Einspielphase hast du dich schneller hochgearbeitet: +${fmtNum(s.sums.boost, 1)} zusätzlich.`);
  else if (s.sums.boost <= -2) insights.push(`In der Einspielphase ging es schneller nach unten: ${fmtNum(s.sums.boost, 1)} zusätzlich – so landet die Elo rasch dort, wo du gerade stehst.`);
  return (
    <Card
      className={className}
      title="Woher deine Elo kommt"
      info="eloSources"
      n={s.games}
      subtitle={`Summe aller Elo-Belege · ${s.games} ${s.games === 1 ? 'Partie' : 'Partien'}`}
    >
      {available.size > 1 && (
        <div className="-mt-1 mb-2 flex justify-end">
          <TrackTabs value={eff} onChange={setTrack} available={available} />
        </div>
      )}
      <DivergingBars
        wideLabels
        ariaLabel="Summe der Elo-Beleg-Posten über alle Partien"
        rows={keys.map((k) => ({ id: k, label: BELEG_LABEL[k], value: s.sums[k], sub: `Ø ${sig1(s.perGame[k])}` }))}
      />
      <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-2 text-sm">
        <span className="font-semibold">Summe = Elo jetzt − Start {fmtElo(prep.eloStart)}</span>
        <span className={cx('font-bold tnum', tone1(s.total))}>{sig1(s.total)}</span>
      </div>
      {insights.length > 0 && <p className="mt-2 text-xs leading-relaxed text-muted">{insights.join(' ')}</p>}
    </Card>
  );
}

/* ============================================================== Vor der Partie: Elo-Einsatz */

export function EloStakesPanel({ game, sides, setup, labels }: { game: 'wizard' | 'canasta'; sides: readonly (readonly string[])[]; setup: StakeSetup; labels: readonly string[] }) {
  const prep = usePrepared();
  const players = usePlayerMap();
  const [combo, setCombo] = useState(false);
  const track: EloTrack = combo ? 'combo' : game;
  const now = useMemo(() => Date.now(), []);
  const st = useMemo(() => eloStakes(prep, track, sides, setup, now), [prep, track, sides, setup, now]);
  const [showCurve, setShowCurve] = useState(false);
  const curve = useMemo(() => {
    if (!st || !showCurve) return null;
    // runde Schrittweite (1/2/2,5/5 · 10^k), 12 Schritte je Seite → Achse mit glatten Punktzahlen
    const raw = (st.marginClear * 1.6) / 12;
    const pow = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
    const step = ([1, 2, 2.5, 5, 10].find((f) => f * pow >= raw) ?? 10) * pow;
    const xs = Array.from({ length: 25 }, (_, i) => (i - 12) * step);
    return { xs, curves: eloCurves(prep, track, sides, xs, st.luck, now) };
  }, [prep, track, sides, st, showCurve, now]);
  if (!st) return null;
  const two = sides.length === 2;
  // „Favorit“ erst ab ≈ 52 % Erwartung (Break-even ≥ 5 % der Glücks-Streuung), sonst „etwa gleich stark“
  const fav = two ? st.rows.find((r) => (r.breakEven ?? 0) >= Math.max(10, 0.05 * st.luck)) : undefined;
  const dog = two && fav ? st.rows.find((r) => r !== fav) : undefined;
  const many = (r: { playerIds: readonly string[] }) => r.playerIds.length > 1;
  const pts = (x: number) => fmtInt(Math.round(x / 10) * 10);
  const einspiel = st.rows.filter((r) => r.lambda >= EINSPIEL_SHOW).map((r) => `${labels[r.sideIdx] ?? ''} ${fmtLambda(r.lambda)}`);
  return (
    <div className="mt-3 border-t border-white/[0.06] pt-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 label">
          Elo-Einsatz <InfoTip k="eloStakes" />
        </span>
        <Segmented
          size="sm"
          value={combo ? 'combo' : 'game'}
          onChange={(x) => setCombo(x === 'combo')}
          options={[
            { value: 'game', label: game === 'wizard' ? 'Wizard' : 'Canasta' },
            { value: 'combo', label: 'Combo' },
          ]}
        />
      </div>
      <p className="mb-1 text-2xs text-dim">
        „Knapp“ ≈ {pts(st.marginClose)} Punkte Abstand, „klar“ ≈ {pts(st.marginClear)} Punkte{setup.game === 'wizard' ? ` (bei ${setup.rounds ?? '?'} Runden)` : setup.target ? ` (Ziel ${fmtInt(setup.target)})` : ''}.
      </p>
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-xs" aria-label="Elo-Änderung je Person bei knappem oder klarem Sieg bzw. Niederlage">
          <thead>
            <tr className="text-2xs font-medium text-dim">
              <th className="h-7 text-left font-semibold">Person</th>
              <th className="px-1 text-right font-semibold">Sieg knapp</th>
              <th className="px-1 text-right font-semibold">Sieg klar</th>
              <th className="px-1 text-right font-semibold">Niederl. knapp</th>
              <th className="pl-1 text-right font-semibold">Niederl. klar</th>
            </tr>
          </thead>
          <tbody>
            {st.rows.flatMap((r) =>
              r.members.map((m) => {
                const p = players.get(m.id);
                return (
                  <tr key={m.id} className="border-t border-white/[0.06]">
                    <td className="h-9 pr-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Avatar player={p} size={20} />
                        <span className="max-w-24 truncate text-ink">{p?.name ?? '?'}</span>
                        <span className="text-dim tnum">{fmtElo(m.r)}</span>
                      </span>
                    </td>
                    {[m.winClose, m.winClear, m.lossClose, m.lossClear].map((d, i) => (
                      <td key={i} className={cx('px-1 text-right font-semibold tnum', tone1(d))}>
                        {sig1(d)}
                      </td>
                    ))}
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-2xs leading-relaxed text-dim">
        {two && fav && dog
          ? `${labels[fav.sideIdx] ?? ''} ${many(fav) ? 'sind' : 'ist'} Favorit: Elo gibt es erst ab etwa ${pts(fav.breakEven!)} Punkten Vorsprung. ${labels[dog.sideIdx] ?? ''} ${many(dog) ? 'gewinnen' : 'gewinnt'} schon Elo bei einer Niederlage mit weniger als ${pts(fav.breakEven!)} Punkten Rückstand.`
          : two
            ? 'Beide Seiten etwa gleich stark: Jeder Sieg bringt Elo, jede Niederlage kostet – je klarer, desto mehr.'
            : `Spalten: Diese Person liegt am Ende knapp/klar vor (bzw. hinter) allen anderen. „Knapp“ = Ergebnis-Wert ${fmtPct(STAKE_S.close * 100, 0)}, „klar“ = ${fmtPct(STAKE_S.clear * 100, 0)}.`}{' '}
        Mit stärkeren Gegnern steigt der Gewinn, mit einem stärkeren Partner sinkt er.
        {einspiel.length > 0 && ` Einspielphase: ${einspiel.join(', ')} – neu oder lange nicht gespielt, deshalb zählt die Partie mehr.`}
      </p>
      <button
        type="button"
        onClick={() => setShowCurve((x) => !x)}
        aria-expanded={showCurve}
        className="press mt-1 flex min-h-11 w-full items-center justify-between rounded-xl px-1 text-left text-xs font-medium text-muted hover:text-ink"
      >
        {showCurve ? 'Elo-Kurve ausblenden' : 'Elo-Kurve: Elo je Abstand anzeigen'}
        <span className={cx('text-dim transition-transform', showCurve && 'rotate-90')} aria-hidden="true">
          ›
        </span>
      </button>
      {curve && (
        <div className="mt-1">
          <LineChart
            ariaLabel={two ? `Elo-Änderung je Person in Abhängigkeit vom Vorsprung von ${labels[0] ?? ''}` : 'Elo-Änderung je Person, wenn sie mit diesem Abstand vor allen anderen liegt'}
            height={200}
            series={curve.curves.map((c) => {
              const p = players.get(c.id);
              return { id: c.id, label: p?.name ?? '?', short: p?.initials, color: p?.color ?? '#64748B', values: c.values };
            })}
            xLabel={(i) => fmtSigned(curve.xs[i] ?? 0)}
            tipTitle={(i) => (two ? `${labels[0] ?? ''}: ${fmtSigned(curve.xs[i] ?? 0)} Punkte` : `Eigener Abstand ${fmtSigned(curve.xs[i] ?? 0)} Punkte`)}
            tipFormat={(v) => sig1(v)}
            yFormat={(v) => fmtSigned(v)}
            refLines={[{ y: 0 }]}
            xAnchor={12}
          />
          <p className="mt-1 text-2xs text-dim">
            {two ? `x-Achse: Endstand-Abstand von ${labels[0] ?? ''} (negativ = Rückstand).` : 'x-Achse: eigener Abstand zu allen anderen (negativ = Rückstand).'} Wo eine Linie die Null kreuzt, beginnt für diese Person der Elo-Gewinn.
          </p>
        </div>
      )}
    </div>
  );
}
