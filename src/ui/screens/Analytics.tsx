import { useMemo, useRef, useState } from 'react';
import { computeAnalytics, type AnalyticsBundle } from '../../analytics';
import { eloLadder } from '../../analytics/eloViews';
import { availableSeasons, DEFAULT_FILTERS, type Filters } from '../../analytics/filters';
import { count, sessionLine } from '../../analytics/format';
import type { FormulaKey } from '../../analytics/formulas';
import type { Prepared } from '../../analytics/prepare';
import type { Player } from '../../domain/types';
import { useStore } from '../../store/store';
import { LIGHTS } from '../ambient';
import { Cover, Crown } from '../components/art';
import { JumpBar } from '../components/JumpBar';
import { Content, Page } from '../components/layout';
import { PlayerCard } from '../components/PlayerCard';
import { PLAY, Plays, type PlayOption } from '../components/Plays';
import { Badge, Button, Empty, fmtInt, fmtNum, fmtPct, InfoTip, Segmented, Sheet, Toggle } from '../components/ui';
import { IconChart, IconSettings, IconSpark } from '../components/icons';
import { usePlayerMap, usePrepared } from '../hooks';
import { Num } from '../motion';
import { navigate, openPlayer, swap } from '../nav';
import { useWide } from '../platform';
import { AnalyticsCanasta } from './analytics/AnalyticsCanasta';
import { AnalyticsCross } from './analytics/AnalyticsCross';
import { AnalyticsWizard } from './analytics/AnalyticsWizard';

const FKEY = 'stichwerk.filters';
function loadFilters(): Filters {
  try {
    return { ...DEFAULT_FILTERS, ...(JSON.parse(localStorage.getItem(FKEY) ?? '{}') as Partial<Filters>) };
  } catch {
    return DEFAULT_FILTERS;
  }
}

