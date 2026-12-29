/**
 * Render-Smoke-Test: Jeder Screen wird mit Demo-, Fuzz- und leeren Daten per SSR gerendert.
 * Invarianten: kein Throw, kein "NaN"/"Infinity"/"undefined"/"[object Object]" im HTML, Zeitbudget.
 * (Chart-Geometrie benötigt echte Layout-Breiten und wird im Browser-Test geprüft.)
 */
import { renderToString } from 'react-dom/server';
import { computeAnalytics } from '../src/analytics';
import { buildCeremony } from '../src/analytics/ceremony';
import { DEFAULT_FILTERS, type Filters } from '../src/analytics/filters';
import { prepare } from '../src/analytics/prepare';
import { buildRecap } from '../src/analytics/recap';
import { buildReportCard } from '../src/analytics/report';
import { DEFAULT_SETTINGS, type DataSnapshot, type WizardGame } from '../src/domain/types';
import { generateDemo } from '../src/engine/demo';
import { generateFuzzData } from '../src/selftest/fuzz';
import { wizGame } from '../src/selftest/unit';
import { getState, importSnapshot } from '../src/store/store';
import { Analytics } from '../src/ui/screens/Analytics';
import { AnalyticsCanasta } from '../src/ui/screens/analytics/AnalyticsCanasta';
import { AnalyticsCross } from '../src/ui/screens/analytics/AnalyticsCross';
import { AnalyticsWizard } from '../src/ui/screens/analytics/AnalyticsWizard';
import type { SectionProps } from '../src/ui/screens/analytics/shared';
import { Cover } from '../src/ui/components/art';
import { Letters } from '../src/ui/components/Letters';
import { Stage } from '../src/ui/screens/Ceremony';
import { GameDetail, History } from '../src/ui/screens/History';
import { GameRow, Home, leaderText } from '../src/ui/screens/Home';
import { LiveGame } from '../src/ui/screens/LiveGame';
import { NewGame } from '../src/ui/screens/NewGame';
import { SLIDES } from '../src/ui/screens/NightRecap';
import { PlayerProfile } from '../src/ui/screens/PlayerProfile';
import { Players } from '../src/ui/screens/Players';
import { ReportCardView } from '../src/ui/screens/ReportCard';
import { Settings } from '../src/ui/screens/Settings';

const BAD = /NaN|Infinity|undefined|\[object Object\]/;

function check(html: string, label: string) {
  const m = BAD.exec(html);
  if (m) {
    const at = m.index;
    throw new Error(`${label}: "${m[0]}" im HTML … ${html.slice(Math.max(0, at - 160), at + 60)}`);
  }
  expect(html.length).toBeGreaterThan(50);
}

const NOW = Date.UTC(2026, 11, 6, 18);
const demo = generateDemo(20261206, NOW);
const datasets: [string, DataSnapshot][] = [
  ['leer', { players: [], sessions: [], games: [], settings: DEFAULT_SETTINGS }],
  ['demo', { ...demo, settings: { ...DEFAULT_SETTINGS, demoActive: true } }],
  ['fuzz-7', generateFuzzData(7, 60, 40)],
  ['fuzz-99', generateFuzzData(99, 40, 60)],
];

const FILTERS: Partial<Filters>[] = [
  {},
  { bayes: true },
  { minN: 5 },
  { players: 4 },
  { time: '30d' },
  { rule: 'noEven' },
  { mode: 'teams' },
  { mode: 'single', minN: 3, bayes: true },
];

