import { useMemo, useState } from 'react';
import { DNA_AXES, FORM_MIN, FORM_START, type FormRow, type H2HCell } from '../../../analytics/crossAnalytics';
import { recordText } from '../../../analytics/records';
import type { Player } from '../../../domain/types';
import { mean, shrink, wilson, type Interval } from '../../../engine/stats';
import { useStore } from '../../../store/store';
import { Heatmap, LineChart, Radar, Sparkline, type LineSeries } from '../../charts/charts';
import { FormBarometer } from '../../charts/form';
import { H2HDetail } from '../../components/Duel';
import { HScroll } from '../../components/HScroll';
import { Avatar, Badge, Card, cx, Empty, fmtInt, fmtNum, fmtPct, Meter, Sheet, fmtElo } from '../../components/ui';
import { DataTable, eligible, PlayerChips, PlayerLabel, type Column, type SectionProps } from './shared';
import { RecordPlaque } from './RecordPlaque';
import { CrossExtrasCards } from './AnalyticsCrossExtras';
import { EloLadderCard, EloRaceCard } from './EloCards';
import { count } from '../../../analytics/format';
import { Num } from '../../motion';
import { openPlayer } from '../../nav';

const WIDE = 'md:col-span-2 xl:col-span-3';
const colorOf = (players: Map<string, Player>, id: string) => players.get(id)?.color ?? '#64748B';

interface OverallRow {
  playerId: string;
  games: number;
  wiz: number;
  can: number;
  wins: number;
  winRate: number;
  ci: Interval;
  placement: number;
  adjPlacement: number;
  eloW: number | null;
  eloC: number | null;
  eloX: number | null;
}

const RAW_FMT: ((v: number) => string)[] = [
  (v) => fmtNum(v, 0),
  (v) => fmtPct(v, 1),
  (v) => fmtNum(v, 0),
  (v) => `σ ${fmtNum(v, 1)}`,
  (v) => fmtPct(v, 0),
  (v) => fmtInt(v),
];

