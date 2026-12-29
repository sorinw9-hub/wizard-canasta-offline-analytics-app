import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getState, initStore, onSync, useStore } from './store/store';
import { themeOf } from './domain/types';
import { Warmup } from './ui/warm';
import { Ambient, pulse } from './ui/ambient';
import { startRipples, throwTo } from './ui/fly';
import { currentRoute, navigate, toTop, useRoute, type Route } from './ui/nav';
import { useWide } from './ui/platform';
import { useBackupDue } from './ui/hooks';
import { Button, cx, toast, Toasts, usePill } from './ui/components/ui';
import { Logo } from './ui/components/art';
import { IconChart, IconHistory, IconPlay, IconSettings, IconUsers } from './ui/components/icons';
import { Home } from './ui/screens/Home';
import { NewGame } from './ui/screens/NewGame';
import { LiveGame } from './ui/screens/LiveGame';
import { History, GameDetail } from './ui/screens/History';
import { Analytics } from './ui/screens/Analytics';
import { Players } from './ui/screens/Players';
import { PlayerProfile } from './ui/screens/PlayerProfile';
import { Settings } from './ui/screens/Settings';
import { ReportOverlay } from './ui/screens/ReportCard';
import { CeremonyOverlay } from './ui/screens/Ceremony';
import { NightRecapOverlay } from './ui/screens/NightRecap';
import { KickoffOverlay } from './ui/screens/Kickoff';

const NAV: { name: Route['name']; label: string; icon: typeof IconPlay; match: Route['name'][] }[] = [
  { name: 'home', label: 'Spielen', icon: IconPlay, match: ['home', 'new', 'live'] },
  { name: 'history', label: 'Verlauf', icon: IconHistory, match: ['history', 'game'] },
  { name: 'analytics', label: 'Analytics', icon: IconChart, match: ['analytics'] },
  { name: 'players', label: 'Spieler', icon: IconUsers, match: ['players', 'player'] },
  { name: 'settings', label: 'Daten', icon: IconSettings, match: ['settings'] },
];

function Nav({ vertical }: { vertical: boolean }) {
  const route = useRoute();
  const backupDue = useBackupDue();
  const box = useRef<HTMLElement>(null);
  const at = NAV.findIndex((n) => n.match.includes(route.name));
  const pill = usePill(box, '[aria-current="page"]', `${at}|${vertical}`);
  return (
    <nav
      ref={box}
      className={cx('glass relative flex', vertical ? 'my-4 ml-4 w-[84px] shrink-0 flex-col items-stretch gap-1 rounded-[1.75rem] p-1.5' : 'pointer-events-auto mx-auto w-full max-w-md rounded-[1.75rem] p-1.5')}
    >
      {vertical && (
        <span data-logo className="mx-auto mt-2 mb-4 block">
          <Logo size={44} />
        </span>
      )}
      {pill && <span className="pill absolute top-0 left-0 rounded-[1.35rem]" style={pill} aria-hidden="true" />}
      {NAV.map((n) => {
        const active = n.match.includes(route.name);
        const Icon = n.icon;
        return (
          <button
            key={n.name}
            type="button"
            onClick={() => (route.name === n.name ? toTop() : navigate({ name: n.name } as Route, { reset: true }))}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'press relative z-[1] flex flex-col items-center justify-center gap-1 rounded-[1.35rem] text-2xs font-semibold',
              vertical ? 'min-h-17' : 'min-h-[3.4rem] flex-1',
              active ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            <span className={cx('nav-ico transition-transform duration-500 ease-bounce', active && 'scale-110')} data-ico={n.name}>
              <Icon size={22} strokeWidth={active ? 2.2 : 1.8} />
            </span>
            {n.label}
            {n.name === 'settings' && backupDue && <span className="absolute top-1.5 right-[calc(50%-18px)] h-2.5 w-2.5 rounded-full bg-warn ring-2 ring-panel" aria-label="Backup empfohlen" />}
          </button>
        );
      })}
    </nav>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'new':
      return <NewGame key={`${route.type}-${!!route.back}`} type={route.type} back={route.back} />;
    case 'live':
      return <LiveGame id={route.id} />;
    case 'history':
      return <History />;
    case 'game':
      return <GameDetail id={route.id} />;
    case 'analytics':
      return <Analytics />;
    case 'players':
      return <Players />;
    case 'player':
      return <PlayerProfile id={route.id} />;
    case 'settings':
      return <Settings />;
  }
}

/** Hinweise, wenn die gerade offene Partie auf einem anderen Gerät verändert wurde. */
function useSyncNotes() {
  useEffect(() => {
    let last = 0;
    return onSync((n) => {
      const route = currentRoute();
      const openId = route.name === 'live' || route.name === 'game' ? route.id : null;
      if (n.kind === 'conflict') {
        const mine = n.game.id === openId;
        toast(mine ? 'Diese Partie wurde auf einem anderen Gerät weitergespielt. Der neuere Stand gilt, deine letzte Eingabe bitte prüfen.' : 'Eine Partie wurde auf einem anderen Gerät weitergespielt. Der neuere Stand gilt.', 'neg', 7000);
        return;
      }
      if (!openId) return;
      if (n.change.removed.includes(openId)) {
        toast('Diese Partie wurde auf einem anderen Gerät gelöscht', 'neg', 5000);
        return;
      }
      // Wer live zuschaut, bekommt nicht bei jeder Ansage eine Meldung
      if (n.change.games.some((g) => g.id === openId) && Date.now() - last > 60_000) toast('Stand vom anderen Gerät übernommen', 'muted');
      if (n.change.games.some((g) => g.id === openId)) last = Date.now();
    });
  }, []);
}

