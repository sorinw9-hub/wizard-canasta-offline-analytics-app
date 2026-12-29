/** Karte „Wolke & Bombe“: wie oft die Sonderkarten kommen und was sie bewirken. */
import { useMemo, type ReactNode } from 'react';
import { PHASE_NAME } from '../../analytics/wizardPhases';
import { hitPct, type BombEffect, type CloudSummary, type SpecialPlayer, type SpecialStats } from '../../analytics/wizardSpecial';
import type { Player } from '../../domain/types';
import { Badge, Button, Card, cx, fmtDate, fmtInt, fmtPct, fmtSigned, signTone } from '../components/ui';
import { DataTable, PlayerLabel, type Column } from '../screens/analytics/shared';

/** Ab so vielen Runden je Seite lohnt sich ein Vergleich „mit gegen ohne Bombe“. */
export const BOMB_MIN = 5;

export const bombClear = (b: BombEffect): boolean => b.delta !== null && Math.abs(b.delta) > b.band;
const comparable = (b: BombEffect) => b.delta !== null && b.with.n >= BOMB_MIN && b.without.n >= BOMB_MIN;

/** Der Bomben-Effekt in einem Satz */
export function bombText(b: BombEffect, who: string): string {
  if (!b.with.n) return `${who} noch keine Runde mit Bombe erlebt.`;
  const head = `Mit Bombe ${fmtPct(hitPct(b.with))} getroffen, ohne ${fmtPct(hitPct(b.without))}.`;
  if (!comparable(b)) return `${head} Für einen fairen Vergleich sind es noch zu wenige Runden.`;
  const d = `Innerhalb derselben Spielphase sind das ${fmtSigned(b.delta!, 0)} Prozentpunkte (Zufallsspanne ±${fmtInt(b.band)})`;
  return `${head} ${d}: ${bombClear(b) ? (b.delta! < 0 ? 'Die Bombe macht das Treffen wirklich schwerer.' : 'Mit Bombe läuft es wirklich besser.') : 'Das kann noch Zufall sein.'}`;
}

/** „3× gerettet · 1× verdorben“ */
export function cloudText(c: CloudSummary): string {
  const parts = [`${c.saved}× gerettet`, `${c.spoiled}× verdorben`];
  const rest = c.n - c.saved - c.spoiled;
  if (rest) parts.push(`${rest}× ohne Wirkung`);
  return parts.join(' · ');
}

function Bar({ value, label, sub }: { value: number; label: ReactNode; sub: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr_3.25rem] items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="relative h-3 overflow-hidden rounded-full bg-line">
        <span className="bar-grow absolute inset-y-0 left-0 rounded-full bg-linear-to-r from-wiz to-wiz2" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </span>
      <span className="text-right leading-tight tnum">
        <span className="font-semibold text-ink">{fmtPct(value)}</span>
        <span className="block text-2xs text-dim">{sub}</span>
      </span>
    </div>
  );
}

