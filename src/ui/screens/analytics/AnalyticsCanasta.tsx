import { useMemo, useState } from 'react';
import {
  BREAKDOWN_KEYS,
  BREAKDOWN_LABEL,
  DUO_MIN_GAMES,
  LIFT_MIN_HANDS,
  type Breakdown,
  type CanastaPlayerStats,
  type DuoStats,
  type TeammateLift,
  type ValueRef,
} from '../../../analytics/canastaAnalytics';
import { eloTimeline } from '../../../analytics/eloViews';
import { count } from '../../../analytics/format';
import { playerRecords, recordSort, recordText, type Tally } from '../../../analytics/records';
import { THRESHOLD_ZONES, type ThresholdZone } from '../../../engine/canasta';
import type { Player } from '../../../domain/types';
import { DivergingBars, Heatmap, LineChart, StackedHBar, type LineSeries } from '../../charts/charts';
import { Avatar, Badge, Card, ConfBadge, Empty, fmtDate, fmtInt, fmtNum, fmtPct, fmtSigned, Meter, Segmented, Sheet, signTone, Stat, cx, fmtElo } from '../../components/ui';
import { RecordNum } from '../../components/Record';
import { DataTable, eligible, PlayerLabel, type Column, type SectionProps } from './shared';

/** Validierte Palette in fester Reihenfolge (Score-Anatomie). */
export const BD_COLORS: Record<keyof Breakdown, string> = {
  pure: '#338CED',
  mixed: '#E76624',
  wild: '#00A888',
  table: '#D28E05',
  redThrees: '#E24D8B',
  goOut: '#0AAC23',
  hand: '#EB6263',
};

const ZONE_LABEL: Record<ThresholdZone, string> = {
  15: '< 0 · 15',
  50: '0–1495 · 50',
  90: '1500–2995 · 90',
  120: '≥ 3000 · 120',
};

const WIDE = 'md:col-span-2 xl:col-span-3';
const colorOf = (players: Map<string, Player>, id: string) => players.get(id)?.color ?? '#64748B';
const winsText = (w: number) => fmtNum(w, Number.isInteger(w) ? 0 : 1);

function RateCell({ value, ci, n }: { value: number; ci?: { lo: number; hi: number }; n?: number }) {
  return (
    <div className="ml-auto flex w-24 flex-col items-end gap-1">
      <span className="tnum">
        {fmtPct(value, 1)}
        {n !== undefined && <ConfBadge n={n} />}
      </span>
      <Meter value={value} ci={ci} tone="bg-can" />
    </div>
  );
}

function SubN({ n }: { n: number }) {
  return <span className="ml-1 text-2xs text-dim tnum">n={fmtInt(n)}</span>;
}

/** kleiner Record hinter einer Quote: sagt zugleich, aus wie vielen Partien */
const SubRecord = ({ r }: { r: Tally }) => <span className="ml-1.5 text-2xs text-dim tnum">{recordText(r)}</span>;

function RefButton({ r, openGame, format = fmtInt }: { r: ValueRef | null; openGame: (id: string) => void; format?: (v: number) => string }) {
  if (!r) return <span className="text-dim">–</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openGame(r.gameId);
      }}
      className="press hit min-h-9 min-w-9 text-ink underline decoration-can/50 underline-offset-4 hover:decoration-can"
    >
      {format(r.value)}
    </button>
  );
}

function DuoLabel({ duo, players, n }: { duo: Pick<DuoStats, 'a' | 'b'>; players: Map<string, Player>; n?: number }) {
  const a = players.get(duo.a);
  const b = players.get(duo.b);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex -space-x-1.5">
        <Avatar player={a} size={24} />
        <Avatar player={b} size={24} />
      </span>
      <span className="truncate text-sm text-ink">
        {a?.name ?? '?'} & {b?.name ?? '?'}
      </span>
      {n !== undefined && <ConfBadge n={n} />}
    </span>
  );
}