export function AnalyticsCross(p: SectionProps) {
  const { bundle, prep, filters, players, openGame } = p;
  const bayesM = useStore((s) => s.settings.bayesM);
  const bayes = filters.bayes;

  /* ----------------------------------------------------- Gesamt-Rangliste */
  const overall: OverallRow[] = useMemo(() => {
    const by = new Map<string, OverallRow & { plSum: number }>();
    for (const x of bundle.parts) {
      let r = by.get(x.playerId);
      if (!r) {
        r = {
          playerId: x.playerId,
          games: 0,
          wiz: 0,
          can: 0,
          wins: 0,
          winRate: 0,
          ci: { lo: 0, hi: 100 },
          placement: 0,
          adjPlacement: 0,
          eloW: null,
          eloC: null,
          eloX: null,
          plSum: 0,
        };
        by.set(x.playerId, r);
      }
      r.games++;
      if (x.type === 'wizard') r.wiz++;
      else r.can++;
      r.wins += x.win;
      r.plSum += x.placement;
    }
    const gMean = mean(bundle.parts.map((x) => x.placement), 50);
    return [...by.values()].map(({ plSum, ...r }) => {
      const placement = r.games ? plSum / r.games : 0;
      return {
        ...r,
        winRate: r.games ? Math.min(100, (r.wins / r.games) * 100) : 0,
        ci: wilson(r.wins, r.games),
        placement,
        adjPlacement: shrink(placement, r.games, gMean, bayesM),
        eloW: prep.eloWizard.history.has(r.playerId) ? (prep.eloWizard.ratings.get(r.playerId) ?? null) : null,
        eloC: prep.eloCanasta.history.has(r.playerId) ? (prep.eloCanasta.ratings.get(r.playerId) ?? null) : null,
        eloX: prep.eloCombo.history.has(r.playerId) ? (prep.eloCombo.ratings.get(r.playerId) ?? null) : null,
      };
    });
  }, [bundle.parts, bayesM, prep]);
  const ranked = useMemo(() => eligible(overall, filters).sort((a, b) => b.games - a.games), [overall, filters]);
  const eligibleIds = useMemo(() => new Set(ranked.map((r) => r.playerId)), [ranked]);
  const gamesOf = useMemo(() => new Map(overall.map((r) => [r.playerId, r.games])), [overall]);

  const overallCols: Column<OverallRow>[] = [
    {
      key: 'player',
      label: 'Spieler',
      render: (r) => (
        <PlayerLabel
          id={r.playerId}
          player={players.get(r.playerId)}
          n={r.games}
          sub={
            <>
              <span className="md:hidden">
                {r.wiz} W · {r.can} C
              </span>
              <span className="hidden md:inline">
                {r.wiz} Wizard · {r.can} Canasta
              </span>
            </>
          }
        />
      ),
    },
    {
      key: 'pl',
      label: (
        <>
          <span className="md:hidden">Score</span>
          <span className="hidden md:inline">{bayes ? 'Platz-Score (Bayes)' : 'Ø Platz-Score'}</span>
        </>
      ),
      info: bayes ? 'bayes' : 'placement',
      render: (r) => <span className="font-semibold">{fmtNum(bayes ? r.adjPlacement : r.placement, 1)}</span>,
      sort: (r) => (bayes ? r.adjPlacement : r.placement),
    },
    { key: 'eloX', label: 'Combo-Elo', info: 'comboElo', render: (r) => (r.eloX === null ? <span className="text-dim">–</span> : <span className="font-semibold">{fmtElo(r.eloX)}</span>), sort: (r) => r.eloX ?? 0 },
    {
      key: 'wr',
      label: 'Winrate',
      info: 'winRate',
      render: (r) => (
        <div className="ml-auto flex w-16 flex-col items-end gap-1 md:w-24">
          <span>{fmtPct(r.winRate, 1)}</span>
          <Meter value={r.winRate} ci={r.ci} />
        </div>
      ),
      sort: (r) => r.winRate,
    },
    { key: 'wins', label: 'Siege', info: 'wins', render: (r) => fmtNum(r.wins, Number.isInteger(r.wins) ? 0 : 1), sort: (r) => r.wins },
    { key: 'games', label: 'Sp.', info: 'games', best: 'none', render: (r) => fmtInt(r.games), sort: (r) => r.games },
    { key: 'eloW', label: 'Elo Wizard', info: 'elo', render: (r) => (r.eloW === null ? <span className="text-dim">–</span> : fmtElo(r.eloW)), sort: (r) => r.eloW ?? 0, wideOnly: true },
    { key: 'eloC', label: 'Elo Canasta', info: 'canastaElo', render: (r) => (r.eloC === null ? <span className="text-dim">–</span> : fmtElo(r.eloC)), sort: (r) => r.eloC ?? 0, wideOnly: true },
  ];

  /* ------------------------------------------------------------------ DNA */
  const dnaRows = useMemo(() => bundle.dna.filter((d) => eligibleIds.has(d.playerId)).sort((a, b) => (gamesOf.get(b.playerId) ?? 0) - (gamesOf.get(a.playerId) ?? 0)), [bundle.dna, eligibleIds, gamesOf]);
  const [dnaSel, setDnaSel] = useState<string[] | null>(null);
  const dnaPick = (dnaSel ?? dnaRows.slice(0, 2).map((d) => d.playerId)).filter((id) => dnaRows.some((d) => d.playerId === id));
  const radarSeries = dnaPick
    .map((id) => dnaRows.find((d) => d.playerId === id))
    .filter((d): d is NonNullable<typeof d> => !!d)
    .map((d) => ({ id: d.playerId, label: players.get(d.playerId)?.name ?? '?', color: colorOf(players, d.playerId), values: d.values }));
  const hasNull = radarSeries.some((s) => s.values.some((v) => v === null));

  /* ------------------------------------------------------------------ H2H */
  const h2hIds = ranked.map((r) => r.playerId);
  const [h2hSel, setH2hSel] = useState<H2HCell | null>(null);

  /* ----------------------------------------------------------------- Form */
  const formRows = useMemo(() => bundle.form.filter((f) => f.n >= filters.minN), [bundle.form, filters.minN]);
  const formReady = formRows.filter((f) => f.ready);
  const [formSel, setFormSel] = useState<string[] | null>(null);
  const formPick = (formSel ?? [...formRows].sort((a, b) => b.n - a.n).slice(0, 3).map((f) => f.playerId)).filter((id) => formRows.some((f) => f.playerId === id));
  const formSeries: LineSeries[] = useMemo(() => {
    const picked = formPick.map((id) => formRows.find((f) => f.playerId === id)).filter((f): f is FormRow => !!f);
    const len = Math.max(0, ...picked.map((f) => f.curve.length));
    return picked.map((f) => ({
      id: f.playerId,
      label: players.get(f.playerId)?.name ?? '?',
      short: players.get(f.playerId)?.initials,
      color: colorOf(players, f.playerId),
      values: Array.from({ length: len }, (_, i) => f.curve[i]?.value ?? null),
    }));
  }, [formPick.join('|'), formRows, players]); // eslint-disable-line react-hooks/exhaustive-deps

  const archetypeAll = ranked.map((r) => ({ id: r.playerId, list: (bundle.archetypes.get(r.playerId) ?? []).slice(0, 3) }));
  const archetypeRows = archetypeAll.filter((a) => a.list.length > 0);
  const archetypeNone = archetypeAll.filter((a) => !a.list.length);

  return (
    <div className="grid-bento">
      {/* ------------------------------------------------- Gesamt-Rangliste */}
      <Card
        className={WIDE}
        jump="Rangliste"
        title="Cross-Game-Rangliste"
        info={bayes ? 'bayes' : 'placement'}
        n={bundle.parts.length}
        subtitle={`Wizard + Canasta · ${ranked.length} Spieler mit ≥ ${filters.minN} Partien`}
        actions={bayes ? <Badge tone="wiz">Bayes-adjustiert</Badge> : undefined}
        bodyClass="py-1"
      >
        <DataTable rows={ranked} columns={overallCols} rowKey={(r) => r.playerId} defaultSort={{ key: 'pl', dir: 'desc' }} rank={(r) => colorOf(players, r.playerId)} />
      </Card>

      {/* ---------------------------------------------- Elo 4.0 & Matchups */}
      <EloRaceCard className={WIDE} prep={prep} players={players} isActive={(id) => !!players.get(id) && !players.get(id)!.archived} />

      <EloLadderCard prep={prep} players={players} now={bundle.now} eligibleIds={eligibleIds} onPair={(a, b) => {
          const cell = bundle.h2h.get(`${a}|${b}`);
          if (cell && cell.n > 0) setH2hSel(cell);
          else openPlayer(a);
        }}
      />

      {/* -------------------------------------------------------------- DNA */}
      <Card className="md:col-span-2 xl:col-span-1" jump="DNA" title="Spieler-DNA" info="dna" n={dnaRows.length} subtitle="Gruppen-Perzentile 0–100 · max. 2 Spieler überlagern">
        {dnaRows.length ? (
          <>
            <PlayerChips ids={dnaRows.map((d) => d.playerId)} players={players} selected={dnaPick} onChange={setDnaSel} max={2} />
            <div className="mt-3">
              <Radar axes={DNA_AXES.map((a) => ({ key: a.key, label: a.label }))} series={radarSeries} size={320} ariaLabel="Spieler-DNA als Radar-Chart mit sechs Perzentil-Achsen" />
            </div>
            {hasNull && <p className="mt-2 text-xs text-dim">Gestrichelte Punkte = keine Daten für diese Achse (z. B. nie Canasta gespielt) – als 0 gezeichnet.</p>}
          </>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Keine Spieler mit ausreichender Stichprobe</p>
        )}
      </Card>

      <Card className="md:col-span-2" title="DNA-Rohwerte" info="dna" n={dnaRows.length} subtitle="Perzentil (fett) · Rohwert" bodyClass="py-1">
        <HScroll className="-mx-4">
          <table className="w-full min-w-max border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky-col h-10 pl-4 pr-2 text-left label">Spieler</th>
                {DNA_AXES.map((a) => (
                  <th key={a.key} className="h-10 px-2 text-right label last:pr-4" title={a.hint}>
                    {a.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dnaRows.map((d) => (
                <tr key={d.playerId} className="border-t border-white/[0.055]">
                  <td className="sticky-col h-12 pl-4 pr-2">
                    <PlayerLabel id={d.playerId} player={players.get(d.playerId)} size={22} />
                  </td>
                  {d.values.map((v, i) => (
                    <td key={i} className="h-12 px-2 text-right whitespace-nowrap tnum last:pr-4">
                      {v === null ? (
                        <span className="text-dim">–</span>
                      ) : (
                        <span className="flex flex-col items-end leading-tight">
                          <span className="font-semibold text-ink">{fmtNum(v, 0)}</span>
                          <span className="text-2xs text-dim">{d.raw[i] !== null && d.raw[i] !== undefined ? (RAW_FMT[i] ?? fmtInt)(d.raw[i]!) : '–'}</span>
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </HScroll>
      </Card>

      {/* --------------------------------------------------------- Archetypen */}
      <Card className={WIDE} jump="Spielstil" title="Archetypen" subtitle="Spielstil laut Kennzahlen, im Vergleich zur Gruppe" n={archetypeAll.length}>
        {archetypeRows.length ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {archetypeRows.map((a) => (
              <div key={a.id} className="well p-3">
                <PlayerLabel id={a.id} player={players.get(a.id)} n={gamesOf.get(a.id)} />
                <div className="mt-2 flex flex-col gap-1.5">
                  {a.list.map((x) => (
                    <div key={x.key} className="flex min-w-0 flex-col">
                      <span className="text-sm font-semibold text-ink">{x.title}</span>
                      <span className="truncate text-xs text-muted tnum">{x.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-sm text-dim">Noch kein Spieler zeigt einen ausgeprägten Stil</p>
        )}
        {archetypeNone.length > 0 && (
          <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-dim', archetypeRows.length > 0 && 'mt-3 pt-1')}>
            <span>Noch ohne klaren Archetyp:</span>
            {archetypeNone.map((a) => (
              <PlayerLabel key={a.id} id={a.id} player={players.get(a.id)} size={20} />
            ))}
          </div>
        )}
      </Card>

      {/* --------------------------------------------------------- Rekordbuch */}
      <Card className={WIDE} jump="Rekorde" title="Rekordbuch" n={bundle.records.length} subtitle="Elo-Peaks filterunabhängig · antippen öffnet die Partie">
        {bundle.records.length ? (
          <div className="grid grid-cols-2 gap-2 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3 sm:gap-2.5 xl:grid-cols-4">
            {bundle.records.map((r) => (
              <RecordPlaque key={r.key} r={r} players={players} onClick={r.gameId ? () => openGame(r.gameId!) : undefined} />
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Noch keine Rekorde</p>
        )}
      </Card>

      {/* ---------------------------------------------------------------- H2H */}
      <Card className="md:col-span-2" jump="Duelle" title="Head-to-Head-Matrix" info="h2h" n={h2hIds.length} subtitle="Zeile gegen Spalte: Siege–Niederlagen, dahinter Remis · nur Partien als Gegner · antippen">
        {h2hIds.length >= 2 ? (
          <>
            <Heatmap
              rows={h2hIds.map((id) => ({
                id,
                label: (
                  <span className="flex items-center justify-end gap-1.5">
                    <span className="max-w-[72px] truncate">{players.get(id)?.name ?? '?'}</span>
                    <Avatar player={players.get(id)} size={22} />
                  </span>
                ),
              }))}
              cols={h2hIds.map((id) => ({ id, label: <Avatar player={players.get(id)} size={24} /> }))}
              cell={(r, c) => {
                const x = bundle.h2h.get(`${r}|${c}`);
                return x && x.n ? { value: (x.balance * x.n) / (x.n + 3), text: recordText(x), sub: `n=${x.n}` } : null;
              }}
              onCell={(r, c) => setH2hSel(bundle.h2h.get(`${r}|${c}`) ?? null)}
              ariaLabel="Head-to-Head-Matrix: Siege–Niederlagen je Paarung aus Sicht der Zeile"
            />
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-dim">
              <span className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-neg/50" /> Zeile verliert öfter
              </span>
              <span className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-pos/50" /> Zeile gewinnt öfter
              </span>
              <span>blass = wenige Partien</span>
            </div>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Mindestens zwei Spieler mit ausreichender Stichprobe nötig</p>
        )}
      </Card>

      {/* --------------------------------------------------------------- Form */}
      <Card className="md:col-span-2 xl:col-span-1" jump="Form" title="Formbarometer" info="form" n={formReady.length} subtitle="Alle starten bei 50. Jede Partie zieht die Form ein Stück zur gezeigten Leistung.">
        {formRows.length > 0 && <FormBarometer rows={formRows} players={players} />}
        {formReady.length ? (
          <div className="mt-4 flex flex-col divide-y divide-white/[0.055]">
            {formReady.map((f) => (
              <div key={f.playerId} className="flex min-h-14 items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1">
                  <PlayerLabel id={f.playerId} player={players.get(f.playerId)} size={30} n={f.n} sub={count(f.n, 'Partie', 'Partien')} />
                </span>
                <Sparkline values={f.curve.map((r) => r.value)} baseline={FORM_START} color={colorOf(players, f.playerId)} width={72} height={26} />
                <span className="flex w-20 flex-col items-end gap-0.5">
                  <Num value={f.now} format={(v) => fmtNum(v, 0)} intro className="num text-xl leading-none" />
                  {f.status === 'hot' ? <Badge tone="pos">Topform ▲</Badge> : f.status === 'cold' ? <Badge tone="neg">Formtief ▼</Badge> : <span className="text-2xs text-dim">stabil</span>}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-dim">Die Form erscheint, sobald jemand {FORM_MIN} Partien hat.</p>
        )}
        {formReady.length > 0 && formRows.length > formReady.length && (
          <p className="mt-3 text-xs leading-relaxed text-dim">
            Ab {FORM_MIN} Partien:{' '}
            {formRows
              .filter((f) => !f.ready)
              .map((f) => `${players.get(f.playerId)?.name ?? '?'} (${f.n})`)
              .join(' · ')}
          </p>
        )}
      </Card>

      <Card className={WIDE} title="Formverlauf" info="form" n={formSeries.reduce((a, s) => a + s.values.filter((v) => v !== null).length - 1, 0)} subtitle="Partie für Partie, Start bei 50 · darüber: besser, als die Elo erwarten ließ">
        {formRows.length ? (
          <>
            <div className="mb-3">
              <PlayerChips ids={formRows.map((f) => f.playerId)} players={players} selected={formPick} onChange={setFormSel} max={3} />
            </div>
            {formSeries.length ? (
              <LineChart
                series={formSeries}
                height={230}
                yDomain={[0, 100]}
                refLines={[
                  { y: 65, label: 'Topform' },
                  { y: 50, label: 'wie erwartet' },
                  { y: 35, label: 'Formtief' },
                ]}
                xLabel={(i) => (i ? `${i}.` : 'Start')}
                tipTitle={(i) => (i ? `Nach der ${i}. Partie` : 'Start')}
                tipFormat={(v) => fmtNum(v, 1)}
                ariaLabel="Formverlauf der ausgewählten Spieler"
              />
            ) : (
              <p className="py-6 text-center text-sm text-dim">Spieler auswählen</p>
            )}
          </>
        ) : (
          <Empty title="Keine Formdaten" hint="Mindestens eine Partie je Spieler im Filter nötig." />
        )}
      </Card>

      <CrossExtrasCards {...p} eligibleIds={eligibleIds} onDuel={setH2hSel} />

      <Sheet
        open={!!h2hSel}
        onClose={() => setH2hSel(null)}
        title={h2hSel ? `${players.get(h2hSel.a)?.name ?? '?'} vs. ${players.get(h2hSel.b)?.name ?? '?'}` : ''}
        wide
      >
        {h2hSel && (
          <H2HDetail
            cell={h2hSel}
            players={players}
            openGame={(id) => {
              setH2hSel(null);
              openGame(id);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}
