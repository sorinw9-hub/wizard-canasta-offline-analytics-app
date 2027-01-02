import { useMemo, useState, type ReactNode } from 'react';
import {
  BUCKETS,
  EV_KEYS,
  K_ADJ_MIN,
  QUADRANT_LABEL,
  quadrantOf,
  type KAdjResult,
  type PtsStat,
  type RateStat,
  type SeatKey,
  type TableKey,
  type WizardPlayerStats,
} from '../../../analytics/wizardAnalytics';
import { eloTimeline } from '../../../analytics/eloViews';
import type { WizEntry } from '../../../analytics/prepare';
import { playerRecords, recordRate, recordSort, tableName } from '../../../analytics/records';
import { TRUMPS, type Trump } from '../../../domain/types';
import { median } from '../../../engine/stats';
import { keyRound, wpaFromSeries } from '../../../engine/wpa';
import { DivergingBars, LineChart, ScatterChart, WinProbHistory, type LineSeries, type ScatterPoint } from '../../charts/charts';
import { fmtAxis, TipRow } from '../../charts/core';
import { Badge, Button, Card, cx, fmtDate, fmtInt, fmtNum, fmtPct, fmtSigned, Meter, fmtElo } from '../../components/ui';
import { PlaceSlots, RecordNum } from '../../components/Record';
import { PhaseCard } from '../../charts/phases';
import { SpecialCard } from '../../charts/special';
import { DataTable, eligible, PlayerChips, PlayerLabel, type Column, type SectionProps } from './shared';

/* ------------------------------------------------------------ Helpers */

const TRUMP_LABEL: Record<Trump, string> = { red: 'Rot', yellow: 'Gelb', green: 'Grün', blue: 'Blau', none: 'Kein Trumpf' };
const TRUMP_DOT: Record<Trump, string> = { red: '#EF4444', yellow: '#EAB308', green: '#22C55E', blue: '#3B82F6', none: '#94A3B8' };
const SEAT_LABEL: Record<SeatKey, string> = { first: '1. Ansager', middle: 'Mitte', last: 'Geber (letzter)' };
const TABLE_COLS: { key: TableKey; label: string }[] = [
  { key: 'over', label: 'Overbid' },
  { key: 'under', label: 'Underbid' },
  { key: 'exact', label: 'Exakt' },
  { key: 'over1', label: 'Over +1' },
  { key: 'over2', label: 'Over +2' },
  { key: 'over3', label: 'Over +3+' },
];

const nTone = (n: number) => (n < 5 ? 'text-warn' : 'text-dim');

/** Hit-Rate-Zelle mit Stichprobe (optional Ø Punkte). Die Tönung wird bei wenigen Runden blasser: n/(n + 20). */
function RateCell({ s, pts, tint }: { s: RateStat | PtsStat; pts?: boolean; tint?: number }) {
  if (!s.n) return <span className="text-dim">–</span>;
  const t = tint === undefined || !Number.isFinite(tint) ? 0 : (tint * s.n) / (s.n + 20);
  const a = Math.min(42, 6 + (Math.abs(t) / 15) * 36);
  const bg = Math.abs(t) < 0.5 ? undefined : `color-mix(in oklab, var(--color-${t > 0 ? 'pos' : 'neg'}) ${a.toFixed(0)}%, transparent)`;
  // Auf kräftiger Tönung trägt das Vorzeichen allein, Grün auf Grün wäre kaum lesbar
  const strong = bg !== undefined && a >= 16;
  return (
    <span className={cx('inline-flex flex-col items-end rounded-md leading-tight', tint !== undefined && 'rounded-lg px-2 py-1')} style={bg ? { background: bg } : undefined}>
      <span className="text-ink">{fmtPct(s.rate)}</span>
      <span className={cx('text-2xs', strong ? 'text-ink/85' : 'text-dim')}>
        {pts && 'avgPts' in s ? <span className={strong ? undefined : s.avgPts >= 0 ? 'text-pos' : 'text-neg'}>{fmtSigned(s.avgPts, 1)} · </span> : null}
        <span className={strong ? undefined : nTone(s.n)}>n={s.n}</span>
      </span>
    </span>
  );
}