export function AnalyticsCanasta(p: SectionProps) {
  const { bundle, prep, filters, players, openGame } = p;
  const can = bundle.canasta;
  const bayes = filters.bayes;
  const ranked = useMemo(() => eligible(can.players, filters), [can.players, filters]);
  const statOf = useMemo(() => new Map(can.players.map((x) => [x.playerId, x])), [can.players]);
  const records = useMemo(() => playerRecords(bundle.set), [bundle.set]);
  const [bdMode, setBdMode] = useState<'hand' | 'total'>('hand');
  const [duoSel, setDuoSel] = useState<DuoStats | null>(null);

  /* ------------------------------------------------------------ Rangliste */
  const rankCols: Column<CanastaPlayerStats>[] = [
    { key: 'player', label: 'Spieler', render: (r) => <PlayerLabel id={r.playerId} player={players.get(r.playerId)} n={r.games} /> },
    { key: 'record', label: 'Record', info: 'recordCanasta', render: (r) => <RecordNum r={records.get(r.playerId)!.canasta!} className="text-base" />, sort: (r) => recordSort(records.get(r.playerId)?.canasta) },
    {
      key: 'pl',
      label: bayes ? 'Platz-Score (Bayes)' : 'Platz-Score',
      info: bayes ? 'bayes' : 'placement',
      render: (r) => fmtNum(bayes ? r.adj.placement : r.placement, 1),
      sort: (r) => (bayes ? r.adj.placement : r.placement),
    },
    { key: 'elo', label: 'Elo', info: 'canastaElo', render: (r) => <span className="font-semibold">{fmtElo(r.elo)}</span>, sort: (r) => r.elo },
    {
      key: 'wr',
      label: bayes ? 'WR (Bayes)' : 'Winrate',
      info: bayes ? 'bayes' : 'winRate',
      render: (r) => <RateCell value={bayes ? r.adj.winRate : r.winRate} ci={r.winCI} />,
      sort: (r) => (bayes ? r.adj.winRate : r.winRate),
    },
    { key: 'games', label: 'Sp.', info: 'games', best: 'none', render: (r) => fmtInt(r.games), sort: (r) => r.games },
    {
      key: 'single',
      label: 'Einzel-WR',
      info: 'winRate',
      render: (r) => (r.single.games ? (
        <>
          {fmtPct(r.single.rate)}
          <SubRecord r={records.get(r.playerId)!.canasta!.single} />
        </>
      ) : (
        <span className="text-dim">–</span>
      )),
      sort: (r) => r.single.rate,
    },
    {
      key: 'team',
      label: 'Team-WR',
      info: 'winRate',
      render: (r) => (r.team.games ? (
        <>
          {fmtPct(r.team.rate)}
          <SubRecord r={records.get(r.playerId)!.canasta!.team} />
        </>
      ) : (
        <span className="text-dim">–</span>
      )),
      sort: (r) => r.team.rate,
    },
    { key: 'final', label: 'Ø Endpkt.', info: 'avgFinal', render: (r) => fmtInt(r.avgFinal), sort: (r) => r.avgFinal },
    { key: 'pph', label: 'Ø Pkt/Hand', info: 'perHand', render: (r) => fmtInt(r.avgPerHand), sort: (r) => r.avgPerHand },
    { key: 'med', label: 'Median/Hand', info: 'perHand', render: (r) => fmtInt(r.medianPerHand), sort: (r) => r.medianPerHand, wideOnly: true },
    { key: 'sd', label: 'σ/Hand', info: 'perHand', best: 'none', render: (r) => fmtInt(r.sdPerHand), sort: (r) => r.sdPerHand, wideOnly: true },
    { key: 'rae', label: 'RAE', info: 'rae', render: (r) => fmtNum(r.rae, 2), sort: (r) => r.rae },
    {
      key: 'pace',
      label: 'Pace',
      info: 'pace',
      best: 'low',
      render: (r) => (r.pace.n ? (
        <>
          {fmtNum(r.pace.avg, 1)}
          <SubN n={r.pace.n} />
        </>
      ) : (
        <span className="text-dim">–</span>
      )),
      sort: (r) => (r.pace.n ? r.pace.avg : 999),
    },
    { key: 'neg', label: 'Neg.-Quote', info: 'negRate', best: 'low', render: (r) => fmtPct(r.negRate, 1), sort: (r) => r.negRate },
  ];

  /* ------------------------------------------------------------ Elo-Verlauf */
  // jede Linie beginnt beim Startwert, direkt vor der ersten eigenen Partie
  const elo = useMemo(() => eloTimeline(prep, 'canasta', ranked.map((r) => r.playerId)), [ranked, prep]);
  const eloSeries = elo.paths.map<LineSeries>((x) => ({ id: x.playerId, label: players.get(x.playerId)?.name ?? '?', short: players.get(x.playerId)?.initials, color: colorOf(players, x.playerId), values: x.r, origin: true }));

  /* --------------------------------------------------------------- Anatomie */
  const anatomy = useMemo(() => ranked.filter((r) => r.detailedHands > 0), [ranked]);
  const bdKeys = useMemo(() => BREAKDOWN_KEYS.filter((k) => k !== 'wild' || anatomy.some((r) => r.breakdown.wild !== 0)), [anatomy]);
  const bdRows = anatomy.map((r) => {
    const bd = bdMode === 'hand' ? r.breakdownPerHand : r.breakdown;
    const segs = bdKeys.map((k) => ({ key: k, label: BREAKDOWN_LABEL[k], value: bd[k], color: BD_COLORS[k] }));
    return { id: r.playerId, label: players.get(r.playerId)?.name ?? '?', segs, total: segs.reduce((a, s) => a + s.value, 0) };
  });
  const anatomyCols: Column<CanastaPlayerStats>[] = [
    { key: 'player', label: 'Spieler', render: (r) => <PlayerLabel id={r.playerId} player={players.get(r.playerId)} n={r.detailedGames} sub={`${fmtInt(r.detailedHands)} Detail-Hände`} /> },
    { key: 'pg', label: 'Reine / Spiel', info: 'anatomy', render: (r) => fmtNum(r.purePerGame, 2), sort: (r) => r.purePerGame },
    { key: 'mg', label: 'Gem. / Spiel', info: 'anatomy', render: (r) => fmtNum(r.mixedPerGame, 2), sort: (r) => r.mixedPerGame },
    { key: 'ph', label: 'Reine / Hand', render: (r) => fmtNum(r.purePerHand, 2), sort: (r) => r.purePerHand },
    { key: 'mh', label: 'Gem. / Hand', render: (r) => fmtNum(r.mixedPerHand, 2), sort: (r) => r.mixedPerHand },
    {
      key: 'purity',
      label: 'Purity',
      info: 'purity',
      render: (r) => (
        <div className="ml-auto flex w-24 flex-col items-end gap-1">
          <span>
            {fmtPct(r.purity, 1)}
            <SubN n={r.pureCount + r.mixedCount} />
          </span>
          <Meter value={r.purity} tone="bg-can" />
        </div>
      ),
      sort: (r) => r.purity,
    },
  ];

  /* --------------------------------------------------------------- Closing */
  const closingCols: Column<CanastaPlayerStats>[] = [
    { key: 'player', label: 'Spieler', render: (r) => <PlayerLabel id={r.playerId} player={players.get(r.playerId)} n={r.detailedHands} sub={`${fmtInt(r.detailedHands)} Detail-Hände`} /> },
    { key: 'out', label: 'Going-Out', info: 'goOut', render: (r) => (r.detailedHands ? fmtPct(r.goOutRate, 1) : <span className="text-dim">–</span>), sort: (r) => (r.detailedHands ? r.goOutRate : -1) },
    { key: 'conc', label: 'Verdeckt', info: 'goOut', render: (r) => (r.detailedHands ? fmtPct(r.concealedRate, 1) : <span className="text-dim">–</span>), sort: (r) => (r.detailedHands ? r.concealedRate : -1) },
    {
      key: 'caught',
      label: 'Caught-Heavy',
      info: 'caughtHeavy',
      render: (r) => (r.caughtHeavy.n ? (
        <>
          <span className="text-neg">−{fmtInt(r.caughtHeavy.avg)}</span>
          <SubN n={r.caughtHeavy.n} />
        </>
      ) : (
        <span className="text-dim">–</span>
      )),
      sort: (r) => r.caughtHeavy.avg,
    },
    { key: 'big', label: 'Größte Hand', render: (r) => <RefButton r={r.biggestHand} openGame={openGame} />, sort: (r) => r.biggestHand?.value ?? -1e9 },
    { key: 'cb', label: 'Max. Comeback', render: (r) => <RefButton r={r.biggestComeback} openGame={openGame} />, sort: (r) => r.biggestComeback?.value ?? 0 },
    { key: 'ded', label: 'Max. Abzug', render: (r) => <RefButton r={r.heaviestDeduction} openGame={openGame} format={(v) => `−${fmtInt(v)}`} />, sort: (r) => r.heaviestDeduction?.value ?? 0 },
  ];

  const zoneCols: Column<CanastaPlayerStats>[] = [
    { key: 'player', label: 'Spieler', render: (r) => <PlayerLabel id={r.playerId} player={players.get(r.playerId)} n={r.games} /> },
    ...THRESHOLD_ZONES.filter((z) => ranked.some((r) => r.zones[z].n > 0)).map(
      (z): Column<CanastaPlayerStats> => ({
        key: `z${z}`,
        label: ZONE_LABEL[z],
        info: 'zones',
        render: (r) => {
          const s = r.zones[z];
          return s.n ? (
            <>
              <span className={signTone(s.avg)}>{fmtInt(s.avg)}</span>
              <SubN n={s.n} />
            </>
          ) : (
            <span className="text-dim">–</span>
          );
        },
        sort: (r) => (r.zones[z].n ? r.zones[z].avg : -1e9),
      }),
    ),
    {
      key: 'f3k',
      label: 'Hände ab 3000',
      info: 'from3000',
      best: 'low',
      render: (r) => (r.from3000.n ? (
        <>
          {fmtNum(r.from3000.avg, 1)}
          <SubN n={r.from3000.n} />
        </>
      ) : (
        <span className="text-dim">–</span>
      )),
      sort: (r) => (r.from3000.n ? r.from3000.avg : 999),
    },
  ];

  // Top-Highlights über alle (gefilterten) Spieler
  const topHand = ranked.reduce<{ r: CanastaPlayerStats; v: ValueRef } | null>((best, r) => (r.biggestHand && (!best || r.biggestHand.value > best.v.value) ? { r, v: r.biggestHand } : best), null);
  const topComeback = ranked.reduce<{ r: CanastaPlayerStats; v: ValueRef } | null>((best, r) => (r.biggestComeback && (!best || r.biggestComeback.value > best.v.value) ? { r, v: r.biggestComeback } : best), null);
  const topDed = ranked.reduce<{ r: CanastaPlayerStats; v: ValueRef } | null>((best, r) => (r.heaviestDeduction && (!best || r.heaviestDeduction.value > best.v.value) ? { r, v: r.heaviestDeduction } : best), null);

  /* ---------------------------------------------------------------- Synergie */
  const teamGames = bundle.set.canasta.filter((e) => e.g.config.mode === 'teams').length;
  const duoMap = useMemo(() => new Map(can.duos.map((d) => [`${d.a}|${d.b}`, d])), [can.duos]);
  const duoIds = useMemo(() => {
    const s = new Set<string>();
    for (const d of can.duos) {
      s.add(d.a);
      s.add(d.b);
    }
    return [...s].sort((x, y) => (statOf.get(y)?.team.games ?? 0) - (statOf.get(x)?.team.games ?? 0));
  }, [can.duos, statOf]);
  const lookupDuo = (r: string, c: string) => {
    const [x, y] = [r, c].sort();
    return duoMap.get(`${x}|${y}`) ?? null;
  };
  const duoCols: Column<DuoStats>[] = [
    { key: 'duo', label: 'Duo', render: (d) => <DuoLabel duo={d} players={players} n={d.games} /> },
    { key: 'games', label: 'Sp.', info: 'games', best: 'none', render: (d) => fmtInt(d.games), sort: (d) => d.games },
    { key: 'wins', label: 'Siege', render: (d) => winsText(d.wins), sort: (d) => d.wins },
    { key: 'wr', label: 'Team-WR', info: 'winRate', render: (d) => fmtPct(d.winRate, 1), sort: (d) => d.winRate },
    { key: 'pph', label: 'Ø Pkt/Hand', info: 'perHand', render: (d) => fmtInt(d.avgPerHand), sort: (d) => d.avgPerHand },
    { key: 'lift', label: 'Synergie-Lift', info: 'synergy', render: (d) => <span className={cx('font-semibold', d.games < DUO_MIN_GAMES ? 'text-muted' : signTone(d.lift))}>{fmtSigned(d.lift, 1)} pp</span>, sort: (d) => d.lift },
  ];
  // Ohne Vergleichshände (Partner spielten nur mit dieser Person) gibt es keinen Lift – ±0 wäre eine erfundene Zahl
  const liftRows = can.teammateLift.filter((t) => t.hands > 0 && (statOf.get(t.playerId)?.games ?? 0) >= filters.minN);

  const detailed = can.detailedHands > 0;

  return (
    <div className="grid-bento">
      <Card
        className={WIDE}
        accent="can"
        jump="Rangliste"
        title="Canasta-Rangliste"
        info={bayes ? 'bayes' : 'placement'}
        n={can.games}
        subtitle={`${ranked.length} Spieler mit ≥ ${filters.minN} Partien`}
        actions={bayes ? <Badge tone="wiz">Bayes-adjustiert</Badge> : undefined}
        bodyClass="py-1"
      >
        <DataTable rows={ranked} columns={rankCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'pl', dir: 'desc' }} rank={(r) => players.get(r.playerId)?.color} />
      </Card>

      <Card className={WIDE} jump="Elo" title="Canasta-Elo 4.0 – Verlauf" info="canastaElo" n={prep.canasta.length} subtitle="Alle abgeschlossenen Canasta-Partien chronologisch · Vorsprung zählt · filterunabhängig">
        {eloSeries.length ? (
          <LineChart
            series={eloSeries}
            height={240}
            ariaLabel="Canasta-Elo-Verlauf je Spieler"
            refLines={[{ y: elo.start, label: `Start ${elo.start}` }]}
            xLabel={(i) => (i ? `#${i}` : 'Start')}
            tipTitle={(i) => (i ? `Partie ${i} · ${fmtDate(elo.games[i - 1]!.t)}` : 'Start')}
            tipFormat={(v) => fmtElo(v)}
            yFormat={(v) => fmtElo(v)}
          />
        ) : (
          <p className="py-6 text-center text-sm text-dim">Keine Elo-Historie</p>
        )}
      </Card>

      {/* --------------------------------------------------------- Anatomie */}
      {!detailed && (
        <Card className={WIDE} title="Mehr Auswertungen mit Detail-Händen" info="anatomy">
          <p className="text-sm leading-relaxed text-muted">
            Bisher sind nur die Punkte je Hand erfasst. Wählt ihr beim Eintragen „Detail“, erscheinen hier auch reine und gemischte Canastas, rote Dreien, wer wie oft ausmacht und was Karten auf der Hand kosten.
          </p>
        </Card>
      )}
      {detailed && (
        <Card className={WIDE} jump="Anatomie" title="Punkte- & Canasta-Anatomie" info="anatomy" n={can.detailedHands} subtitle={`Aus ${count(can.detailedHands, 'Detail-Hand', 'Detail-Händen')}`} bodyClass="py-1">
          <DataTable rows={anatomy} columns={anatomyCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'purity', dir: 'desc' }} />
        </Card>
      )}

      {detailed && (
        <Card
          className={WIDE}
          title="Score-Breakdown"
          info="anatomy"
          n={can.detailedHands}
          subtitle={bdMode === 'hand' ? 'Ø Beitrag pro Detail-Hand' : 'Absolute Summe über alle Detail-Hände'}
          actions={
            <Segmented
              size="sm"
              value={bdMode}
              onChange={setBdMode}
              options={[
                { value: 'hand', label: 'Ø / Hand' },
                { value: 'total', label: 'Absolut' },
              ]}
            />
          }
        >
          <StackedHBar
            rows={bdRows}
            ariaLabel="Score-Breakdown je Spieler: Reine, Gemischte, Tisch, Rote Dreien, Ausmachen, Hand-Abzüge"
            legend={bdKeys.map((k) => ({ key: k, label: BREAKDOWN_LABEL[k], color: BD_COLORS[k] }))}
            format={(v) => fmtNum(v, bdMode === 'hand' ? 1 : 0)}
          />
        </Card>
      )}

      {/* ----------------------------------------------------------- Closing */}
      <div className={cx(WIDE, 'grid gap-2 sm:auto-cols-fr sm:grid-flow-col')}>
        {[
          { label: 'Größte Einzelhand', x: topHand, fmt: (v: number) => fmtInt(v), tone: 'text-pos' },
          { label: 'Größtes Comeback', x: topComeback, fmt: (v: number) => `${fmtInt(v)} Pkt.`, tone: 'text-ink' },
          { label: 'Heftigster Hand-Abzug', x: detailed ? topDed : null, fmt: (v: number) => `−${fmtInt(v)}`, tone: 'text-neg' },
        ].map(
          (h) =>
            h.x && (
              <button key={h.label} type="button" onClick={() => openGame(h.x!.v.gameId)} className="press text-left">
                <Stat label={h.label} value={h.fmt(h.x.v.value)} tone={h.tone} sub={`${players.get(h.x.r.playerId)?.name ?? '?'} · Partie öffnen ›`} />
              </button>
            ),
        )}
      </div>

      {detailed && (
        <Card className={WIDE} jump="Ausmachen" title="Closing & Risiko" info="goOut" n={can.detailedHands} subtitle="Wer macht aus, wer wird mit vollen Händen erwischt? Quoten aus Detail-Händen" bodyClass="py-1">
          <DataTable rows={ranked} columns={closingCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'out', dir: 'desc' }} />
        </Card>
      )}

      <Card className={WIDE} jump="Schwellen" title="Schwellen-Effizienz" info="zones" n={can.hands} subtitle="Ø Punkte / Hand nach Erstmeldungs-Hürde (Stand vor der Hand)" bodyClass="py-1">
        <DataTable rows={ranked} columns={zoneCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'z120', dir: 'desc' }} dense />
      </Card>

      {/* ---------------------------------------------------------- Synergie */}
      {teamGames === 0 || can.duos.length === 0 ? (
        <div className={WIDE}>
          <Empty title="Keine Team-Partien im Filter" hint="Duo-Matrix, Synergie-Lift und Teammate-Lift benötigen Partner-Canasta (2v2 / 3v3). Setze den Modus-Filter auf „Einzel & Team“ oder „Nur Team“." />
        </div>
      ) : (
        <>
          <Card className="md:col-span-2 xl:col-span-2" jump="Partner" title="Duo-Matrix" info="synergy" n={teamGames} subtitle="Team-Winrate · Farbe = Synergie-Lift · Zelle antippen für Details">
            <Heatmap
              rows={duoIds.map((id) => ({
                id,
                label: (
                  <span className="flex items-center justify-end gap-1.5">
                    <span className="max-w-[72px] truncate">{players.get(id)?.name ?? '?'}</span>
                    <Avatar player={players.get(id)} size={22} />
                  </span>
                ),
              }))}
              cols={duoIds.map((id) => ({ id, label: <Avatar player={players.get(id)} size={24} /> }))}
              cell={(r, c) => {
                const d = lookupDuo(r, c);
                return d ? { value: (d.lift / 50) * (d.games / (d.games + DUO_MIN_GAMES)), text: `${fmtNum(d.winRate, 0)} %`, sub: `${d.games} Sp.` } : null;
              }}
              onCell={(r, c) => setDuoSel(lookupDuo(r, c))}
              ariaLabel="Duo-Matrix: Team-Winrate je Spielerpaar, eingefärbt nach Synergie-Lift"
            />
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-dim">
              <span className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-neg/50" /> negativer Lift
              </span>
              <span className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-pos/50" /> positiver Lift
              </span>
              <span>blass = wenige Partien</span>
            </div>
          </Card>

          <Card className="md:col-span-2 xl:col-span-1" title="Teammate-Lift" info="teammateLift" n={liftRows.reduce((a, t) => a + t.hands, 0)} subtitle="Δ Pkt/Hand der Partner mit vs. ohne Spieler">
            {liftRows.length ? (
              <>
                <DivergingBars
                  ariaLabel="Teammate-Lift je Spieler in Punkten pro Hand"
                  rows={liftRows.map((t) => ({
                    id: t.playerId,
                    label: players.get(t.playerId)?.name ?? '?',
                    value: t.lift,
                    sub: `${fmtInt(t.hands)} H.`,
                    muted: t.hands < LIFT_MIN_HANDS,
                  }))}
                  format={(v) => fmtNum(v, 0)}
                />
                {liftRows.some((t) => t.hands < LIFT_MIN_HANDS) && <p className="mt-2 text-xs text-dim">Blass = weniger als {LIFT_MIN_HANDS} gemeinsame Hände, noch kaum aussagekräftig.</p>}
                <div className="mt-3 flex flex-col gap-1">
                  {liftRows.map((t) => (
                    <LiftDetails key={t.playerId} t={t} players={players} />
                  ))}
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-sm leading-relaxed text-dim">Noch kein Vergleich möglich: Dafür müssen Partner auch mit anderen zusammen gespielt haben.</p>
            )}
          </Card>

          <Card className={WIDE} title="Duo-Statistik" info="synergy" n={can.duos.length} bodyClass="py-1">
            <DataTable rows={can.duos} columns={duoCols} rowKey={(d) => `${d.a}|${d.b}`} defaultSort={{ key: 'games', dir: 'desc' }} onRow={(d) => setDuoSel(d)} />
          </Card>
        </>
      )}

      <Sheet open={!!duoSel} onClose={() => setDuoSel(null)} title={duoSel ? `${players.get(duoSel.a)?.name ?? '?'} & ${players.get(duoSel.b)?.name ?? '?'}` : ''}>
        {duoSel && <DuoDetail duo={duoSel} players={players} statOf={statOf} />}
      </Sheet>
    </div>
  );
}

