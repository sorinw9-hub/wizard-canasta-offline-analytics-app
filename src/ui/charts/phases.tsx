/** Early-, Mid- & Lategame: Karten für Analytics, Spielerprofil und einzelne Partien. */
import { useMemo, useState, type ReactNode } from 'react';
import {
  GAME_PHASES,
  gamePhases,
  PHASE_KIND_LABEL,
  PHASE_NAME,
  PHASE_SHORT,
  phaseLeader,
  plannedRounds,
  rangesText,
  type GamePhase,
  type PhaseAnalytics,
  type PhaseProfile,
  type PhaseStat,
  type PhaseTableRow,
  type PlayerPhases,
} from '../../analytics/wizardPhases';
import type { FormulaKey } from '../../analytics/formulas';
import { derivedWizard } from '../../analytics/prepare';
import type { Player, WizardGame } from '../../domain/types';
import { Avatar, Badge, Card, cx, fmtInt, fmtNum, fmtPct, fmtSigned, InfoTip, Segmented, signTone } from '../components/ui';
import { openPlayer } from '../nav';
import { DataTable, PlayerLabel, type Column } from '../screens/analytics/shared';
import { LineChart, type LineSeries } from './charts';

/* ------------------------------------------------------------ Kennzahlen */

export type PhaseMetric = 'lead' | 'pts' | 'hit' | 'wpa';

interface MetricDef {
  key: PhaseMetric;
  label: string;
  /** Was die große Zahl bedeutet */
  long: string;
  info: FormulaKey;
  value: (s: PhaseStat) => number;
  /** Vergleichslinie: Tisch-Schnitt je Phase; null = Nulllinie */
  table: ((t: PhaseTableRow) => number) | null;
  fmt: (v: number) => string;
  unit: string;
  axis: (v: number) => string;
}

const METRICS: MetricDef[] = [
  { key: 'lead', label: 'Vorsprung', long: 'Vorsprung in Punkten pro Runde (0 = Schnitt der Gegner)', info: 'phaseLead', value: (s) => s.lead, table: null, fmt: (v) => fmtSigned(v, 1), unit: 'pro Runde', axis: (v) => fmtSigned(v, 0) },
  { key: 'pts', label: 'Punkte', long: 'Ø Punkte pro Runde', info: 'phases', value: (s) => s.avgPts, table: (t) => t.avgPts, fmt: (v) => fmtNum(v, 1), unit: 'pro Runde', axis: (v) => fmtNum(v, 0) },
  { key: 'hit', label: 'Treffer', long: 'Anteil getroffener Ansagen', info: 'hitRate', value: (s) => s.hitRate, table: (t) => t.hitRate, fmt: (v) => fmtPct(v, 0), unit: 'getroffen', axis: (v) => fmtPct(v, 0) },
  { key: 'wpa', label: 'Siegchance', long: 'Ø Veränderung der Siegchance je Partie, in Prozentpunkten', info: 'wpa', value: (s) => s.wpa * 100, table: null, fmt: (v) => fmtSigned(v, 1), unit: 'pp je Partie', axis: (v) => fmtSigned(v, 0) },
];

/** Abstand zu 50, unter dem ein Phasen-Score als Tisch-Niveau gilt und neutral bleibt */
const NEUTRAL_SCORE = 4;

/** Tönung nach Phasen-Score: über 50 grün, darunter rosé, bei wenigen Partien blasser (Zahl und Vorzeichen stehen immer daneben). */
const tintOf = (score: number, full: number): string | undefined => {
  if (!full || Math.abs(score - 50) < NEUTRAL_SCORE) return undefined;
  const t = Math.max(-1, Math.min(1, ((score - 50) / 20) * (full / (full + 3))));
  return `color-mix(in oklab, ${t > 0 ? 'var(--color-pos)' : 'var(--color-neg)'} ${(6 + Math.abs(t) * 34).toFixed(0)}%, transparent)`;
};

const winsText = (w: number) => fmtNum(w, Number.isInteger(w) ? 0 : 1);

export function kindText(p: PhaseProfile): string {
  if (p.kind === 'open' || p.kind === 'steady' || p.clear) return PHASE_KIND_LABEL[p.kind];
  return `eher ${PHASE_KIND_LABEL[p.kind]}`;
}