function Signed({ v, d = 1, suffix = '' }: { v: number; d?: number; suffix?: string }) {
  return (
    <span className={v > 0 ? 'text-pos' : v < 0 ? 'text-neg' : 'text-muted'}>
      {fmtSigned(v, d)}
      {suffix}
    </span>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs leading-relaxed text-dim">{children}</p>;
}

/** Trefferquote unter einer Bedingung gegen die eigenen übrigen Runden: grau = innerhalb der Zufallsspanne. */
function KAdjBars({ rows, nameOf, ariaLabel, empty }: { rows: { id: string; x: KAdjResult }[]; nameOf: (id: string) => string; ariaLabel: string; empty: string }) {
  const shown = rows.filter(({ x }) => x.n >= K_ADJ_MIN).sort((a, b) => a.x.delta - b.x.delta);
  const few = rows.filter(({ x }) => x.n > 0 && x.n < K_ADJ_MIN);
  if (!shown.length && !few.length) return <p className="py-6 text-center text-sm text-dim">{empty}</p>;
  return (
    <>
      {shown.length > 0 && (
        <DivergingBars
          ariaLabel={ariaLabel}
          format={(v) => `${fmtNum(v, 0)} pp`}
          rows={shown.map(({ id, x }) => ({
            id,
            label: nameOf(id),
            value: x.delta,
            band: x.band,
            detail: `${fmtNum(x.rate, 0)} % statt ${fmtNum(x.ref, 0)} % · ${x.n} Runden · Zufall ±${fmtNum(x.band, 0)}`,
          }))}
        />
      )}
      {few.length > 0 && (
        <p className={cx('text-xs leading-relaxed text-dim', shown.length > 0 ? 'mt-3' : 'py-4 text-center')}>
          Noch zu wenige Runden (unter {K_ADJ_MIN}): {few.map(({ id, x }) => `${nameOf(id)} ${x.n}`).join(' · ')}
        </p>
      )}
    </>
  );
}

function GameSelect({ entries, value, onChange, nameOf }: { entries: WizEntry[]; value: string; onChange: (id: string) => void; nameOf: (id: string) => string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-12 w-full max-w-full well px-3 text-sm text-ink outline-none sm:w-auto"
      aria-label="Partie wählen"
    >
      {entries.map((e) => (
        <option key={e.g.id} value={e.g.id}>
          {fmtDate(e.t)} · {e.g.seats.length} Sp. · {e.g.seats.map(nameOf).join(', ')}
        </option>
      ))}
    </select>
  );
}

/* ============================================================ Sektion */

export function AnalyticsWizard(p: SectionProps) {
  const wa = p.bundle.wizard;
  const rows = useMemo(() => eligible(wa.players, p.filters), [wa.players, p.filters]);
  const records = useMemo(() => playerRecords(p.bundle.set), [p.bundle.set]);
  const player = (id: string) => p.players.get(id);
  const colorOf = (id: string) => player(id)?.color ?? '#64748B';
  const nameOf = (id: string) => player(id)?.name ?? '?';
  const shortOf = (id: string) => player(id)?.initials ?? '?';
  const bayes = p.filters.bayes;

  /* ---------- Elo-Verlauf: jede Linie beginnt beim Startwert, direkt vor der ersten eigenen Partie */
  const elo = useMemo(() => eloTimeline(p.prep, 'wizard', rows.map((r) => r.playerId)), [rows, p.prep]);
  const eloSeries = elo.paths.map<LineSeries>((x) => ({ id: x.playerId, label: nameOf(x.playerId), short: shortOf(x.playerId), color: colorOf(x.playerId), values: x.r, origin: true }));

  /* ---------- Kalibrierung */
  const byRounds = useMemo(() => [...rows].sort((a, b) => b.rounds - a.rounds), [rows]);
  const [calSel, setCalSel] = useState<string[] | null>(null);
  const calIds = (calSel ?? byRounds.slice(0, 2).map((r) => r.playerId)).filter((id) => rows.some((r) => r.playerId === id));
  const calPoints = useMemo<ScatterPoint[]>(() => {
    const pts: ScatterPoint[] = [];
    for (const id of calIds) {
      const r = rows.find((x) => x.playerId === id);
      if (!r) continue;
      for (const c of r.calibration) {
        if (!c.n) continue;
        pts.push({
          id: `${id}-${c.bid}`,
          x: c.bid,
          y: c.avgActual,
          r: Math.min(14, 3 + Math.sqrt(c.n) * 1.4),
          color: colorOf(id),
          label: `${nameOf(id)} · Ansage ${c.bid}`,
          short: shortOf(id),
          group: id,
          tip: (
            <>
              <TipRow label="Ansage" value={c.bid} />
              <TipRow label="Ø tatsächliche Stiche" value={fmtNum(c.avgActual, 2)} strong />
              <TipRow label="Bias (Ø actual − bid)" value={fmtSigned(c.avgActual - c.bid, 2)} />
              <TipRow label="Stichprobe" value={`n = ${c.n}`} />
            </>
          ),
        });
      }
    }
    return pts;
  }, [calIds.join('|'), rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const calMax = Math.max(2, ...calPoints.map((q) => Math.max(q.x, q.y)));
  const calDom: [number, number] = [0, Math.ceil(calMax)];

  /* ---------- Risiko/Rendite */
  const rr = rows.filter((r) => r.rounds >= 2);
  const medVol = median(rr.map((r) => r.volatility));
  const medPpr = median(rr.map((r) => r.avgPerRound));
  const rrPoints: ScatterPoint[] = rr.map((r) => {
    const q = quadrantOf(r.avgPerRound, r.volatility, medPpr, medVol);
    return {
      id: r.playerId,
      x: r.volatility,
      y: r.avgPerRound,
      r: 7,
      color: colorOf(r.playerId),
      label: nameOf(r.playerId),
      short: shortOf(r.playerId),
      tip: (
        <>
          <TipRow label="Quadrant" value={QUADRANT_LABEL[q]} strong />
          <TipRow label="Ø Pkt / Runde" value={fmtNum(r.avgPerRound, 1)} />
          <TipRow label="Volatilität σ" value={fmtNum(r.volatility, 1)} />
          <TipRow label="RAE" value={fmtNum(r.rae, 2)} />
          <TipRow label="Runden" value={`n = ${r.rounds}`} />
        </>
      ),
    };
  });

  /* ---------- WP-Verlauf */
  const wpGames = useMemo(() => [...p.bundle.set.wizard].sort((a, b) => b.t - a.t).slice(0, 15), [p.bundle.set.wizard]);
  const [wpSel, setWpSel] = useState<string | null>(null);
  const wpEntry = wpGames.find((e) => e.g.id === wpSel) ?? wpGames[0];
  const wpView = useMemo(() => {
    if (!wpEntry) return null;
    const wp = p.prep.wpWizard(wpEntry);
    const kr = keyRound(wpaFromSeries(wp));
    const series: LineSeries[] = wpEntry.g.seats.map((pid, s) => ({
      id: `${pid}-${s}`,
      label: nameOf(pid),
      short: shortOf(pid),
      color: colorOf(pid),
      values: wp.map((row) => (row[s] ?? 0) * 100),
    }));
    return { wp, kr, series };
  }, [wpEntry, p.prep]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Flags */
  const anyTrump = rows.some((r) => TRUMPS.some((t) => r.trump[t].n > 0));
  const anyBlind = rows.some((r) => r.blind.n > 0);
  const curseRows = rows.map((r) => ({ id: r.playerId, x: r.dealerCurse }));
  const tiltRows = rows.map((r) => ({ id: r.playerId, x: r.tilt }));

  if (!rows.length)
    return (
      <Card title="Wizard">
        <p className="py-6 text-center text-sm text-muted">Kein Spieler erfüllt die Mindest-Stichprobe von {p.filters.minN} Spielen.</p>
      </Card>
    );

  /* ---------- Spalten */
  const playerCol: Column<WizardPlayerStats> = {
    key: 'player',
    label: 'Spieler',
    render: (r) => <PlayerLabel id={r.playerId} player={player(r.playerId)} n={r.games} />,
  };

  const recOf = (r: WizardPlayerStats) => records.get(r.playerId)?.wizard;
  const recordCol: Column<WizardPlayerStats> = { key: 'record', label: 'Record', info: 'recordWizard', sort: (r) => recordSort(recOf(r)), render: (r) => <RecordNum r={recOf(r)!} className="text-base text-ink" /> };
  // Je Spielerzahl eine Spalte, darin ein Feld je möglichem Platz
  const sizes = [...new Set(p.bundle.set.wizard.map((e) => e.g.seats.length))].sort((a, b) => a - b);
  const placeCols: Column<WizardPlayerStats>[] = [
    playerCol,
    recordCol,
    { key: 'rate', label: 'Quote', info: 'recordWizard', wideOnly: true, sort: (r) => recordRate(recOf(r)!), render: (r) => fmtPct(recordRate(recOf(r)!), 0) },
    ...sizes.map<Column<WizardPlayerStats>>((n) => ({
      key: `n${n}`,
      label: tableName(n),
      align: 'left',
      sort: (r) => {
        const t = recOf(r)?.tables.find((x) => x.n === n);
        return t ? recordRate(t) : -1;
      },
      render: (r) => {
        const t = recOf(r)?.tables.find((x) => x.n === n);
        return t ? <PlaceSlots places={t.places} /> : <span className="text-dim">–</span>;
      },
    })),
  ];

  const coreCols: Column<WizardPlayerStats>[] = [
    playerCol,
    recordCol,
    {
      key: 'pl',
      label: bayes ? 'Platz-Score (adj.)' : 'Platz-Score',
      info: bayes ? 'bayes' : 'placement',
      sort: (r) => (bayes ? r.adj.placement : r.placement),
      render: (r) => <span className="font-semibold text-ink">{fmtNum(bayes ? r.adj.placement : r.placement, 1)}</span>,
    },
    { key: 'elo', label: 'Elo', info: 'elo', sort: (r) => r.elo, render: (r) => <span className="font-semibold text-ink">{fmtElo(r.elo)}</span> },
    {
      key: 'wr',
      label: bayes ? 'Winrate (adj.)' : 'Winrate',
      info: bayes ? 'bayes' : 'winRate',
      sort: (r) => (bayes ? r.adj.winRate : r.winRate),
      render: (r) => (
        <div className="ml-auto flex w-30 flex-col items-end gap-1.5">
          <span className="flex w-full items-baseline justify-between gap-2">
            <span className="text-2xs font-normal text-dim" title="95-%-Vertrauensbereich">
              {fmtNum(r.winCI.lo, 0)}–{fmtNum(r.winCI.hi, 0)}
            </span>
            <span className="text-ink">{fmtPct(bayes ? r.adj.winRate : r.winRate, 1)}</span>
          </span>
          <Meter value={bayes ? r.adj.winRate : r.winRate} ci={r.winCI} tone="bg-wiz" />
        </div>
      ),
    },
    { key: 'wins', label: 'Siege', info: 'wins', sort: (r) => r.wins, render: (r) => fmtNum(r.wins, Number.isInteger(r.wins) ? 0 : 1) },
    { key: 'games', label: 'Spiele', info: 'games', best: 'none', sort: (r) => r.games, render: (r) => fmtInt(r.games) },
    { key: 'podium', label: 'Podium', info: 'podium', sort: (r) => r.podiumRate, render: (r) => fmtPct(r.podiumRate) },
    { key: 'rank', label: 'Ø Platz', info: 'avgRank', sort: (r) => -r.avgRank, render: (r) => fmtNum(r.avgRank, 2) },
    { key: 'avgFinal', label: 'Ø Endpkt.', info: 'avgFinal', sort: (r) => r.avgFinal, render: (r) => fmtInt(r.avgFinal) },
    { key: 'median', label: 'Median', info: 'avgFinal', sort: (r) => r.medianFinal, render: (r) => fmtInt(r.medianFinal), wideOnly: true },
    { key: 'iqr', label: 'IQR', info: 'avgFinal', best: 'none', sort: (r) => r.iqrFinal, render: (r) => fmtInt(r.iqrFinal), wideOnly: true },
    {
      key: 'hl',
      label: 'High / Low',
      sort: (r) => r.high,
      render: (r) => (
        <span>
          <span className="text-pos">{fmtInt(r.high)}</span>
          <span className="text-dim"> / </span>
          <span className={r.low < 0 ? 'text-neg' : 'text-muted'}>{fmtInt(r.low)}</span>
        </span>
      ),
    },
    { key: 'ppr', label: 'Ø Pkt/R', info: 'perRound', sort: (r) => r.avgPerRound, render: (r) => <Signed v={r.avgPerRound} /> },
    { key: 'vol', label: 'σ', info: 'volatility', best: 'none', sort: (r) => r.volatility, render: (r) => fmtNum(r.volatility, 1) },
    { key: 'rae', label: 'RAE', info: 'rae', sort: (r) => r.rae, render: (r) => fmtNum(r.rae, 2) },
    { key: 'ws', label: 'Win-Streak', info: 'streaks', sort: (r) => r.longestWinStreak, render: (r) => r.longestWinStreak },
    { key: 'hs', label: 'Hit-Streak', info: 'streaks', sort: (r) => r.longestHitStreak, render: (r) => r.longestHitStreak },
  ];

  const bidCols: Column<WizardPlayerStats>[] = [
    { ...playerCol, render: (r) => <PlayerLabel id={r.playerId} player={player(r.playerId)} n={r.games} sub={`${r.rounds} Runden`} /> },
    {
      key: 'bt',
      label: 'Ø Bid / Stiche',
      sort: (r) => r.avgBid - r.avgTricks,
      render: (r) => (
        <span>
          {fmtNum(r.avgBid, 2)} <span className="text-dim">/</span> {fmtNum(r.avgTricks, 2)}
        </span>
      ),
    },
    {
      key: 'aggr',
      label: 'Aggressivität',
      info: 'aggression',
      sort: (r) => r.aggression,
      render: (r) => <span className={r.aggression >= 112 ? 'text-warn' : r.aggression <= 90 ? 'text-can' : 'text-ink'}>{fmtNum(r.aggression, 0)} %</span>,
    },
    { key: 'ts', label: 'Trick-Share', info: 'trickShare', sort: (r) => r.trickShare, render: (r) => `${fmtNum(r.trickShare, 0)} %`, wideOnly: true },
    {
      key: 'hit',
      label: 'Hit-Rate',
      info: 'hitRate',
      sort: (r) => (bayes ? r.adj.hitRate : r.hit.rate),
      render: (r) => (
        <div className="ml-auto flex w-24 flex-col items-end gap-1">
          <span className="font-semibold text-ink">{fmtPct(bayes ? r.adj.hitRate : r.hit.rate, 1)}</span>
          <Meter value={bayes ? r.adj.hitRate : r.hit.rate} ci={r.hit.ci} tone="bg-pos" />
        </div>
      ),
    },
    ...BUCKETS.map<Column<WizardPlayerStats>>((b) => ({
      key: `b-${b.key}`,
      label: b.label,
      info: 'buckets',
      sort: (r) => r.buckets[b.key].rate,
      render: (r) => <RateCell s={r.buckets[b.key]} />,
    })),
    {
      key: 'mse',
      label: 'MSE',
      info: 'mse',
      sort: (r) => r.mse,
      render: (r) => <span className={r.mse < -0.2 ? 'font-semibold text-warn' : r.mse > 0.2 ? 'text-can' : 'text-ink'}>{fmtSigned(r.mse, 2)}</span>,
    },
    { key: 'mae', label: 'MAE', info: 'mae', best: 'low', sort: (r) => r.mae, render: (r) => fmtNum(r.mae, 2) },
    ...(anyBlind
      ? [{ key: 'blind', label: 'Stirnrunde', info: 'hitRate' as const, sort: (r: WizardPlayerStats) => r.blind.rate, render: (r: WizardPlayerStats) => <RateCell s={r.blind} /> }]
      : []),
  ];

  const evCols: Column<WizardPlayerStats>[] = [
    playerCol,
    { key: 'hitp', label: 'Ø bei Treffer', info: 'hitMiss', sort: (r) => r.hitAvgPts, render: (r) => <span className="text-pos">{fmtSigned(r.hitAvgPts, 1)}</span> },
    { key: 'missp', label: 'Ø bei Miss', info: 'hitMiss', sort: (r) => r.missAvgLoss, render: (r) => <span className="text-neg">{fmtSigned(r.missAvgLoss, 1)}</span> },
    ...EV_KEYS.map<Column<WizardPlayerStats>>((k) => ({
      key: `ev-${k}`,
      label: `EV ${k}`,
      info: 'ev',
      sort: (r) => r.ev[k].ev,
      render: (r) =>
        r.ev[k].n ? (
          <span className="inline-flex flex-col items-end leading-tight">
            <Signed v={r.ev[k].ev} />
            <span className={cx('text-2xs', nTone(r.ev[k].n))}>n={r.ev[k].n}</span>
          </span>
        ) : (
          <span className="text-dim">–</span>
        ),
    })),
  ];

  const seatCols: Column<WizardPlayerStats>[] = [
    playerCol,
    ...(['first', 'middle', 'last'] as SeatKey[]).map<Column<WizardPlayerStats>>((k) => ({
      key: `seat-${k}`,
      label: SEAT_LABEL[k],
      info: 'seat',
      sort: (r) => r.seat[k].rate,
      render: (r) => <RateCell s={r.seat[k]} pts tint={r.seat[k].n ? r.seat[k].rate - r.hit.rate : undefined} />,
    })),
  ];

  const tableCols: Column<WizardPlayerStats>[] = [
    playerCol,
    ...TABLE_COLS.map<Column<WizardPlayerStats>>((c) => ({
      key: `t-${c.key}`,
      label: c.label,
      info: 'table',
      sort: (r) => r.table[c.key].rate,
      render: (r) => <RateCell s={r.table[c.key]} pts tint={r.table[c.key].n ? r.table[c.key].rate - r.hit.rate : undefined} />,
    })),
  ];

  const clutchCols: Column<WizardPlayerStats>[] = [
    playerCol,
    {
      key: 'clutch',
      label: 'Clutch-Treffer',
      info: 'clutch',
      sort: (r) => r.clutch.rate,
      render: (r) => <RateCell s={r.clutch} pts tint={r.clutch.n ? r.clutch.rate - wa.global.clutchRate : undefined} />,
    },
    {
      key: 'lead',
      label: 'Lead-Conv.',
      info: 'leadConversion',
      sort: (r) => r.leadConversion.rate,
      render: (r) =>
        r.leadConversion.n ? (
          <span className="inline-flex flex-col items-end leading-tight">
            <span className="text-ink">{fmtPct(r.leadConversion.rate)}</span>
            <span className={cx('text-2xs', nTone(r.leadConversion.n))}>
              {r.leadConversion.wins}/{r.leadConversion.n}
            </span>
          </span>
        ) : (
          <span className="text-dim">–</span>
        ),
    },
    {
      key: 'desp',
      label: 'Desperation Δ',
      info: 'desperation',
      sort: (r) => r.desperation.delta,
      render: (r) =>
        r.desperation.n ? (
          <span className="inline-flex flex-col items-end leading-tight">
            <span className={r.desperation.delta > 10 ? 'text-warn' : 'text-ink'}>{fmtSigned(r.desperation.delta, 0)} pp</span>
            <span className="text-2xs text-dim">
              EV <span className={r.desperation.ev >= 0 ? 'text-pos' : 'text-neg'}>{fmtSigned(r.desperation.ev, 1)}</span> · <span className={nTone(r.desperation.n)}>n={r.desperation.n}</span>
            </span>
          </span>
        ) : (
          <span className="text-dim">–</span>
        ),
    },
  ];

  const swingBtn = (s: WizardPlayerStats['wpa']['best'], good: boolean) =>
    s && s.value !== 0 ? (
      <button type="button" className="press hit inline-flex min-h-9 flex-col items-end leading-tight hover:underline" onClick={() => p.openGame(s.gameId)}>
        <span className={good ? 'font-semibold text-pos' : 'font-semibold text-neg'}>{fmtSigned(s.value * 100, 1)} pp</span>
        <span className="text-2xs text-dim">Runde {s.round + 1} · öffnen</span>
      </button>
    ) : (
      <span className="text-dim">–</span>
    );

  const wpaCols: Column<WizardPlayerStats>[] = [
    playerCol,
    { key: 'wpg', label: 'WPA / Spiel', info: 'wpa', sort: (r) => r.wpa.perGame, render: (r) => <Signed v={r.wpa.perGame * 100} suffix=" pp" /> },
    { key: 'wpt', label: 'WPA gesamt', info: 'wpa', sort: (r) => r.wpa.total, render: (r) => <Signed v={r.wpa.total * 100} d={0} suffix=" pp" /> },
    { key: 'wpc', label: 'Clutch-WPA', info: 'wpa', sort: (r) => r.wpa.clutch, render: (r) => <Signed v={r.wpa.clutch * 100} d={0} suffix=" pp" /> },
    { key: 'best', label: 'Bester Swing', sort: (r) => r.wpa.best?.value ?? 0, render: (r) => swingBtn(r.wpa.best, true) },
    { key: 'worst', label: 'Größter Choke', sort: (r) => -(r.wpa.worst?.value ?? 0), render: (r) => swingBtn(r.wpa.worst, false) },
  ];

  const trumpCols: Column<WizardPlayerStats>[] = [
    playerCol,
    ...TRUMPS.map<Column<WizardPlayerStats>>((t) => ({
      key: `tr-${t}`,
      label: (
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: TRUMP_DOT[t] }} />
          {TRUMP_LABEL[t]}
        </span>
      ),
      info: 'trump',
      sort: (r) => r.trump[t].rate,
      render: (r) => <RateCell s={r.trump[t]} pts />,
    })),
  ];

  const wpKr = wpView?.kr;
  const wpKrSeat = wpView && wpKr && wpKr.index >= 0 ? (() => {
    const row = wpaFromSeries(wpView.wp)[wpKr.index] ?? [];
    let best = 0;
    row.forEach((v, i) => {
      if (v > (row[best] ?? 0)) best = i;
    });
    return best;
  })() : -1;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid-bento">
        {/* 1. Rangliste */}
        <Card
          className="md:col-span-2 xl:col-span-3"
          accent="wiz"
          jump="Rangliste"
          title="Rangliste · Core & Konstanz"
          info={bayes ? 'bayes' : 'placement'}
          n={wa.games}
          actions={bayes ? <Badge tone="wiz">Empirical Bayes</Badge> : undefined}
        >
          <DataTable rows={rows} columns={coreCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'pl', dir: 'desc' }} rank={(r) => p.players.get(r.playerId)?.color} />
        </Card>

        {/* 1a. Plätze je Spielerzahl */}
        <Card
          className="md:col-span-2 xl:col-span-3"
          title="Plätze nach Spielerzahl"
          info="recordWizard"
          n={wa.games}
          subtitle="Je Tischgröße ein Feld pro Platz, links Platz 1 · Record = Duelle gegen jeden Mitspieler"
          bodyClass="py-1"
        >
          <DataTable rows={rows} columns={placeCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'record', dir: 'desc' }} rank={(r) => p.players.get(r.playerId)?.color} />
        </Card>

        {/* 1b. Early-, Mid- & Lategame */}
        <PhaseCard className="md:col-span-2 xl:col-span-3" phases={wa.phases} ids={rows.map((r) => r.playerId)} players={p.players} />

        {/* 2. Elo-Verlauf */}
        <Card className="md:col-span-2 xl:col-span-3" jump="Elo" title="Wizard-Elo 4.0 – Verlauf" info="elo" n={p.prep.wizard.length} subtitle="Alle abgeschlossenen Wizard-Partien chronologisch · Vorsprung zählt · filterunabhängig">
          {p.prep.wizard.length >= 1 ? (
            <LineChart
              series={eloSeries}
              height={260}
              ariaLabel="Elo-Verlauf der Spieler über alle Wizard-Partien"
              xLabel={(i) => (i ? `#${i}` : 'Start')}
              tipTitle={(i) => (i ? `Partie ${i} · ${fmtDate(elo.games[i - 1]!.t)}` : 'Start')}
              tipFormat={(v) => fmtElo(v)}
              yFormat={(v) => fmtElo(v)}
              refLines={[{ y: elo.start, label: `Start ${elo.start}` }]}
            />
          ) : (
            <p className="text-sm text-dim">Noch keine Partien.</p>
          )}
        </Card>

        {/* 3. Bidding */}
        <Card className="md:col-span-2 xl:col-span-3" jump="Ansagen" title="Bidding, Stiche & Präzision" info="hitRate" n={wa.rounds} subtitle="Hit-Rate nach Bid-Höhe mit Stichprobe · MSE < 0 = Overbidder">
          <DataTable rows={rows} columns={bidCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'hit', dir: 'desc' }} />
        </Card>

        <Card className="md:col-span-2" jump="Kalibrierung" title="Kalibrierungs-Plot" info="calibration" n={rows.filter((r) => calIds.includes(r.playerId)).reduce((a, r) => a + r.calibration.reduce((x, c) => x + c.n, 0), 0)} subtitle="x = Ansage · y = Ø gemachte Stiche · 45°-Linie = perfekt kalibriert">
          <div className="mb-3">
            <PlayerChips ids={byRounds.map((r) => r.playerId)} players={p.players} selected={calIds} onChange={setCalSel} max={3} />
          </div>
          {calPoints.length ? (
            <ScatterChart
              points={calPoints}
              height={300}
              xTitle="Angesagte Stiche"
              yTitle="Ø tatsächliche Stiche"
              xDomain={calDom}
              yDomain={calDom}
              diagonal
              connectGroups
              labels={false}
              wholeTicks
              ariaLabel="Kalibrierung: angesagte vs. gemachte Stiche"
            />
          ) : (
            <p className="py-6 text-center text-sm text-dim">Spieler auswählen.</p>
          )}
          <Note>Punktgröße ∝ √n. Punkte oberhalb der Diagonale: mehr Stiche als angesagt (Underbid), unterhalb: Overbid.</Note>
        </Card>

        {/* 4. EV & Risiko */}
        <Card jump="Risiko" title="Risiko / Rendite" info="quadrant" n={rr.length} subtitle="Split an den Gruppen-Medianen">
          {rrPoints.length >= 2 ? (
            <ScatterChart
              points={rrPoints}
              height={300}
              xTitle="Volatilität σ (Pkt/Runde)"
              yTitle="Ø Pkt / Runde"
              quadrants={{ x: medVol, y: medPpr, labels: [QUADRANT_LABEL.dominant, QUADRANT_LABEL.highrisk, QUADRANT_LABEL.passive, QUADRANT_LABEL.chaos] }}
              ariaLabel="Risiko-Rendite-Scatterplot"
              xFormat={(v) => fmtAxis(v)}
            />
          ) : (
            <p className="py-6 text-center text-sm text-dim">Mindestens zwei Spieler nötig.</p>
          )}
        </Card>

        <Card className="md:col-span-2 xl:col-span-3" jump="Punktewert" title="Expected Value je Bid-Level" info="ev" n={wa.rounds} subtitle="Ø Punkte bei Treffer vs. Ø Verlust bei Miss · EV = Ø Rundenpunkte je Ansage">
          <DataTable rows={rows} columns={evCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'hitp', dir: 'desc' }} />
        </Card>

        {/* 5. Kontext */}
        <Card className="md:col-span-2" jump="Sitzplatz" title="Seat-/Positions-Matrix" info="seat" n={wa.rounds} subtitle="Hit-Rate · Ø Pkt je Ansage-Position · Tönung = Abweichung zur eigenen Hit-Rate, blasser bei wenigen Runden">
          <DataTable rows={rows} columns={seatCols} rowKey={(r) => r.playerId} />
        </Card>

        <Card title="Geber-Fluch" info="dealerCurse" n={curseRows.reduce((a, r) => a + r.x.n, 0)} subtitle="Trifft der Geber seltener, wenn eine Ansage gesperrt ist?">
          <KAdjBars rows={curseRows} nameOf={nameOf} ariaLabel="Geber-Fluch: Trefferquote als gesperrter Geber minus Trefferquote in den übrigen Runden" empty="Keine Geber-Runden mit Sperre im Filter." />
          <Note>Verglichen mit den eigenen Runden ohne Sperre bei ähnlich vielen Karten. Grau = Unterschied kann noch Zufall sein.</Note>
        </Card>

        <Card className="md:col-span-2 xl:col-span-3" title="Tisch-Dynamik" info="table" n={wa.rounds} subtitle="Performance nach Σ Ansagen − k · Tönung = Abweichung zur eigenen Hit-Rate, blasser bei wenigen Runden">
          <DataTable rows={rows} columns={tableCols} rowKey={(r) => r.playerId} />
        </Card>

        {/* 6. Phasen & Clutch */}
        <Card
          className="md:col-span-2 xl:col-span-3"
          jump="Druck"
          title="Clutch, Führungen & Verzweiflung"
          info="clutch"
          n={rows.reduce((a, r) => a + r.clutch.n, 0)}
          subtitle="Letzte 3 Runden · Siege nach Halbzeitführung · riskantere Ansagen bei Rückstand"
        >
          <DataTable rows={rows} columns={clutchCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'clutch', dir: 'desc' }} />
        </Card>

        {/* 7. Tilt */}
        <Card className="md:col-span-2 xl:col-span-1" title="Tilt-Detektor" info="tilt" n={tiltRows.reduce((a, r) => a + r.x.n, 0)} subtitle="Trefferquote direkt nach −20 oder schlechter">
          <KAdjBars rows={tiltRows} nameOf={nameOf} ariaLabel="Tilt-Detektor: Trefferquote nach einem harten Fehlschlag minus Trefferquote in den übrigen Runden" empty="Noch keine Runden nach einem harten Fehlschlag." />
          <Note>Links = trifft danach seltener, rechts = öfter. Verglichen mit den eigenen übrigen Runden bei ähnlich vielen Karten. Grau = kann noch Zufall sein.</Note>
        </Card>

        {/* 8. WPA */}
        <Card className="md:col-span-2" title="Win Probability Added" info="wpa" n={wa.rounds} subtitle="Clutch-Swings & Chokes · Tippen öffnet die Partie">
          <DataTable rows={rows} columns={wpaCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'wpg', dir: 'desc' }} />
        </Card>

        <Card
          className="md:col-span-2 xl:col-span-3"
          jump="Siegchance"
          title="Siegchance je Runde"
          info="winProb"
          n={wpEntry?.d.rounds.length}
          subtitle={
            wpView && wpKr && wpKr.index >= 0 && wpEntry
              ? `Schlüsselrunde ${wpKr.index + 1}: Swing ${fmtNum(wpKr.swing * 100, 0)} pp${wpKrSeat >= 0 ? ` · ${nameOf(wpEntry.g.seats[wpKrSeat] ?? '')}` : ''}`
              : 'Letzte 15 Partien im Filter'
          }
          actions={
            wpEntry ? (
              <Button size="sm" variant="ghost" onClick={() => p.openGame(wpEntry.g.id)}>
                Partie öffnen
              </Button>
            ) : undefined
          }
        >
          {wpEntry && wpView ? (
            <>
              <div className="mb-3">
                <GameSelect entries={wpGames} value={wpEntry.g.id} onChange={setWpSel} nameOf={nameOf} />
              </div>
              <WinProbHistory
                items={wpView.series}
                history={wpView.wp}
                height={260}
                xLabel={(i) => (i === 0 ? 'Start' : `R${i}`)}
                tipTitle={(i) => (i === 0 ? 'Vor Runde 1' : `Nach Runde ${i} (${i} Karten)`)}
                highlightX={wpKr && wpKr.index >= 0 ? wpKr.index + 1 : null}
                ariaLabel="Verlauf der Siegwahrscheinlichkeit pro Runde"
              />
            </>
          ) : (
            <p className="py-6 text-center text-sm text-dim">Keine Partie im Filter.</p>
          )}
        </Card>

        {/* 9. Sonderkarten */}
        <SpecialCard className="md:col-span-2 xl:col-span-3" special={wa.special} ids={rows.map((r) => r.playerId)} players={p.players} openGame={p.openGame} />

        {/* 10. Trumpf */}
        {anyTrump ? (
          <Card className="md:col-span-2 xl:col-span-3" jump="Trumpf" title="Trumpf-Statistik" info="trump" n={rows.reduce((a, r) => a + TRUMPS.reduce((s, t) => s + r.trump[t].n, 0), 0)}>
            <DataTable rows={rows} columns={trumpCols} rowKey={(r) => r.playerId} />
          </Card>
        ) : (
          <p className="px-1 text-xs text-dim md:col-span-2 xl:col-span-3">Eine Trumpf-Statistik erscheint hier, sobald eine Partie mit „Trumpf tracken“ gespielt wurde (Schalter beim Anlegen).</p>
        )}
      </div>
    </div>
  );
}