function DuoDetail({ duo, players, statOf }: { duo: DuoStats; players: Map<string, Player>; statOf: Map<string, CanastaPlayerStats> }) {
  const wa = statOf.get(duo.a)?.team.rate ?? 0;
  const wb = statOf.get(duo.b)?.team.rate ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <DuoLabel duo={duo} players={players} />
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Gemeinsame Spiele" value={fmtInt(duo.games)} sub={duo.games < 5 ? 'geringe Konfidenz' : undefined} info="games" n={duo.games} />
        <Stat label="Siege" value={winsText(duo.wins)} />
        <Stat label="Team-Winrate" value={fmtPct(duo.winRate, 1)} info="winRate" n={duo.games} />
        <Stat label="Ø Pkt / Hand" value={fmtInt(duo.avgPerHand)} sub={`${fmtInt(duo.hands)} Hände`} info="perHand" n={duo.hands} />
        <Stat className="col-span-2" label="Synergie-Lift" value={`${fmtSigned(duo.lift, 1)} pp`} tone={signTone(duo.lift)} info="synergy" n={duo.games} />
      </div>
      <pre className="whitespace-pre-wrap well p-3 font-mono text-[12px] leading-relaxed text-muted">
        {`Lift = WR(A,B) − (WR(A) + WR(B)) / 2\n     = ${fmtNum(duo.winRate, 1)} − (${fmtNum(wa, 1)} + ${fmtNum(wb, 1)}) / 2\n     = ${fmtSigned(duo.lift, 1)} pp`}
      </pre>
      <p className="text-xs text-dim">WR(A), WR(B) = individuelle Team-Modus-Winrate im aktuellen Filter.</p>
    </div>
  );
}

