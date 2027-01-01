import { useState } from 'react';
import type { H2HCell } from '../../../analytics/crossAnalytics';
import { rateDiffBand } from '../../../engine/stats';
import { CURVE_MIN_NIGHTS, curveIsReal, curveLabel, NIGHT_MIN_GAMES, type ForecastScore, type ForecastTrack } from '../../../analytics/crossExtras';
import { count, nightDay, sessionName } from '../../../analytics/format';
import type { Player } from '../../../domain/types';
import { Heatmap, ScatterChart } from '../../charts/charts';
import { DuelStrip } from '../../components/Duel';
import { Avatar, Button, Card, cx, fmtInt, fmtNum, fmtPct, fmtSigned, Segmented, signTone, Stat } from '../../components/ui';
import { Crown, DayTile } from '../../components/art';
import { IconChevronRight } from '../../components/icons';
import { openPlayer } from '../../nav';
import { DataTable, PlayerLabel, type Column, type SectionProps } from './shared';

const WIDE = 'md:col-span-2 xl:col-span-3';
const colorOf = (players: Map<string, Player>, id: string) => players.get(id)?.color ?? '#64748B';

/** 95-%-Zufallsspanne (±1,96 · geclusterter Standardfehler) in %-Punkten; NaN, wenn zu wenige Partien (SE = 0) */
const band95 = (se: number) => (Number.isFinite(se) && se > 0 ? 1.96 * se : NaN);

/** Einordnung des Skills gegen die Zufallsspanne – damit ein kleiner Wert nicht als Urteil missverstanden wird */
export function forecastVerdict(s: ForecastScore): { tone: 'muted' | 'pos' | 'neg'; text: string } | null {
  const ci = band95(s.skillSE);
  if (!s.pairs || !Number.isFinite(ci)) return null;
  const spread = `±${fmtNum(ci, 1)} Prozentpunkte`;
  if (Math.abs(s.skill) <= ci)
    return { tone: 'muted', text: `Noch Zufall: Bei ${fmtInt(s.games)} Partien schwankt dieser Wert allein durch Kartenglück um etwa ${spread}. Ob die Elo den Münzwurf schlägt, zeigt sich erst mit mehr Partien.` };
  if (s.skill > 0) return { tone: 'pos', text: `Echter Vorhersagewert: ${fmtSigned(s.skill, 1)} % liegt außerhalb der Zufallsspanne (${spread} bei ${fmtInt(s.games)} Partien).` };
  return { tone: 'neg', text: `Schlechter als der Münzwurf, auch mit Zufallsspanne (${spread}). Das passiert, wenn sich Spielstärken in kurzer Zeit stark verändern.` };
}

function ForecastTiles({ s, label }: { s: ForecastScore; label: string }) {
  const ciSkill = band95(s.skillSE);
  const ciGain = band95(s.gainSE);
  const verdict = forecastVerdict(s);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Stat
          label={`${label}: Skill`}
          value={s.pairs ? `${fmtSigned(s.skill, 1)} %` : '–'}
          tone={!s.pairs ? 'text-dim' : Math.abs(s.skill) > ciSkill ? signTone(s.skill) : 'text-ink'}
          sub={Number.isFinite(ciSkill) ? `vs. Münzwurf · Zufall ±${fmtNum(ciSkill, 1)}` : 'vs. Münzwurf'}
          info="eloForecast"
          n={s.pairs}
        />
        <Stat label="Brier-Score" value={s.pairs ? fmtNum(s.brier, 3) : '–'} sub={s.pairs ? `Münzwurf ${fmtNum(s.coinBrier, 3)} · ${fmtInt(s.pairs)} Paare` : 'Münzwurf 0,250'} />
        <Stat label="Favorit vorne" value={s.decided ? fmtPct(s.accuracy, 1) : '–'} sub={`${fmtInt(s.decided)} Paare mit Favorit`} />
        <Stat
          label="vs. klassisches Elo"
          value={s.pairs ? `${fmtSigned(s.gain, 1)} %` : '–'}
          tone={!s.pairs ? 'text-dim' : Math.abs(s.gain) > ciGain ? signTone(s.gain) : 'text-ink'}
          sub={s.pairs ? `Brier klassisch ${fmtNum(s.classicBrier, 3)}${Number.isFinite(ciGain) ? ` · ±${fmtNum(ciGain, 1)}` : ''}` : 'noch keine Paare'}
          info="eloCompare"
          n={s.pairs}
        />
      </div>
      {verdict && (
        <p role="status" className="notice text-xs" style={{ '--c': verdict.tone === 'pos' ? 'var(--color-pos)' : verdict.tone === 'neg' ? 'var(--color-neg)' : 'var(--color-dim)' } as React.CSSProperties}>
          {verdict.text}
        </p>
      )}
    </div>
  );
}