function PhaseCell({ s, metric }: { s: PhaseStat; metric: MetricDef }) {
  if (!s.rounds) return <span className="text-dim">–</span>;
  const sub =
    metric.key === 'lead' || metric.key === 'wpa' ? `${fmtNum(s.avgPts, 1)} · ${fmtPct(s.hitRate)}` : metric.key === 'pts' ? `${fmtSigned(s.lead, 1)} · ${fmtPct(s.hitRate)}` : `${fmtSigned(s.lead, 1)} · n=${s.rounds}`;
  return (
    <span className="inline-flex min-w-16 flex-col items-end rounded-lg px-1.5 py-1 leading-tight md:min-w-20 md:px-2.5" style={{ background: tintOf(s.score, s.full) }}>
      <span className="font-semibold text-ink">{metric.fmt(metric.value(s))}</span>
      <span className="text-2xs text-muted">{sub}</span>
    </span>
  );
}

const SUB_HINT: Record<PhaseMetric, string> = {
  lead: 'Klein darunter: Ø Punkte pro Runde · Trefferquote.',
  pts: 'Klein darunter: Vorsprung auf die Gegner · Trefferquote.',
  hit: 'Klein darunter: Vorsprung auf die Gegner · Runden.',
  wpa: 'Klein darunter: Ø Punkte pro Runde · Trefferquote.',
};

/* ------------------------------------------------------------- Analytics */