function LiftDetails({ t, players }: { t: TeammateLift; players: Map<string, Player> }) {
  return (
    <details className="group well">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 text-sm">
        <Avatar player={players.get(t.playerId)} size={22} />
        <span className="min-w-0 flex-1 truncate text-ink">{players.get(t.playerId)?.name ?? '?'}</span>
        <span className={cx('font-semibold tnum', t.hands < LIFT_MIN_HANDS ? 'text-muted' : signTone(t.lift))}>{fmtSigned(t.lift, 0)}</span>
        <span className="text-xs text-dim group-open:rotate-180">▾</span>
      </summary>
      <div className="border-t border-white/[0.06] px-3 py-2">
        {t.partners.length ? (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-dim">
                <th className="py-1 text-left font-medium">Partner</th>
                <th className="py-1 text-right font-medium">mit</th>
                <th className="py-1 text-right font-medium">ohne</th>
                <th className="py-1 text-right font-medium">Lift</th>
                <th className="py-1 text-right font-medium">Hände</th>
              </tr>
            </thead>
            <tbody>
              {t.partners.map((x) => (
                <tr key={x.partnerId} className="border-t border-white/[0.06]">
                  <td className="py-1.5 text-ink">{players.get(x.partnerId)?.name ?? '?'}</td>
                  <td className="py-1.5 text-right tnum text-ink">{fmtInt(x.withAvg)}</td>
                  <td className="py-1.5 text-right tnum text-muted">{fmtInt(x.withoutAvg)}</td>
                  <td className={cx('py-1.5 text-right font-semibold tnum', x.hands < LIFT_MIN_HANDS ? 'text-muted' : signTone(x.lift))}>{fmtSigned(x.lift, 0)}</td>
                  <td className="py-1.5 text-right tnum text-muted">{fmtInt(x.hands)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-2 text-xs text-dim">Keine Partner mit Baseline (jeder Partner spielte nur mit diesem Spieler).</p>
        )}
      </div>
    </details>
  );
}