const FC_TABS = [
  ['all', 'Alle', 'Gesamt'],
  ['wizard', 'W', 'Wizard'],
  ['canasta', 'C', 'Canasta'],
  ['combo', 'Combo', 'Combo-Elo'],
] as const;

export function CrossExtrasCards({ bundle, players, eligibleIds, onDuel, openGame }: SectionProps & { eligibleIds: Set<string>; onDuel: (c: H2HCell) => void }) {
  const ex = bundle.extras;
  const [allNights, setAllNights] = useState(false);
  const [fcType, setFcType] = useState<ForecastTrack>('all');

  /* ---------------------------------------------------------- Spielabende */
  const nightRows = ex.nightRows.filter((r) => eligibleIds.has(r.playerId) && r.nights > 0);
  const nightCols: Column<(typeof nightRows)[number]>[] = [
    { key: 'player', label: 'Spieler', render: (r) => <PlayerLabel id={r.playerId} player={players.get(r.playerId)} n={r.nights} sub={count(r.nights, 'Abend', 'Abende')} /> },
    { key: 'titles', label: 'Titel', info: 'nights', render: (r) => (
        <span className="inline-flex items-center gap-1.5 font-semibold">
          {r.titles > 0 && <Crown size={18} />}
          {r.titles}
        </span>
      ), sort: (r) => r.titles - r.avgPlace / 1000 },
    { key: 'rate', label: 'Titel-Quote', render: (r) => fmtPct(r.titleRate, 0), sort: (r) => r.titleRate },
    { key: 'avg', label: 'Ø Abend-Platz', render: (r) => fmtNum(r.avgPlace, 2), sort: (r) => -r.avgPlace },
    { key: 'pod', label: 'Top 3', render: (r) => fmtInt(r.podiums), sort: (r) => r.podiums },
    { key: 'most', label: 'Max. Partien', best: 'none', render: (r) => fmtInt(r.mostGames), sort: (r) => r.mostGames, wideOnly: true },
  ];
  const nights = allNights ? ex.nights : ex.nights.slice(0, 5);

  /* --------------------------------------------------------- Rivalitäten */
  const rivals = ex.rivalries.filter((r) => eligibleIds.has(r.a) && eligibleIds.has(r.b)).slice(0, 8);

  /* ------------------------------------------------------ Prognosegüte */
  const fc = ex.forecast;
  const bins = fc.bins[fcType].filter((b) => b.n > 0);

  /* ---------------------------------------------------------- Allrounder */
  const allround = ex.allround.filter((a) => eligibleIds.has(a.playerId));

  /* --------------------------------------------- Momentum & Abend-Verlauf */
  const momentum = ex.momentum.filter((m) => eligibleIds.has(m.playerId) && (m.afterWin.n > 0 || m.afterLoss.n > 0));
  const curve = ex.nightCurve.filter((c) => eligibleIds.has(c.playerId));

  return (
    <>
      {/* ---------------------------------------------------- Spielabend-Liga */}
      <Card className="md:col-span-2" jump="Spielabende" title="Spielabend-Liga" info="nights" n={ex.nights.length} subtitle={`${count(ex.nights.length, 'Abend', 'Abende')} · Champion = meiste Liga-Punkte (ab ${NIGHT_MIN_GAMES} Partien)`} bodyClass="py-1">
        <DataTable rows={nightRows} columns={nightCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'titles', dir: 'desc' }} rank={(r) => colorOf(players, r.playerId)} empty="Noch kein Abend mit mindestens zwei Partien" />
      </Card>

      <Card title="Letzte Abende" info="nights" n={ex.nights.length} subtitle="Champion & Liga-Punkte · antippen für die letzte Partie">
        {nights.length ? (
          <div className="flex flex-col gap-2">
            {nights.map((n) => {
              const champ = n.champions;
              const last = n.games[n.games.length - 1];
              const top = (champ.length ? champ : n.standings.filter((x) => x.place === 1).map((x) => x.playerId)).slice(0, 3);
              return (
                <button
                  key={n.key}
                  type="button"
                  onClick={() => last && openGame(last.gameId)}
                  className="press well row-lit relative isolate flex min-h-20 w-full items-center gap-3 overflow-hidden py-2.5 pr-2.5 pl-2.5 text-left"
                  style={{ '--c': colorOf(players, top[0] ?? ''), '--c2': colorOf(players, top[1] ?? top[0] ?? '') } as React.CSSProperties}
                >
                  <DayTile date={n.date} width={50} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] leading-tight font-bold">{sessionName(n.label)}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted tnum">
                      {[nightDay(n.label, n.date), n.wizard ? `${n.wizard}× Wizard` : '', n.canasta ? `${n.canasta}× Canasta` : ''].filter(Boolean).join(' · ')}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted tnum">
                      {champ.length ? <span className="font-semibold text-ink">{champ.map((id) => players.get(id)?.name ?? '?').join(' & ')} · </span> : 'kein Titel · '}
                      {fmtNum(n.standings[0]?.points ?? 0, 2)} LP
                    </span>
                  </span>
                  <span className="relative flex shrink-0 -space-x-2">
                    {champ.length > 0 && <Crown size={24} className="absolute -top-4 left-1/2 z-[1] -translate-x-1/2" />}
                    {top.map((id) => (
                      <Avatar key={id} player={players.get(id)} size={36} solid className="ring-2 ring-surface" />
                    ))}
                  </span>
                  <IconChevronRight size={16} className="shrink-0 text-dim" />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Keine Abende im Filter</p>
        )}
        {ex.nights.length > 5 && (
          <Button size="sm" variant="ghost" block onClick={() => setAllNights((v) => !v)}>
            {allNights ? 'Weniger' : `Alle ${ex.nights.length} Abende`}
          </Button>
        )}
      </Card>

      {/* --------------------------------------------------------- Rivalitäten */}
      <Card jump="Rivalitäten" title="Rivalitäten" info="rivalry" n={rivals.reduce((a, r) => a + r.n, 0)} subtitle="Viele Duelle, knappe Bilanz · wer öfter gewinnt, bekommt mehr Fläche">
        {rivals.length ? (
          <div className="flex flex-col gap-2">
            {rivals.map((r) => (
              <DuelStrip key={`${r.a}|${r.b}`} cell={r.cell} players={players} note={`${count(r.n, 'Duell', 'Duelle')} · RI ${r.intensity}`} onClick={() => onDuel(r.cell)} />
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Noch keine Paarung mit mindestens 3 Duellen</p>
        )}
      </Card>

      {/* -------------------------------------------------------- Prognosegüte */}
      <Card
        className="md:col-span-2"
        jump="Prognose"
        title="Elo-Prognosegüte"
        info="eloForecast"
        n={fc.all.pairs}
        subtitle="Wie gut sagen die Ratings VOR der Partie das Ergebnis voraus?"
        actions={
          <Segmented size="sm" value={fcType} onChange={setFcType} options={FC_TABS.map(([k, l]) => ({ value: k, label: l }))} />
        }
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex flex-col gap-2">
            <ForecastTiles s={fc[fcType]} label={FC_TABS.find(([k]) => k === fcType)![2]} />
            <p className="text-xs leading-relaxed text-dim">
              {fcType === 'combo'
                ? 'Combo-Elo: eine einzige Wertung über Wizard und Canasta – hier bewertet auf denselben Paaren wie „Alle“. '
                : ''}
              Skill über 0: Die Elo-Wertung schlägt den Münzwurf. „vs. klassisches Elo“ über 0: Elo 4.0 (Platz, Abstand, Gegner, Partner, Einspielphase und Unsicherheit) sagt besser voraus als
              klassisches Sieg/Niederlage-Elo. Kartenspiele sind glückslastig – schon wenige Prozent sind ein echter Fortschritt.
            </p>
          </div>
          <div>
            {bins.length ? (
              <ScatterChart
                points={bins.map((b) => ({
                  id: `${b.lo}`,
                  x: b.predicted,
                  y: b.actual,
                  r: Math.max(5, Math.min(16, 4 + Math.sqrt(b.n) * 1.4)),
                  color: 'var(--color-wiz)',
                  label: `${fmtNum(b.lo * 100, 0)}–${fmtNum(Math.min(1, b.hi) * 100, 0)} %`,
                  short: `${fmtNum(b.lo * 100, 0)}`,
                  tip: (
                    <span className="flex flex-col gap-0.5 text-xs">
                      <span className="font-semibold text-ink">
                        Favorit {fmtNum(b.lo * 100, 0)}–{fmtNum(Math.min(1, b.hi) * 100, 0)} %
                      </span>
                      <span>vorhergesagt Ø {fmtPct(b.predicted, 1)}</span>
                      <span>tatsächlich {fmtPct(b.actual, 1)}</span>
                      <span className="text-dim">n = {b.n} Paare</span>
                    </span>
                  ),
                }))}
                height={240}
                xTitle="vorhergesagte Chance des Favoriten (%)"
                yTitle="tatsächlich vorne (%)"
                xDomain={[50, 100]}
                yDomain={[0, 100]}
                diagonal
                labels={false}
                ariaLabel="Kalibrierung der Elo-Prognose: vorhergesagte vs. tatsächliche Quote des Favoriten"
                xFormat={(v) => fmtNum(v, 0)}
                yFormat={(v) => fmtNum(v, 0)}
              />
            ) : (
              <p className="py-6 text-center text-sm text-dim">Noch keine Paare</p>
            )}
          </div>
        </div>
      </Card>

      {/* ------------------------------------------------------ Erwartung je Spieler */}
      <Card className="md:col-span-2 xl:col-span-1" title="Erwartungs-Übertreffer" info="surprise" n={fc.surprise.length} subtitle="Geschlagene Gegner: tatsächlich − Elo-Erwartung · grau = im Rahmen des Zufalls (±)">
        {fc.surprise.filter((s) => eligibleIds.has(s.playerId)).length ? (
          <div className="flex flex-col gap-2">
            {fc.surprise
              .filter((s) => eligibleIds.has(s.playerId))
              .map((s) => {
                const w = Math.min(50, Math.abs(s.delta) * 1.25);
                const real = Math.abs(s.delta) > s.band;
                return (
                  <div key={s.playerId} className="grid grid-cols-[minmax(0,40%)_1fr_3.5rem] items-center gap-2">
                    <PlayerLabel id={s.playerId} player={players.get(s.playerId)} size={22} n={s.n} />
                    <span className="relative h-4 rounded bg-surface">
                      <span className="absolute inset-y-0 left-1/2 w-px bg-line2" />
                      <span className={cx('bar-grow absolute inset-y-0.5 rounded-[3px]', !real ? 'bg-dim' : s.delta >= 0 ? 'bg-pos' : 'bg-neg')} style={s.delta >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }} />
                    </span>
                    <span className={cx('text-right text-xs font-semibold tnum', real ? signTone(s.delta) : 'text-muted')}>
                      {fmtSigned(s.delta, 0)} pp
                      <span className="block text-2xs font-normal text-dim">{real ? 'klar' : `±${fmtNum(s.band, 0)}`}</span>
                    </span>
                  </div>
                );
              })}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Keine Daten</p>
        )}
      </Card>

      {/* ---------------------------------------------------------- Allrounder */}
      <Card className="md:col-span-2" jump="Allrounder" title="Allrounder" info="allrounder" n={allround.length} subtitle="x = Ø Platz-Score Wizard · y = Ø Platz-Score Canasta · Diagonale = ausgeglichen">
        {allround.length ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <ScatterChart
              points={allround.map((a) => ({
                id: a.playerId,
                x: a.wizard.placement,
                y: a.canasta.placement,
                r: 7,
                color: colorOf(players, a.playerId),
                label: players.get(a.playerId)?.name ?? '?',
                short: players.get(a.playerId)?.initials,
                tip: (
                  <span className="flex flex-col gap-0.5 text-xs">
                    <span className="font-semibold text-ink">{players.get(a.playerId)?.name ?? '?'}</span>
                    <span>
                      Wizard {fmtNum(a.wizard.placement, 1)} (n={a.wizard.n})
                    </span>
                    <span>
                      Canasta {fmtNum(a.canasta.placement, 1)} (n={a.canasta.n})
                    </span>
                    <span>Allrounder-Index {fmtNum(a.index, 1)}</span>
                  </span>
                ),
              }))}
              height={260}
              xTitle="Wizard Ø Platz-Score"
              yTitle="Canasta Ø Platz-Score"
              xDomain={[0, 100]}
              yDomain={[0, 100]}
              diagonal
              ariaLabel="Allrounder-Streudiagramm: Wizard- gegen Canasta-Platzierungs-Score"
              xFormat={(v) => fmtNum(v, 0)}
              yFormat={(v) => fmtNum(v, 0)}
            />
            <div className="flex flex-col divide-y divide-line/60">
              {allround.map((a, i) => (
                <div key={a.playerId} className="flex min-h-12 items-center gap-2 py-1">
                  <span className="w-5 text-xs text-dim tnum">{i + 1}.</span>
                  <span className="min-w-0 flex-1">
                    <PlayerLabel id={a.playerId} player={players.get(a.playerId)} size={22} sub={a.balance >= 8 ? 'Wizard-Spezialist' : a.balance <= -8 ? 'Canasta-Spezialist' : 'ausgeglichen'} />
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold tnum">{fmtNum(a.index, 1)}</span>
                    <span className="block text-2xs text-dim tnum">Bal. {fmtSigned(a.balance, 0)}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Niemand hat (im Filter) beide Spiele gespielt</p>
        )}
      </Card>

      {/* --------------------------------------------------------- Momentum */}
      <Card className="md:col-span-2 xl:col-span-1" jump="Momentum" title="Momentum (Hot Hand)" info="momentum" n={ex.momentumPooled.afterWin.n + ex.momentumPooled.afterLoss.n} subtitle="Siegquote in der nächsten Partie desselben Abends">
        <div className="mb-3 grid grid-cols-2 gap-2">
          <Stat label="nach Sieg" value={ex.momentumPooled.afterWin.n ? fmtPct(ex.momentumPooled.afterWin.rate, 0) : '–'} sub={`n=${ex.momentumPooled.afterWin.n}`} />
          <Stat label="nach Nicht-Sieg" value={ex.momentumPooled.afterLoss.n ? fmtPct(ex.momentumPooled.afterLoss.rate, 0) : '–'} sub={`n=${ex.momentumPooled.afterLoss.n}`} />
        </div>
        {(() => {
          const { afterWin: w, afterLoss: l, delta } = ex.momentumPooled;
          if (!w.n || !l.n) return null;
          const band = rateDiffBand(w.rate, w.n, l.rate, l.n);
          const real = Math.abs(delta) > band;
          return (
            <p role="status" className="mb-3 text-xs leading-relaxed text-muted">
              Unterschied <span className={cx('font-semibold tnum', real ? signTone(delta) : 'text-ink')}>{fmtSigned(delta, 0)} pp</span>, Zufallsspanne ±{fmtNum(band, 0)} pp:{' '}
              {real ? (delta > 0 ? 'Siege ziehen weitere Siege nach – mehr als Zufall.' : 'Nach einem Sieg folgt öfter ein Rückschlag – mehr als Zufall.') : 'noch nicht vom Zufall zu unterscheiden.'}
            </p>
          );
        })()}
        {momentum.length ? (
          <div className="flex flex-col divide-y divide-line/60">
            {momentum.map((m) => {
              const both = m.afterWin.n > 0 && m.afterLoss.n > 0;
              const band = both ? rateDiffBand(m.afterWin.rate, m.afterWin.n, m.afterLoss.rate, m.afterLoss.n) : NaN;
              const real = both && Math.abs(m.delta) > band;
              return (
                <div key={m.playerId} className="flex min-h-12 items-center gap-2 py-1">
                  <span className="min-w-0 flex-1">
                    <PlayerLabel id={m.playerId} player={players.get(m.playerId)} size={22} sub={`${fmtPct(m.afterWin.rate, 0)} (n=${m.afterWin.n}) vs. ${fmtPct(m.afterLoss.rate, 0)} (n=${m.afterLoss.n})`} />
                  </span>
                  <span className={cx('w-20 text-right text-sm font-semibold tnum', real ? signTone(m.delta) : 'text-dim')}>
                    {both ? `${fmtSigned(m.delta, 0)} pp` : '–'}
                    {both && <span className="block text-2xs font-normal text-dim">{real ? 'mehr als Zufall' : `Zufall ±${fmtNum(band, 0)}`}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="py-4 text-center text-sm text-dim">Keine aufeinanderfolgenden Partien an einem Abend</p>
        )}
      </Card>

      {/* ------------------------------------------------------- Abend-Verlauf */}
      <Card className={WIDE} title="Abend-Verlauf" info="nightCurve" n={curve.reduce((a, c) => a + c.n, 0)} subtitle="Ø Platz-Score in der 1., 2., 3. und ab der 4. Partie eines Abends · Trend = Punkte je weitere Partie">
        {curve.length ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Heatmap
              rows={curve.map((c) => ({
                id: c.playerId,
                label: (
                  <span className="flex items-center justify-end gap-1.5">
                    <span className="max-w-[72px] truncate">{players.get(c.playerId)?.name ?? '?'}</span>
                    <Avatar player={players.get(c.playerId)} size={22} />
                  </span>
                ),
              }))}
              cols={[1, 2, 3, 4].map((k) => ({ id: String(k), label: <span className="text-2xs text-dim">{k === 4 ? '4.+' : `${k}.`}</span> }))}
              cell={(r, col) => {
                const c = curve.find((x) => x.playerId === r);
                const s = c?.slots[Number(col) - 1];
                // bei wenigen Partien blasser, damit ein einzelner Sieg nicht wie ein Muster aussieht
                return s && s.n ? { value: ((s.placement - 50) / 50) * (s.n / (s.n + 3)), text: fmtNum(s.placement, 0), sub: `n=${s.n}` } : null;
              }}
              onCell={(r) => openPlayer(r)}
              ariaLabel="Abend-Verlauf: Platzierungs-Score je Partie-Nummer am Abend und Spieler"
            />
            {curve.some((c) => c.nights >= CURVE_MIN_NIGHTS) ? (
              <div className="flex flex-col divide-y divide-line/60">
                {curve.map((c) => (
                  <div key={c.playerId} className="flex min-h-12 items-center gap-2 py-1">
                    <span className="min-w-0 flex-1">
                      <PlayerLabel id={c.playerId} player={players.get(c.playerId)} size={22} sub={curveLabel(c)} />
                    </span>
                    {c.nights >= CURVE_MIN_NIGHTS && (
                      <span className={cx('text-right text-sm font-semibold tnum', curveIsReal(c) ? signTone(c.slope) : 'text-muted')}>
                        {fmtSigned(c.slope, 0)}
                        <span className="block text-2xs font-normal text-dim">Zufall ±{fmtNum(c.band, 0)}</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="self-center text-sm leading-relaxed text-muted">Bisher gibt es erst einen Abend mit mehreren Partien. Ob jemand im Lauf eines Abends besser oder schlechter wird, zeigt sich ab dem zweiten.</p>
            )}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Noch keine Abende mit mehreren Partien</p>
        )}
      </Card>
    </>
  );
}