export function PhaseCard({ phases, ids, players, className }: { phases: PhaseAnalytics; ids: string[]; players: Map<string, Player>; className?: string }) {
  const [metricKey, setMetric] = useState<PhaseMetric>('lead');
  const metric = METRICS.find((m) => m.key === metricKey)!;
  const rows = useMemo(() => ids.map((id) => phases.players.get(id)).filter((r): r is PlayerPhases => !!r), [ids, phases]);
  const name = (id: string) => players.get(id)?.name ?? '?';
  const rounds = GAME_PHASES.reduce((a, p) => a + phases.table[p].rounds, 0);

  const head = (
    <Segmented size="sm" value={metricKey} onChange={setMetric} options={METRICS.map((m) => ({ value: m.key, label: m.label }))} />
  );
  const cardProps = { className, accent: 'wiz' as const, jump: 'Spielphasen', title: 'Early-, Mid- & Lategame', info: 'phases' as const, n: rounds, subtitle: 'So spielt jeder im Schnitt in den drei Dritteln einer Partie' };
  if (!rows.length)
    return (
      <Card {...cardProps}>
        <p className="py-6 text-center text-sm text-dim">Noch keine Partie mit mindestens drei geplanten Runden im Filter.</p>
      </Card>
    );

  // Höchstens 8 Linien (Palette): die Spieler mit den meisten Runden
  const total = (r: PlayerPhases) => GAME_PHASES.reduce((a, p) => a + r.phase[p].rounds, 0);
  const drawn = [...rows].sort((a, b) => total(b) - total(a)).slice(0, 8);
  const series: LineSeries[] = drawn.map((r) => ({
    id: r.playerId,
    label: name(r.playerId),
    short: players.get(r.playerId)?.initials,
    color: players.get(r.playerId)?.color ?? '#64748B',
    values: GAME_PHASES.map((p) => (r.phase[p].rounds ? metric.value(r.phase[p]) : null)),
  }));
  if (metric.table) series.push({ id: '_table', label: 'Tisch-Schnitt', short: 'Ø', color: 'var(--color-muted)', dashed: true, values: GAME_PHASES.map((p) => (phases.table[p].rounds ? metric.table!(phases.table[p]) : null)) });

  const leaders = GAME_PHASES.map((p) => {
    if (metric.key === 'lead') return { p, r: phaseLeader(rows, p) };
    const played = rows.filter((r) => r.phase[p].rounds > 0);
    const solid = played.filter((r) => r.phase[p].rounds >= 10);
    const pool = solid.length >= 2 ? solid : played;
    return { p, r: pool.reduce<PlayerPhases | null>((b, r) => (!b || metric.value(r.phase[p]) > metric.value(b.phase[p]) ? r : b), null) };
  });

  const cols: Column<PlayerPhases>[] = [
    {
      key: 'player',
      label: 'Spieler',
      render: (r) => (
        <span className="block w-24 md:w-auto">
          <PlayerLabel id={r.playerId} player={players.get(r.playerId)} size={22} sub={<span className="whitespace-normal md:whitespace-nowrap">{kindText(r.profile)}</span>} />
        </span>
      ),
    },
    { key: 'games', label: 'Partien', wideOnly: true, sort: (r) => r.games, render: (r) => <span className="text-muted">{r.games}</span> },
    ...GAME_PHASES.map<Column<PlayerPhases>>((p) => ({
      key: p,
      label: PHASE_SHORT[p],
      sort: (r) => (r.phase[p].rounds ? metric.value(r.phase[p]) : -Infinity),
      render: (r) => <PhaseCell s={r.phase[p]} metric={metric} />,
    })),
    {
      key: 'score',
      label: 'Phasen-Score',
      info: 'phaseScore',
      sort: (r) => Math.max(...GAME_PHASES.map((p) => (r.phase[p].full ? r.phase[p].score : 0))),
      render: (r) => (
        <span className="tnum">
          {GAME_PHASES.map((p, i) => (
            <span key={p}>
              {i > 0 && <span className="text-dim"> · </span>}
              <span className={cx(r.profile.best === p && r.profile.kind !== 'steady' ? 'font-semibold text-ink' : 'text-muted')}>{r.phase[p].full ? fmtNum(r.phase[p].score, 0) : '–'}</span>
            </span>
          ))}
        </span>
      ),
    },
    {
      key: 'wins',
      label: 'Phasensiege',
      sort: (r) => GAME_PHASES.reduce((a, p) => a + r.phase[p].wins, 0),
      render: (r) => <span className="text-muted">{GAME_PHASES.map((p) => (r.phase[p].full ? winsText(r.phase[p].wins) : '–')).join(' · ')}</span>,
    },
    {
      key: 'place',
      label: 'Ø Platz danach',
      sort: (r) => -(r.phase.late.full ? r.phase.late.place : 99),
      render: (r) => <span className="text-muted">{GAME_PHASES.map((p) => (r.phase[p].full ? fmtNum(r.phase[p].place, 1) : '–')).join(' → ')}</span>,
    },
  ];

  return (
    <Card {...cardProps} actions={head}>
      <div className="grid grid-cols-3 gap-2">
        {leaders.map(({ p, r }) => (
          <button
            key={p}
            type="button"
            disabled={!r}
            onClick={() => r && openPlayer(r.playerId)}
            aria-label={r ? `Stark im ${PHASE_NAME[p]}: ${name(r.playerId)}` : PHASE_NAME[p]}
            className="press flex min-w-0 flex-col gap-1.5 well p-2.5 text-left sm:p-3"
          >
            <span className="label">{PHASE_NAME[p]}</span>
            {r ? (
              <>
                <span className="flex min-w-0 items-center gap-1.5">
                  <Avatar player={players.get(r.playerId)} size={26} />
                  <span className="min-w-0 truncate text-sm font-semibold sm:text-base">{name(r.playerId)}</span>
                </span>
                <span className="leading-tight">
                  <span className={cx('num text-xl', metric.table ? 'text-ink' : signTone(metric.value(r.phase[p])))}>{metric.fmt(metric.value(r.phase[p]))}</span>
                  <span className="block text-2xs text-dim">{metric.unit}</span>
                </span>
              </>
            ) : (
              <span className="text-sm text-dim">noch nicht gespielt</span>
            )}
          </button>
        ))}
      </div>

      <p className="mt-4 mb-1 flex items-center gap-1 text-xs text-muted">
        {metric.long} <InfoTip k={metric.info} />
      </p>
      <LineChart
        series={series}
        height={230}
        ariaLabel={`${metric.long} je Spielphase und Spieler`}
        xLabel={(i) => PHASE_SHORT[GAME_PHASES[i]!]}
        tipTitle={(i) => PHASE_NAME[GAME_PHASES[i]!]}
        tipFormat={metric.fmt}
        yFormat={metric.axis}
        refLines={metric.table ? [] : [{ y: 0 }]}
      />

      <div className="mt-3 border-t border-white/[0.06] pt-1">
        <DataTable key={metricKey} rows={rows} columns={cols} rowKey={(r) => r.playerId} defaultSort={{ key: 'late', dir: 'desc' }} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-dim">
        {SUB_HINT[metric.key]} Tönung nach dem Phasen-Score: grün = besser als der Tisch, rosé = schwächer, ohne Farbe = etwa gleichauf. „eher“ heißt: Der Unterschied zwischen den Phasen kann noch Zufall sein.
      </p>

      <PhaseDecides phases={phases} />

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-dim">
        <span>Runden je Phase:</span>
        {phases.layouts.map((l) => (
          <span key={l.rounds} className="rounded-lg bg-surface px-2 py-1 tnum">
            <span className="text-muted">bei {l.rounds}:</span> {rangesText(l.ranges)}
          </span>
        ))}
      </div>
    </Card>
  );
}