export function SpecialCard({
  special,
  ids,
  players,
  openGame,
  className,
}: {
  special: SpecialStats;
  ids: string[];
  players: Map<string, Player>;
  openGame: (id: string) => void;
  className?: string;
}) {
  const rows = useMemo(() => {
    const by = new Map(special.players.map((x) => [x.playerId, x]));
    return ids.map((id) => by.get(id)).filter((x): x is SpecialPlayer => !!x);
  }, [special, ids]);
  const card = { className, accent: 'wiz' as const, jump: 'Wolke & Bombe', title: 'Wolke & Bombe', info: 'special' as const, n: special.rounds };
  if (!special.bombs && !special.cloud.n)
    return (
      <Card {...card}>
        <p className="py-6 text-center text-sm text-dim">Noch keine Runde mit Wolke oder Bombe im Filter.</p>
      </Card>
    );
  const clouds = special.cloud.n > 0;
  const cols: Column<SpecialPlayer>[] = [
    { key: 'player', label: 'Spieler', render: (r) => <PlayerLabel id={r.playerId} player={players.get(r.playerId)} /> },
    {
      key: 'with',
      label: 'mit Bombe',
      sort: (r) => (r.bomb.with.n ? hitPct(r.bomb.with) : -1),
      render: (r) => <Hit c={r.bomb.with} />,
    },
    {
      key: 'without',
      label: 'ohne',
      sort: (r) => (r.bomb.without.n ? hitPct(r.bomb.without) : -1),
      render: (r) => <Hit c={r.bomb.without} />,
    },
    {
      key: 'delta',
      label: 'Unterschied',
      sort: (r) => (comparable(r.bomb) ? r.bomb.delta! : -Infinity),
      render: (r) =>
        comparable(r.bomb) ? (
          <span className="inline-flex flex-col items-end leading-tight">
            <span className={bombClear(r.bomb) ? signTone(r.bomb.delta!) : 'text-ink'}>{fmtSigned(r.bomb.delta!, 0)} pp</span>
            <span className="text-2xs text-dim">±{fmtInt(r.bomb.band)}</span>
          </span>
        ) : (
          <span className="text-dim">–</span>
        ),
    },
    ...(clouds
      ? ([
          { key: 'clouds', label: 'Wolken', sort: (r) => r.cloud.n, render: (r) => (r.cloud.n ? r.cloud.n : <span className="text-dim">–</span>) },
          {
            key: 'saved',
            label: 'gerettet / verdorben',
            sort: (r) => r.cloud.saved - r.cloud.spoiled,
            render: (r) =>
              r.cloud.n ? (
                <span>
                  {r.cloud.saved} <span className="text-dim">/</span> {r.cloud.spoiled}
                </span>
              ) : (
                <span className="text-dim">–</span>
              ),
          },
          { key: 'pts', label: 'Punkte durch Wolke', sort: (r) => r.cloud.points, render: (r) => (r.cloud.n ? <span className={signTone(r.cloud.points)}>{fmtSigned(r.cloud.points)}</span> : <span className="text-dim">–</span>) },
        ] as Column<SpecialPlayer>[])
      : []),
  ];
  const c = special.cloud;
  return (
    <Card {...card} subtitle="Wie oft die Sonderkarten kommen und was sie bewirken">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section aria-label="Bombe">
          <h4 className="flex items-baseline gap-2 text-sm font-semibold">
            Bombe
            <span className="text-xs font-normal text-dim">
              in {fmtInt(special.bombs)} von {fmtInt(special.rounds)} Runden
            </span>
          </h4>
          <div className="mt-2 flex flex-col gap-2">
            {special.byPhase
              .filter((x) => x.rounds > 0)
              .map((x) => (
                <Bar key={x.phase} value={x.rate} label={PHASE_NAME[x.phase]} sub={`${x.bombs}/${x.rounds}`} />
              ))}
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted">{bombText(special.bomb, 'Der Tisch hat')}</p>
        </section>
        <section aria-label="Wolke" className="border-t border-white/[0.06] pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-4">
          <h4 className="flex items-baseline gap-2 text-sm font-semibold">
            Wolke
            <span className="text-xs font-normal text-dim">{clouds ? `${fmtInt(c.n)} verzeichnet · ${c.up}× erhöht, ${c.down}× gesenkt` : 'noch keine verzeichnet'}</span>
          </h4>
          {clouds ? (
            <>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    ['gerettet', c.saved, 'Treffer nur dank Wolke'],
                    ['verdorben', c.spoiled, 'Treffer nur wegen ihr verpasst'],
                    ['Punkte', fmtSigned(c.points), 'Summe aller Wolken'],
                  ] as const
                ).map(([l, v, s]) => (
                  <div key={l} className="flex min-w-0 flex-col well px-2.5 py-2">
                    <span className="label">{l}</span>
                    <span className="num text-xl">{v}</span>
                    <span className="text-2xs leading-tight text-dim">{s}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted">Gezählt wird nur, was eingetragen ist: beim Stiche-Eintragen über „Wolke“ oder später über das Korrigieren einer Runde.</p>
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Ab jetzt merkt sich die App jede Wolke, die beim Stiche-Eintragen gesetzt wird. Ältere lassen sich nachtragen: Partie im Verlauf öffnen, „Korrigieren“ und dann die Runde antippen, dort „Wolke“ setzen.
            </p>
          )}
        </section>
      </div>
      {special.odd.length > 0 && (
        <div className="mt-4 rounded-2xl bg-warn/10 p-3.5 text-sm text-warn">
          <p>
            {special.odd.length === 1 ? 'In einer Runde fehlt' : `In ${special.odd.length} Runden fehlt`} mehr als ein Stich. Eine Bombe erklärt nur einen, vielleicht wurde etwas falsch eingetragen:
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {special.odd.slice(0, 6).map((o) => (
              <Button key={`${o.gameId}-${o.r}`} size="sm" onClick={() => openGame(o.gameId)}>
                {fmtDate(o.t)} · Runde {o.r + 1} · {o.missing} fehlen
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 border-t border-white/[0.06] pt-1">
        <DataTable rows={rows} columns={cols} rowKey={(r) => r.playerId} defaultSort={{ key: 'with', dir: 'desc' }} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-dim">
        Trefferquote je Spieler. „Unterschied“ vergleicht nur Runden derselben Spielphase, weil Bomben spät häufiger sind und spät ohnehin seltener getroffen wird. Hinter ± steht die Zufallsspanne; farbig ist nur, was darüber hinausgeht.
      </p>
    </Card>
  );
}

function Hit({ c }: { c: { n: number; hits: number } }) {
  if (!c.n) return <span className="text-dim">–</span>;
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className="text-ink">{fmtPct(hitPct(c))}</span>
      <span className={cx('text-2xs', c.n < BOMB_MIN ? 'text-warn' : 'text-dim')}>
        {c.hits}/{c.n}
      </span>
    </span>
  );
}

/** Kleine Karte im Spielerprofil */
export function SpecialProfileCard({ s, className }: { s: SpecialPlayer | undefined; className?: string }) {
  if (!s || (!s.bomb.with.n && !s.cloud.n)) return null;
  const c = s.cloud;
  return (
    <Card className={className} accent="wiz" title="Wolke & Bombe" info="special" n={s.bomb.with.n + s.bomb.without.n}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
            Bombe
            {comparable(s.bomb) && <Badge tone={bombClear(s.bomb) ? (s.bomb.delta! > 0 ? 'pos' : 'neg') : 'muted'}>{bombClear(s.bomb) ? 'klarer Unterschied' : 'noch Zufall möglich'}</Badge>}
          </div>
          <p className="text-sm leading-relaxed text-muted">{bombText(s.bomb, 'Bisher')}</p>
        </div>
        <div>
          <div className="mb-1 text-sm font-semibold">Wolke</div>
          {c.n ? (
            <p className="text-sm leading-relaxed text-muted">
              {c.n} {c.n === 1 ? 'Wolke' : 'Wolken'}: {cloudText(c)}. Zusammen <span className={cx('font-semibold tnum', signTone(c.points))}>{fmtSigned(c.points)}</span> Punkte.
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-muted">Noch keine verzeichnet.</p>
          )}
        </div>
      </div>
    </Card>
  );
}