describe.each(datasets)('Render %s', (label, snap) => {
  beforeAll(() => importSnapshot(snap, 'replace'));

  it('Hauptscreens', () => {
    for (const [name, el] of [
      ['Home', <Home />],
      ['History', <History />],
      ['Players', <Players />],
      ['Settings', <Settings />],
      ['Analytics', <Analytics />],
      ['NewGame-W', <NewGame type="wizard" />],
      ['NewGame-C', <NewGame type="canasta" />],
    ] as const) {
      check(renderToString(el), `${label}/${name}`);
    }
  });

  it('Abend-Rückblick: alle Seiten, Handy hoch und quer, iPad', () => {
    const state = getState();
    const prep = prepare(state);
    const players = new Map(state.players.map((p) => [p.id, p]));
    const nights = computeAnalytics(prep, { ...DEFAULT_FILTERS, type: 'cross' }, state.settings.bayesM, NOW).extras.nights.map((n) => buildRecap(n, prep)).filter((r) => r !== null);
    if (label === 'demo') expect(nights.length).toBeGreaterThan(5);
    for (const r of nights)
      for (const [w, h] of [[320, 568], [844, 390], [1180, 820]] as const)
        for (const [id, Slide] of Object.entries(SLIDES)) {
          if (id === 'momente' && !r.moments.length) continue;
          check(renderToString(<Slide r={r} players={players} w={w} h={h} flat={w > h && h < 500} />), `${label}/Rückblick/${r.night.key}/${id}/${w}`);
        }
  });

  it('Analytics-Sektionen × Filter', () => {
    const state = getState();
    const prep = prepare(state);
    const players = new Map(state.players.map((p) => [p.id, p]));
    const t0 = performance.now();
    for (const type of ['wizard', 'canasta', 'cross'] as const) {
      for (const f of FILTERS) {
        const filters: Filters = { ...DEFAULT_FILTERS, ...f, type };
        const bundle = computeAnalytics(prep, filters, state.settings.bayesM, NOW);
        const props: SectionProps = { bundle, prep, filters, setFilters: () => {}, players, openGame: () => {} };
        const Section = type === 'wizard' ? AnalyticsWizard : type === 'canasta' ? AnalyticsCanasta : AnalyticsCross;
        check(renderToString(<Section {...props} />), `${label}/${type}/${JSON.stringify(f)}`);
      }
    }
    expect(performance.now() - t0).toBeLessThan(20_000);
  });

  it('Partie-Details, Live-Screens & Report-Cards', () => {
    const state = getState();
    const prep = prepare(state);
    for (const g of state.games.slice(0, 80)) {
      check(renderToString(<GameDetail id={g.id} />), `${label}/detail/${g.id}`);
      if (g.status !== 'finished') check(renderToString(<LiveGame id={g.id} />), `${label}/live/${g.id}`);
      if (g.status === 'finished') check(renderToString(<ReportCardView card={buildReportCard(g, prep)} onPlayer={() => {}} />), `${label}/report/${g.id}`);
    }
  });

  it('Spielerprofile (alle Spieler + unbekannte ID)', () => {
    const state = getState();
    const t0 = performance.now();
    for (const p of state.players) {
      const html = renderToString(<PlayerProfile id={p.id} />);
      check(html, `${label}/profil/${p.id}`);
      expect(html).toContain(p.name);
    }
    check(renderToString(<PlayerProfile id="gibt-es-nicht" />), `${label}/profil/unbekannt`);
    expect(performance.now() - t0).toBeLessThan(15_000);
  });
});