function PhaseDecides({ phases }: { phases: PhaseAnalytics }) {
  const any = GAME_PHASES.some((p) => phases.table[p].games > 0);
  if (!any) return null;
  return (
    <div className="mt-4 well p-3">
      <div className="mb-2 flex items-center gap-1 label">
        Welche Phase entscheidet? <InfoTip k="phaseDecides" n={phases.games} />
      </div>
      <div className="flex flex-col gap-2.5">
        {GAME_PHASES.map((p) => {
          const t = phases.table[p];
          return (
            <div key={p} className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-2 text-sm">
              <span className="text-muted">{PHASE_SHORT[p]}</span>
              <div className="relative h-3 rounded-full bg-line" role="img" aria-label={`${PHASE_NAME[p]}: Phasensieger gewinnt zu ${fmtPct(t.winnerWins)} auch die Partie, ohne Zusammenhang ${fmtPct(t.chance)}`}>
                <div className="bar-grow absolute inset-y-0 left-0 rounded-full bg-linear-to-r from-wiz to-wiz2" style={{ width: `${t.winnerWins}%` }} />
                <div className="absolute inset-y-[-3px] w-0.5 rounded bg-white/80" style={{ left: `calc(${t.chance}% - 1px)` }} />
              </div>
              <span className="text-right font-semibold tnum">{t.games ? fmtPct(t.winnerWins) : '–'}</span>
              <span className="col-start-2 -mt-1.5 text-2xs text-dim">
                {fmtPct(t.swing)} vom Auf und Ab der Siegchancen
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-dim">
        Balken: So oft gewinnt der Phasensieger auch die Partie ({phases.games} {phases.games === 1 ? 'Partie' : 'Partien'}). Weiße Marke: Quote ohne Zusammenhang.
      </p>
    </div>
  );
}

/* ----------------------------------------------------------------- Profil */

/** Satz in Worten, z. B. „Am stärksten im Lategame: 15,7 Punkte pro Runde mehr als der Schnitt der Gegner.“ */
function story(r: PlayerPhases): ReactNode {
  const pr = r.profile;
  const lead = (p: GamePhase) => {
    const v = r.phase[p].lead;
    return `${fmtNum(Math.abs(v), 1)} Punkte pro Runde ${v >= 0 ? 'mehr' : 'weniger'} als der Schnitt der Gegner`;
  };
  const partien = `${pr.games} ${pr.games === 1 ? 'vollständige Partie' : 'vollständigen Partien'}`;
  if (pr.kind === 'open' || !pr.best || !pr.worst)
    return <>Noch zu wenig Daten für einen Vergleich der Phasen: Dafür braucht es mindestens zwei vollständige Partien.</>;
  if (pr.kind === 'steady')
    return (
      <>
        In allen drei Phasen ähnlich stark: Der Phasen-Score der besten Phase liegt nur {fmtNum(pr.gap, 0)} Punkte über den anderen beiden (aus {partien}).
      </>
    );
  return (
    <>
      Am stärksten im <b className="text-ink">{PHASE_NAME[pr.best]}</b>: {lead(pr.best)}. Am schwächsten im {PHASE_NAME[pr.worst]}: {lead(pr.worst)}.{' '}
      {pr.clear ? `Das ist mehr als Zufall (aus ${partien}).` : `Das ist erst eine Tendenz: Nach ${partien} kann der Unterschied noch Zufall sein.`}
    </>
  );
}

export function PhaseProfileCard({ r, table, group, className }: { r: PlayerPhases | undefined; table: PhaseAnalytics['table']; group: PlayerPhases[]; className?: string }) {
  if (!r) return null;
  const rank = (p: GamePhase) => {
    const pool = group.filter((g) => g.phase[p].full >= 2);
    return pool.length >= 2 && r.phase[p].full >= 2 ? { place: 1 + pool.filter((g) => g.phase[p].score > r.phase[p].score + 1e-9).length, of: pool.length } : null;
  };
  const H = 44;
  const row = (label: ReactNode, cell: (p: GamePhase) => ReactNode) => (
    <tr className="border-b border-white/[0.06] last:border-0">
      <th scope="row" className="py-2 pr-2 text-left text-xs font-medium text-muted">
        {label}
      </th>
      {GAME_PHASES.map((p) => (
        <td key={p} className="py-2 pl-2 text-right text-sm tnum">
          {r.phase[p].rounds ? cell(p) : <span className="text-dim">–</span>}
        </td>
      ))}
    </tr>
  );
  const full = (p: GamePhase, x: ReactNode) => (r.phase[p].full ? x : <span className="text-dim">–</span>);
  return (
    <Card
      className={className}
      jump="Spielphasen"
      title="Early-, Mid- & Lategame"
      info="phases"
      n={GAME_PHASES.reduce((a, p) => a + r.phase[p].rounds, 0)}
      accent="wiz"
      subtitle="Ø je Phase über alle Wizard-Partien"
      actions={r.profile.kind === 'open' ? undefined : <Badge tone={r.profile.clear ? 'wiz' : 'muted'}>{kindText(r.profile)}</Badge>}
    >
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <div>
          <p className="mb-3 text-sm leading-relaxed text-muted">{story(r)}</p>
          <div className="grid grid-cols-3 gap-2" role="img" aria-label={`Phasen-Score: ${GAME_PHASES.map((p) => `${PHASE_NAME[p]} ${r.phase[p].full ? fmtNum(r.phase[p].score, 0) : 'ohne Wert'}`).join(', ')}`}>
            {GAME_PHASES.map((p) => {
              const s = r.phase[p];
              const d = s.full ? Math.max(-1, Math.min(1, (s.score - 50) / 20)) : 0;
              const rk = rank(p);
              return (
                <div key={p} className="flex min-w-0 flex-col items-center well px-1 pt-2 pb-2.5">
                  <span className="label">{PHASE_SHORT[p]}</span>
                  <div className="relative my-1.5 w-full" style={{ height: H * 2 }}>
                    <div className="absolute inset-x-2 top-1/2 h-px bg-line2" />
                    <div
                      className={cx('absolute left-1/2 w-10 -translate-x-1/2', d >= 0 ? 'bar-rise rounded-t-lg bg-linear-to-t from-pos/45 to-pos' : 'bar-drop rounded-b-lg bg-linear-to-b from-neg/45 to-neg')}
                      style={d >= 0 ? { bottom: H, height: Math.max(2, d * H) } : { top: H, height: Math.max(2, -d * H) }}
                    />
                  </div>
                  <span className="num text-[22px]">{s.full ? fmtNum(s.score, 0) : '–'}</span>
                  <span className="text-center text-2xs text-dim">{rk ? `Platz ${rk.place} von ${rk.of}` : 'Phasen-Score'}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-1.5 mb-1 flex items-center gap-1 text-xs text-dim">
            Phasen-Score 0–100, Linie = 50 = Tisch-Niveau <InfoTip k="phaseScore" n={r.profile.games} />
          </p>
        </div>
        <table className="w-full table-fixed border-collapse">
          <thead>
            <tr className="border-b border-white/[0.06] label">
              <th className="w-[37%] py-2 text-left font-semibold">Ø je Phase</th>
              {GAME_PHASES.map((p) => (
                <th key={p} className="py-2 pl-2 text-right font-semibold">
                  {PHASE_SHORT[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row(
              <span className="inline-flex items-center gap-1">
                Vorsprung / Runde <InfoTip k="phaseLead" />
              </span>,
              (p) => (
                <>
                  {/* Farbe nur, wenn der Vorsprung größer ist als die Zufallsspanne darunter */}
                  <span className={cx('font-semibold', r.phase[p].leadSE > 0 && Math.abs(r.phase[p].lead) > 1.96 * r.phase[p].leadSE && signTone(r.phase[p].lead))}>{fmtSigned(r.phase[p].lead, 1)}</span>
                  {r.phase[p].leadSE > 0 && <span className="block text-2xs text-dim">Zufall ±{fmtNum(1.96 * r.phase[p].leadSE, 0)}</span>}
                </>
              ),
            )}
            {row('Punkte / Runde', (p) => (
              <>
                {fmtNum(r.phase[p].avgPts, 1)}
                <span className="block text-2xs text-dim">Tisch {fmtNum(table[p].avgPts, 1)}</span>
              </>
            ))}
            {row('Trefferquote', (p) => (
              <>
                {fmtPct(r.phase[p].hitRate)}
                <span className="block text-2xs text-dim">Tisch {fmtPct(table[p].hitRate)}</span>
              </>
            ))}
            {row('Siegchance je Partie', (p) => `${fmtSigned(r.phase[p].wpa * 100, 1)} pp`)}
            {row('Phasensiege', (p) => full(p, `${winsText(r.phase[p].wins)} von ${r.phase[p].full}`))}
            {row('Ø Platz danach', (p) => full(p, fmtNum(r.phase[p].place, 1)))}
            {row('Runden', (p) => <span className="text-muted">{r.phase[p].rounds}</span>)}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* --------------------------------------------------------- Eine Partie */

/** Punkte je Spielphase in einer Partie (live und im Detail); die beste Leistung je Phase ist markiert. */
export function GamePhaseCard({ game, players }: { game: WizardGame; players: Map<string, Player> }) {
  const d = derivedWizard(game);
  const phases = gamePhases(d, plannedRounds(game));
  if (!phases.length || !d.rounds.length) return null;
  const order = game.seats.map((_, s) => s).sort((a, b) => d.ranks[a]! - d.ranks[b]!);
  const live = game.status !== 'finished';
  return (
    <Card title="Punkte je Spielphase" info="phases" n={d.rounds.length} subtitle={live ? 'Grün = meiste Punkte in dieser Phase bisher' : 'Grün = Phasensieg'} bodyClass="px-3 py-2">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-white/[0.06] text-2xs font-medium text-dim">
            <th className="w-[32%] py-2 text-left font-semibold">Spieler</th>
            {phases.map((p) => (
              <th key={p.phase} className="px-1 py-2 text-right leading-tight font-semibold">
                {PHASE_SHORT[p.phase]}
                <span className="block text-2xs font-normal normal-case tnum">{p.rounds === 0 ? 'ab R' + p.from : live && !p.complete ? `läuft ${p.rounds}/${p.to - p.from + 1}` : `R${p.from}–${p.to}`}</span>
              </th>
            ))}
            <th className="px-1 py-2 text-right font-semibold">Gesamt</th>
          </tr>
        </thead>
        <tbody>
          {order.map((s) => {
            const pl = players.get(game.seats[s]!);
            return (
              <tr key={s} className="border-b border-white/[0.06] last:border-0">
                <td className="py-1.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar player={pl} size={24} />
                    <span className="min-w-0 truncate">{pl?.name ?? '?'}</span>
                  </span>
                </td>
                {phases.map((p) => (
                  <td key={p.phase} className="px-1 py-1.5 text-right tnum">
                    {p.rounds ? (
                      <span className={cx('inline-block min-w-9 rounded-md px-1.5 py-0.5', p.shares[s]! > 0 ? 'bg-pos/15 font-semibold text-pos' : p.points[s]! < 0 ? 'text-neg' : 'text-ink')}>{fmtInt(p.points[s]!)}</span>
                    ) : (
                      <span className="text-dim">–</span>
                    )}
                  </td>
                ))}
                <td className="px-1 py-1.5 text-right font-semibold tnum">{fmtInt(d.totals[s]!)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