function Select<T extends string | number | null>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <select
        value={value === null ? '' : String(value)}
        onChange={(e) => {
          const o = options.find((x) => (x.value === null ? '' : String(x.value)) === e.target.value);
          if (o) onChange(o.value);
        }}
        className="h-12 well px-3 text-ink outline-none"
      >
        {options.map((o) => (
          <option key={String(o.value)} value={o.value === null ? '' : String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Titelbild der gewählten Auswertung: Umfang der Daten und wer gerade vorn liegt */
function Banner({ type, bundle, prep, players }: { type: Filters['type']; bundle: AnalyticsBundle; prep: Prepared; players: Map<string, Player> }) {
  const track = type === 'cross' ? 'combo' : type;
  const lead = useMemo(() => eloLadder(prep, track, bundle.now, (id) => !!players.get(id) && !players.get(id)!.archived)[0], [prep, track, bundle.now, players]);
  const people = (xs: { g: { seats: string[] } }[]) => `${new Set(xs.flatMap((e) => e.g.seats)).size} Personen`;
  const w = bundle.wizard;
  const c = bundle.canasta;
  const all = bundle.set.wizard.length + bundle.set.canasta.length;
  const pct = (x: number) => fmtPct(x, 1);
  const tallies: { label: string; value: number; sub: string; info?: FormulaKey; n?: number; format?: (x: number) => string }[] =
    type === 'wizard'
      ? [
          { label: 'Partien', value: w.games, sub: people(bundle.set.wizard), info: 'games', n: w.games },
          { label: 'Runden', value: w.rounds, sub: `${fmtNum(w.games ? w.rounds / w.games : 0, 1)} pro Partie` },
          { label: 'Trefferquote', value: w.global.hitRate, sub: 'ganzer Tisch', info: 'hitRate', n: w.rounds, format: pct },
          { label: 'In der Crunchtime', value: w.global.clutchRate, sub: 'letzte 3 Runden', info: 'clutch', format: pct },
        ]
      : type === 'canasta'
        ? [
            { label: 'Partien', value: c.games, sub: people(bundle.set.canasta), info: 'games', n: c.games },
            { label: 'Hände', value: c.hands, sub: `${fmtNum(c.games ? c.hands / c.games : 0, 1)} pro Partie` },
            { label: 'Punkte je Hand', value: c.global.avgPerHand, sub: 'im Schnitt', info: 'perHand', n: c.hands },
            { label: 'Hände im Detail', value: c.detailedHands, sub: c.detailedHands ? `${fmtPct((c.detailedHands / Math.max(1, c.hands)) * 100)} aller Hände` : 'bisher nur Punkte', info: 'anatomy', n: c.detailedHands },
          ]
        : [
            { label: 'Partien', value: all, sub: `${bundle.set.wizard.length} Wizard, ${bundle.set.canasta.length} Canasta`, info: 'games', n: all },
            { label: 'Spielabende', value: bundle.extras.nights.length, sub: people([...bundle.set.wizard, ...bundle.set.canasta]) },
            { label: 'Paarungen', value: [...bundle.h2h.values()].filter((x) => x.a < x.b).length, sub: 'schon gegeneinander', info: 'h2h' },
            { label: 'Rekorde', value: bundle.records.length, sub: 'im Rekordbuch' },
          ];
  const p = lead ? players.get(lead.playerId) : undefined;
  return (
    <section className="cover-host hero-in relative isolate mb-3 overflow-hidden rounded-[28px] text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.28),0_28px_56px_-32px_#000]">
      <Cover type={type} bare className="-z-10" style={{ '--fx': '72px' } as React.CSSProperties} />
      {/* Auf dem Handy reichen die Zahlen bis ins Licht */}
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgb(4_8_22/0.52)_56%,transparent_84%)] sm:hidden" aria-hidden="true" />
      <div className="flex items-center gap-3 p-5 sm:gap-6 sm:px-7">
        <div className="min-w-0 flex-1">
          <h2 className="display text-[27px] sm:text-[36px]">{type === 'wizard' ? 'Wizard' : type === 'canasta' ? 'Canasta' : 'Beide Spiele'}</h2>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 [&_button]:text-white/75 sm:flex sm:flex-wrap sm:gap-x-9">
            {tallies.map((x) => (
              <div key={x.label} className="min-w-0">
                <dt className="flex h-5 items-center gap-1 text-xs leading-tight font-medium text-white/90">
                  {x.label}
                  {x.info && <InfoTip k={x.info} n={x.n} />}
                </dt>
                <dd className="mt-0.5">
                  <Num value={x.value} format={x.format ?? ((v) => fmtInt(v))} intro className="num block text-[25px] leading-tight sm:text-[32px]" />
                  <span className="block text-2xs leading-tight text-white/90">{x.sub}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {lead && p && (
          <button type="button" onClick={() => openPlayer(lead.playerId)} className="press flex shrink-0 flex-col items-center gap-1.5 pt-3" aria-label={`Elo-Spitze: Profil von ${p.name}`}>
            <span className="relative block rotate-4" data-avatar={lead.playerId}>
              <PlayerCard player={p} width={78} elo={lead.r} start={prep.eloStart} />
              <span className="absolute -top-5 left-1/2 -translate-x-1/2">
                <Crown size={30} />
              </span>
            </span>
            <span className="rounded-full bg-black/45 px-2 py-0.5 text-2xs font-semibold text-white">Elo-Spitze</span>
          </button>
        )}
      </div>
    </section>
  );
}

const TYPES = ['wizard', 'canasta', 'cross'] as const;
/** Farben mit genug Kontrast für weiße Schrift */
const AREAS: PlayOption<Filters['type']>[] = [PLAY.wizard, PLAY.canasta, { value: 'cross', label: 'Cross-Game', color: '#2f5bd0', Icon: IconSpark }];

export function Analytics() {
  const prep = usePrepared();
  const players = usePlayerMap();
  const bayesM = useStore((s) => s.settings.bayesM);
  const sessions = useStore((s) => s.sessions);
  const [filters, setF] = useState<Filters>(loadFilters);
  const [sheet, setSheet] = useState(false);
  const wide = useWide();
  const body = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const setFilters = (f: Filters) => {
    setF(f);
    try {
      localStorage.setItem(FKEY, JSON.stringify(f));
    } catch {
      /* ignore */
    }
  };
  const bundle = useMemo(() => computeAnalytics(prep, filters, bayesM), [prep, filters, bayesM]);
  const seasons = useMemo(() => availableSeasons(prep), [prep]);
  const activeCount =
    (filters.time !== 'all' ? 1 : 0) + (filters.season ? 1 : 0) + (filters.sessionId ? 1 : 0) + (filters.players !== null ? 1 : 0) + (filters.mode !== 'all' ? 1 : 0) + (filters.rule !== 'all' ? 1 : 0) + (filters.minN > 1 ? 1 : 0);
  const totalGames = prep.wizard.length + prep.canasta.length;
  const shown = bundle.set.wizard.length + bundle.set.canasta.length;

  const filterControls = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-3">
        <span className="text-xs text-muted">Zeitraum</span>
        <Segmented
          value={filters.time}
          onChange={(time) => setFilters({ ...filters, time })}
          options={[
            { value: 'all', label: 'Gesamt' },
            { value: '30d', label: '30 Tage' },
            { value: '90d', label: '90 Tage' },
            { value: '365d', label: '1 Jahr' },
          ]}
        />
      </div>
      <Select label="Saison" value={filters.season} onChange={(season) => setFilters({ ...filters, season })} options={[{ value: null, label: 'Alle Saisons' }, ...seasons.map((s) => ({ value: s, label: s }))]} />
      <Select
        label="Spielabend"
        value={filters.sessionId}
        onChange={(sessionId) => setFilters({ ...filters, sessionId })}
        options={[{ value: null, label: 'Alle Spielabende' }, ...[...sessions].sort((a, b) => b.date.localeCompare(a.date)).map((s) => ({ value: s.id, label: sessionLine(s) }))]}
      />
      <Select
        label="Spielerzahl"
        value={filters.players}
        onChange={(p) => setFilters({ ...filters, players: p })}
        options={[{ value: null, label: 'Alle' }, ...[2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n} Spieler` }))]}
      />
      {filters.type !== 'wizard' && (
        <Select
          label="Canasta-Modus"
          value={filters.mode}
          onChange={(mode) => setFilters({ ...filters, mode })}
          options={[
            { value: 'all', label: 'Einzel & Team' },
            { value: 'single', label: 'Nur Einzel' },
            { value: 'teams', label: 'Nur Team (2v2 / 3v3)' },
          ]}
        />
      )}
      {filters.type !== 'canasta' && (
        <Select
          label="Wizard-Regel"
          value={filters.rule}
          onChange={(rule) => setFilters({ ...filters, rule })}
          options={[
            { value: 'all', label: 'Alle Regelvarianten' },
            { value: 'noEven', label: 'Nur „Stiche dürfen nicht aufgehen“' },
            { value: 'free', label: 'Nur freie Ansage' },
          ]}
        />
      )}
      <label className="flex flex-col gap-1">
        <span className="flex justify-between text-xs text-muted">
          <span>Mindest-Stichprobe</span>
          <span className="font-semibold text-ink tnum">ab {count(filters.minN, 'Partie', 'Partien')}</span>
        </span>
        <input type="range" min={1} max={20} value={filters.minN} onChange={(e) => setFilters({ ...filters, minN: Number(e.target.value) })} className="range w-full" style={{ '--at': `${((filters.minN - 1) / 19) * 100}%` } as React.CSSProperties} />
      </label>
      <div className="flex items-end">
        <Toggle checked={filters.bayes} onChange={(bayes) => setFilters({ ...filters, bayes })} label="Empirical-Bayes-Rating" hint={`Schrumpft kleine Stichproben zum Gruppenmittel (m = ${bayesM})`} />
      </div>
      <div className="flex items-end sm:col-span-2 lg:col-span-3">
        <Button variant="ghost" size="sm" onClick={() => setFilters({ ...DEFAULT_FILTERS, type: filters.type })}>
          Filter zurücksetzen
        </Button>
      </div>
    </div>
  );

  const tone = AREAS.find((t) => t.value === filters.type)!.color;
  const plays = <Plays options={AREAS} value={filters.type} onChange={(type) => swap(stage.current, TYPES.indexOf(type) > TYPES.indexOf(filters.type) ? 'forward' : 'back', () => setFilters({ ...filters, type }))} className={wide ? 'shrink-0' : 'w-full'} />;
  const cats = shown > 0 && <JumpBar root={body} watch={bundle} color={tone} className="flex-1" />;
  const hints = (filters.bayes || filters.minN > 1) && (
    <>
      {filters.bayes && <Badge tone="wiz">Bayes</Badge>}
      {filters.minN > 1 && <Badge tone="muted">n ≥ {filters.minN}</Badge>}
    </>
  );

  return (
    <Page
      title="Analytics"
      lights={filters.type === 'wizard' ? LIGHTS.wizard : filters.type === 'canasta' ? LIGHTS.canasta : undefined}
      subtitle={shown === totalGames ? `${count(totalGames, 'Partie', 'Partien')} ausgewertet` : `${shown} von ${totalGames} Partien`}
      actions={
        <>
          {hints}
          <Button size="sm" variant={activeCount ? 'wizard' : 'secondary'} icon={<IconSettings size={16} />} onClick={() => setSheet(true)}>
            Filter{activeCount ? ` · ${activeCount}` : ''}
          </Button>
        </>
      }
      // Am Handy schiebt sich die Spielwahl beim Scrollen unter den Kopf, die Kategorien bleiben stehen
      shelf={
        wide
          ? {
              bar: (
                <div className="mx-auto max-w-[1500px] px-5 pt-1 pb-1 safe-x">
                  <div className="rail flex max-w-full items-center gap-2 p-1.5">
                    {plays}
                    {cats}
                  </div>
                </div>
              ),
            }
          : {
              fold: <div className="px-3 pt-1 pb-1.5 safe-x sm:px-5">{plays}</div>,
              bar: cats && (
                <div className="px-3 pb-1 safe-x sm:px-5">
                  <div className="rail px-1 pt-1">{cats}</div>
                </div>
              ),
            }
      }
    >
      <Content>
        <div ref={stage}>
        {shown > 0 && <Banner key={`kopf-${filters.type}`} type={filters.type} bundle={bundle} prep={prep} players={players} />}
        {totalGames === 0 ? (
          <Empty
            icon={<IconChart size={36} />}
            title="Noch keine abgeschlossenen Partien"
            hint="Spiele eine Partie zu Ende oder aktiviere den Demo-Datensatz (36 realistische Partien) in den Einstellungen."
            action={<Button variant="wizard" onClick={() => navigate({ name: 'settings' })}>Zu den Einstellungen</Button>}
          />
        ) : shown === 0 ? (
          <Empty title="Keine Partien im aktuellen Filter" hint="Passe Zeitraum, Spielerzahl oder Modus an." action={<Button onClick={() => setFilters({ ...DEFAULT_FILTERS, type: filters.type })}>Filter zurücksetzen</Button>} />
        ) : (
          <div ref={body} key={`inhalt-${filters.type}`}>
            {filters.type === 'wizard' && <AnalyticsWizard bundle={bundle} prep={prep} filters={filters} setFilters={setFilters} players={players} openGame={(id) => navigate({ name: 'game', id })} />}
            {filters.type === 'canasta' && <AnalyticsCanasta bundle={bundle} prep={prep} filters={filters} setFilters={setFilters} players={players} openGame={(id) => navigate({ name: 'game', id })} />}
            {filters.type === 'cross' && <AnalyticsCross bundle={bundle} prep={prep} filters={filters} setFilters={setFilters} players={players} openGame={(id) => navigate({ name: 'game', id })} />}
          </div>
        )}
        </div>
      </Content>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Filter & Stichprobe" wide footer={<Button variant="primary" onClick={() => setSheet(false)}>Anwenden</Button>}>
        {filterControls}
      </Sheet>
    </Page>
  );
}