describe('Bühne und Titelbilder', () => {
  const state = { ...demo, settings: DEFAULT_SETTINGS };
  const prep = prepare(state);
  const players = new Map(state.players.map((p) => [p.id, p]));
  const done = state.games.filter((g) => g.status === 'finished');

  it('Siegerehrung: jede Demo-Partie, am Anfang verdeckt und am Ende mit Namen, Punkten und Elo', () => {
    const cross = computeAnalytics(prep, { ...DEFAULT_FILTERS, type: 'cross' }, 4, NOW);
    for (const g of done.slice(0, 40)) {
      const card = buildReportCard(g, prep);
      const c = buildCeremony(card, prep, new Map(), cross.records);
      const props = { type: g.type, title: card.title, sub: card.subtitle, date: card.date, c, start: prep.eloStart, players, onReplay: () => {}, onDone: () => {} };
      const label = c.winners.map((r) => r.label).join(' &amp; ').replace(/ & /g, ' &amp; ');
      const first = renderToString(<Stage {...props} instant={false} />);
      check(first, `Ehrung/${g.id}/Anfang`);
      expect(first).not.toContain(`aria-label="${label}"`);
      const end = renderToString(<Stage {...props} instant />);
      check(end, `Ehrung/${g.id}/Ende`);
      expect(end).toContain(`<h2 aria-label="${label}"`);
      expect(end).toContain('Weiter zum Report');
      // Der Pokal steht erst am Ende da, solange verrät ihn auch der Vorlesetext nicht
      expect(first).not.toContain('Pokal für');
      expect(end).toContain(`aria-label="Pokal für ${label}`);
    }
  });

  it('Metallbuchstaben: jeder Buchstabe einmal, Wörter brechen nicht auseinander', () => {
    const html = renderToString(<Letters text="Éva & Jo" color="#f00" />);
    expect([...html.matchAll(/data-c="([^"]+)"/g)].map((m) => m[1])).toEqual(['É', 'v', 'a', '&amp;', 'J', 'o']);
    expect([...html.matchAll(/--i:(\d+)/g)].map((m) => Number(m[1]))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')).toBe('Éva & Jo');
  });

  it('Titelbilder: Fächer nur, wo er gebraucht wird; als Hintergrund bleiben Himmel und Licht', () => {
    for (const type of ['wizard', 'canasta', 'cross'] as const) {
      const full = renderToString(<Cover type={type} />);
      const bare = renderToString(<Cover type={type} bare />);
      check(full, type);
      check(bare, `${type}/bare`);
      expect((full.match(/fan-card/g) ?? []).length).toBe(type === 'canasta' ? 7 : 5);
      expect(bare).not.toContain('fan-card');
      expect(bare).toContain('cover-glow');
      expect(bare).toContain('aria-hidden="true"');
    }
    expect(renderToString(<Cover type="wizard" cards={false} />)).toContain('data-cards="off"');
  });

  it('Partien im Verlauf leuchten in den Farben der Sieger, offene bleiben neutral', () => {
    for (const g of done.slice(0, 30)) {
      const ids = leaderText(g, players)!.ids;
      const html = renderToString(<GameRow g={g} players={players} onClick={() => {}} />);
      check(html, `Zeile/${g.id}`);
      expect(html).toContain(`--c:${players.get(ids[0]!)!.color}`);
      expect(html).toContain(`--c2:${players.get(ids[1] ?? ids[0]!)!.color}`);
    }
    const open = renderToString(<GameRow g={{ ...done[0]!, status: 'active' }} players={players} onClick={() => {}} />);
    expect(open).not.toContain('row-lit');
  });
});

describe('Render Wizard-Live: Wolke, Bombe & Sperre ab Runde 2', () => {
  const players = demo.players.slice(0, 3);
  const ids = players.map((p) => p.id);
  const R1 = { bids: [1, 0, 0], tricks: [1, 0, 0] };
  const R2 = { bids: [1, 1, 1], tricks: [1, 0, 1] };
  const game = (done: { bids: number[]; tricks: number[] }[], draft: WizardGame['draft']): WizardGame => ({
    ...wizGame(ids, done, { rounds: 20, noEvenBids: true }, 'wz-live'),
    status: 'active',
    finishedAt: null,
    draft,
  });
  const render = (g: WizardGame) => {
    importSnapshot({ players, sessions: [], games: [g], settings: DEFAULT_SETTINGS }, 'replace');
    const html = renderToString(<LiveGame id={g.id} />);
    check(html, `wolke/${g.rounds.length}/${g.draft?.phase}`);
    return html;
  };

  it('Stich-Modus mit Wolke: Panel für den ersten offenen Spieler, Ansage 0 → 1', () => {
    const html = render(game([R1, R2], { phase: 'tricks', bids: [1, 1, 2], tricks: [1, null, 1], trump: null, cloud: [0, 1, 0] }));
    expect(html).toContain('Wolke: Ansage korrigieren');
    expect(html).toContain('angesagt <!-- -->0');
    expect(html).toContain('0<!-- --> → <!-- -->1<!-- --> <svg');
    expect(html).toContain('Bombe: ein Stich darf fehlen');
    expect(html).toContain('Noch 1 Stich zu verteilen');
  });

  it('Bombe: alle Stiche erfasst, Σ < k → abschließbar mit Hinweis', () => {
    const html = render(game([R1, R2], { phase: 'tricks', bids: [1, 0, 2], tricks: [1, 0, 1], trump: null }));
    expect(html).toContain('Ohne Gewinner (Bombe)');
    expect(html).toContain('Runde 3 abschließen · mit Bombe');
    expect(html).not.toContain('Wolke: Ansage korrigieren');
  });

  it('Σ Stiche > k → Hinweis „zu viel“', () => {
    const html = render(game([R1, R2], { phase: 'tricks', bids: [1, 0, 2], tricks: [2, 0, 2], trump: null }));
    expect(html).toContain('1 Stich zu viel');
  });

  it('mehr als ein Stich fehlt: Hinweis, Abschließen bleibt möglich', () => {
    const html = render(game([R1, R2], { phase: 'tricks', bids: [1, 0, 2], tricks: [1, 0, 0], trump: null }));
    expect(html).toContain('Eine Bombe erklärt nur einen');
    expect(html).toContain('Runde 3 abschließen · 2 Stiche fehlen');
  });

  it('Runde 1 frei, ab Runde 2 Geber-Ansage gesperrt', () => {
    expect(render(game([], { phase: 'bid', bids: [null, 0, 0], tricks: [null, null, null], trump: null }))).toContain('Runde 1: darf aufgehen');
    const html = render(game([R1], { phase: 'bid', bids: [1, null, 1], tricks: [null, null, null], trump: null }));
    expect(html).toContain('Darf nicht aufgehen');
    expect(html).toContain('0<!-- --> gesperrt');
  });
});