function LoadScreen({ onGone }: { onGone: (logo: DOMRect) => void }) {
  const issue = useStore((s) => s.loadIssue);
  const logo = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = logo.current;
    return () => void (el && onGone(el.getBoundingClientRect()));
  }, [issue, onGone]);
  if (issue === 'failed')
    return (
      <div className="flex h-dvh items-center justify-center p-6">
        <div className="card hero-in flex max-w-md flex-col gap-3 p-6">
          <h1 className="display text-xl">Deine Daten ließen sich nicht laden</h1>
          <p className="text-sm leading-relaxed text-muted">Der Claude-Speicher ist gerade nicht erreichbar. Deine Partien liegen dort weiterhin, es ist nichts verloren. Prüfe, ob du bei Claude angemeldet und mit dem Internet verbunden bist, und versuche es dann noch einmal.</p>
          <Button variant="primary" onClick={() => void initStore()}>
            Erneut versuchen
          </Button>
          <Button variant="ghost" onClick={() => void initStore({ local: true })}>
            Ohne gespeicherte Daten öffnen
          </Button>
          <p className="text-xs leading-relaxed text-dim">Ohne die Verbindung startet die App leer. Was du dann einträgst, landet nicht in deinem Konto.</p>
        </div>
      </div>
    );
  return (
    <div className="flex h-dvh items-center justify-center text-muted">
      <div className="flex max-w-xs flex-col items-center gap-3 text-center">
        <span ref={logo} className="block">
          <Logo size={64} className="logo-wait" />
        </span>
        <span className="text-sm">{issue === 'slow' ? 'Der Claude-Speicher antwortet gerade langsam. Einen Moment noch …' : 'Lade Daten…'}</span>
      </div>
    </div>
  );
}

export function App() {
  const loaded = useStore((s) => s.loaded);
  const persistence = useStore((s) => s.persistence);
  const saveError = useStore((s) => s.saveError);
  const route = useRoute();
  const wide = useWide();
  useEffect(() => {
    if (!getState().loaded) void initStore();
  }, []);
  useSyncNotes();
  useTheme();
  useEffect(startRipples, []);
  // Vom Ladebild fliegt das Logo an seinen Platz in der App
  const [from] = useState<{ r: DOMRect | null }>(() => ({ r: null }));
  const lift = useCallback((r: DOMRect) => void (from.r = r), [from]);
  useLayoutEffect(() => {
    if (!loaded || !from.r) return;
    const to = [...document.querySelectorAll('[data-logo]')].find((x) => x.getBoundingClientRect().width > 0);
    const w = to?.getBoundingClientRect().width;
    if (to && w) throwTo(from.r, to, { spin: -360, ms: 760, size: from.r.width / w, land: () => pulse(to, 'var(--color-wiz)', 0.8) });
    from.r = null;
  }, [loaded, from]);
  if (!loaded) return <LoadScreen onGone={lift} />;
  const live = route.name === 'live';
  const notice = saveError ?? (persistence === 'memory' ? 'Kein dauerhafter Speicher verfügbar (z. B. privater Modus oder nicht angemeldet) – Daten gehen beim Schließen verloren. Bitte Backup exportieren.' : null);
  return (
    <div className="relative isolate flex h-dvh w-full overflow-hidden bg-bg">
      <div className="absolute inset-0 -z-10">
        <Ambient />
      </div>
      {wide && <Nav vertical />}
      <main className="relative flex min-w-0 flex-1 flex-col">
        {notice && (
          <div role="status" className="safe-top relative z-30 shrink-0 bg-warn/15 text-warn">
            <p className="px-4 py-1.5 text-center text-xs leading-snug">{notice}</p>
          </div>
        )}
        {/* Steht die Warnzeile oben, hat sie den Abstand zur Statusleiste schon */}
        <div className={cx('min-h-0 flex-1', notice && '[&_header.safe-top]:pt-0', !wide && !live && 'has-nav')}>
          <Screen route={route} />
        </div>
        {!wide && !live && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] safe-x">
            <Nav vertical={false} />
          </div>
        )}
      </main>
      <ReportOverlay />
      <CeremonyOverlay />
      <NightRecapOverlay />
      <KickoffOverlay />
      <Toasts />
      {!live && <Warmup />}
    </div>
  );
}

/** Tischdesign auf das Dokument legen, samt Farbe der Statusleiste */
function useTheme() {
  const theme = themeOf(useStore((s) => s.settings.theme));
  useLayoutEffect(() => {
    document.documentElement.dataset.design = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    const c = document.createElement('canvas').getContext('2d');
    if (!meta || !c) return;
    c.fillStyle = getComputedStyle(document.body).backgroundColor;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    meta.setAttribute('content', `rgb(${r}, ${g}, ${b})`);
  }, [theme]);
}
