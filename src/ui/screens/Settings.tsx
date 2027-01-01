import { useEffect, useRef, useState } from 'react';
import type { DataSnapshot, GameSession, ThemeId } from '../../domain/types';
import { ELO_K } from '../../domain/settings';
import { DEFAULT_SETTINGS, SCHEMA_VERSION, themeOf, THEMES } from '../../domain/types';
import { buildBackup, exportCsv, parseBackup } from '../../engine/io';
import { count, seasonName, sessionLine } from '../../analytics/format';
import { runCases, type TestResult } from '../../selftest/assert';
import { runFuzz, type FuzzReport } from '../../selftest/fuzz';
import { UNIT_TESTS } from '../../selftest/unit';
import { getState, importSnapshot, markExported, setDemo, setStirnrunde, updateSettings, useStore, wipeAll } from '../../store/store';
import { Content, Page } from '../components/layout';
import { SessionSheet } from '../components/SessionSheet';
import { Badge, Button, Card, cx, fmtDateTime, fmtNum, Segmented, Sheet, Stepper, toast, Toggle, InfoTip } from '../components/ui';
import { IconBeaker, IconCheck, IconCopy, IconDownload, IconPencil, IconShare, IconTrash, IconUpload, IconX } from '../components/icons';
import { inArtifact } from '../../store/runtime';
import { materialSamples } from '../backdrop';
import { useBackupDue, usePrepared, useUnexportedCount } from '../hooks';
import { reveal } from '../motion';
import { copyText, haptic, shareFiles, stamp } from '../platform';

const STORE_LABEL = { indexeddb: 'auf diesem Gerät', cloud: 'in deinem Claude-Konto', memory: 'nur bis zum Schließen' } as const;

function snapshot(): DataSnapshot {
  const s = getState();
  return { players: s.players, sessions: s.sessions, games: s.games, settings: s.settings };
}

function SelfTest() {
  const [unit, setUnit] = useState<TestResult[] | null>(null);
  const [fuzz, setFuzz] = useState<FuzzReport | null>(null);
  const [busy, setBusy] = useState<'unit' | 'fuzz' | null>(null);
  const run = (kind: 'unit' | 'fuzz') => {
    setBusy(kind);
    setTimeout(() => {
      try {
        if (kind === 'unit') setUnit(runCases(UNIT_TESTS));
        else setFuzz(runFuzz(1337, 300, 200));
      } finally {
        setBusy(null);
        haptic('success');
      }
    }, 30);
  };
  const failed = unit?.filter((u) => !u.ok) ?? [];
  return (
    <Card title={<span className="flex items-center gap-1.5"><IconBeaker size={15} /> Self-Test-Runner</span>} subtitle="Läuft lokal auf diesem Gerät">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => run('unit')} disabled={busy !== null}>
          {busy === 'unit' ? 'Läuft…' : `Unit-Tests (${UNIT_TESTS.length})`}
        </Button>
        <Button onClick={() => run('fuzz')} disabled={busy !== null}>
          {busy === 'fuzz' ? 'Läuft… (einige Sekunden)' : '500-Partien-Fuzz-Test'}
        </Button>
      </div>
      {unit && (
        <div className="mt-3">
          <div className={cx('mb-2 text-sm font-semibold', failed.length ? 'text-neg' : 'text-pos')}>
            {unit.length - failed.length}/{unit.length} bestanden · {fmtNum(unit.reduce((a, u) => a + u.ms, 0), 0)} ms
          </div>
          <div className="well max-h-64 overflow-y-auto">
            {unit.map((u, i) => (
              <div key={i} className="flex items-start gap-2 border-b border-white/[0.06] px-3 py-2 text-xs last:border-0">
                {u.ok ? <IconCheck size={14} className="mt-0.5 shrink-0 text-pos" /> : <IconX size={14} className="mt-0.5 shrink-0 text-neg" />}
                <span className="text-dim">{u.group}</span>
                <span className="flex-1">
                  {u.name}
                  {u.error && <span className="block text-neg">{u.error}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {fuzz && (
        <div className="mt-3">
          <div className={cx('mb-2 text-sm font-semibold', fuzz.ok ? 'text-pos' : 'text-neg')}>
            {fuzz.ok ? 'Alle Invarianten erfüllt' : 'Invarianten verletzt'} · {fuzz.wizard} Wizard + {fuzz.canasta} Canasta
          </div>
          <div className="well">
            {fuzz.checks.map((c, i) => (
              <div key={i} className="flex items-start gap-2 border-b border-white/[0.06] px-3 py-2 text-xs last:border-0">
                {c.ok ? <IconCheck size={14} className="mt-0.5 shrink-0 text-pos" /> : <IconX size={14} className="mt-0.5 shrink-0 text-neg" />}
                <span className="flex-1">
                  {c.name}
                  <span className="block text-dim">{c.detail}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-1 gap-x-4 text-2xs text-dim sm:grid-cols-2">
            {Object.entries(fuzz.timings)
              .filter(([k]) => !k.startsWith('0 ') && !k.startsWith('1 '))
              .map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span>{k}</span>
                  <span className="tnum">{fmtNum(v, 0)} ms</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </Card>
  );
}

/** Tischdesign wählen: Proben der echten Materialien, der Wechsel breitet sich vom Finger aus aus */
function ThemeCard() {
  const theme = themeOf(useStore((s) => s.settings.theme));
  const [looks, setLooks] = useState<Partial<Record<ThemeId, string>>>({});
  useEffect(() => materialSamples(THEMES.map((t) => t.id), (id, url) => setLooks((o) => ({ ...o, [id]: url }))), []);
  return (
    <Card title="Tischdesign" subtitle="Material, Farbe und Licht der ganzen App" className="lg:col-span-2">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6" role="radiogroup" aria-label="Tischdesign">
        {THEMES.map((t) => {
          const on = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              data-design={t.id}
              onClick={(e) => {
                haptic('tap');
                if (on) return;
                const r = e.currentTarget.getBoundingClientRect();
                const at = e.clientX || e.clientY ? [e.clientX, e.clientY] : [r.left + r.width / 2, r.top + r.height / 2];
                reveal(at[0]!, at[1]!, () => {
                  document.documentElement.dataset.design = t.id;
                  updateSettings({ theme: t.id });
                });
              }}
              className="theme-scope press group relative isolate flex h-38 flex-col justify-end overflow-hidden rounded-2xl p-2 text-left sm:h-44"
              style={{ boxShadow: on ? '0 0 0 2px var(--color-bg), 0 0 0 4.5px #fff, 0 18px 34px -14px #000' : 'inset 0 0 0 1px rgb(255 255 255 / 0.12), 0 12px 24px -14px #000' }}
            >
              {looks[t.id] && <span className="animate-fade absolute inset-0 -z-10 bg-cover bg-center transition-transform duration-700 ease-soft group-hover:scale-110" style={{ backgroundImage: `url(${looks[t.id]})` }} aria-hidden="true" />}
              <span className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.28),inset_0_0_0_1px_rgb(255_255_255/0.1)]" aria-hidden="true" />
              {on && (
                <span className="pop-in absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#14101f]" aria-hidden="true">
                  <IconCheck size={14} strokeWidth={3.4} />
                </span>
              )}
              <span className="truncate rounded-xl px-1 py-1.5 text-center text-[13px] font-bold text-ink" style={{ background: 'color-mix(in oklab, var(--color-panel) 86%, transparent)', boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 0.16)' }}>
                {t.name}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export function Settings() {
  const settings = useStore((s) => s.settings);
  const sessions = useStore((s) => s.sessions);
  const games = useStore((s) => s.games);
  const players = useStore((s) => s.players);
  const persistence = useStore((s) => s.persistence) ?? 'memory';
  const live = useStore((s) => s.live);
  const backupDue = useBackupDue();
  const cloud = persistence === 'cloud';
  const prep = usePrepared();
  const unexported = useUnexportedCount();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ data: DataSnapshot; stats: { players: number; games: number; sessions: number } } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [wipe, setWipe] = useState(false);
  const [sessionEdit, setSessionEdit] = useState<GameSession | null>(null);
  const demoGames = games.filter((g) => g.isDemo).length;
  const openFirst = games.filter((g) => g.type === 'wizard' && !g.isDemo && !g.config.blindFirstRound).map((g) => g.id);
  const artifact = inArtifact();

  const exportJson = async () => {
    const json = JSON.stringify(buildBackup(snapshot()), null, 1);
    const file = new File([json], `stichwerk-backup-${stamp()}.json`, { type: 'application/json' });
    const r = await shareFiles([file], 'Stichwerk Backup');
    if (r === 'failed') {
      toast('Download hier nicht möglich – Backup stattdessen als Text kopieren', 'neg');
      haptic('error');
    } else if (r !== 'cancelled') {
      markExported();
      toast(r === 'shared' ? 'Backup geteilt' : 'Backup gespeichert', 'pos');
      haptic('success');
    }
  };
  const copyJson = async () => {
    const ok = await copyText(JSON.stringify(buildBackup(snapshot())));
    if (ok) markExported();
    haptic(ok ? 'success' : 'error');
    toast(ok ? 'Backup-JSON kopiert – in einer Notiz oder Datei sichern' : 'Kopieren nicht möglich', ok ? 'pos' : 'neg');
  };
  const exportCsvFiles = async () => {
    const { matches, rounds } = exportCsv(games, prep);
    const s = stamp();
    const r = await shareFiles(
      [new File([matches], `stichwerk-matches-${s}.csv`, { type: 'text/csv' }), new File([rounds], `stichwerk-rounds-${s}.csv`, { type: 'text/csv' })],
      'Stichwerk CSV-Export',
    );
    if (r === 'failed') toast('Download hier nicht möglich', 'neg');
    else if (r !== 'cancelled') toast('Zwei Tabellen exportiert: Partien und Runden', 'pos');
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const res = parseBackup(await f.text());
    if (!res.ok) {
      toast(`Import fehlgeschlagen: ${res.error}`, 'neg');
      haptic('error');
      return;
    }
    setPending({ data: res.data, stats: res.stats });
  };

  return (
    <Page title="Daten & Einstellungen" subtitle={`Gespeichert ${STORE_LABEL[persistence]} · Datenformat v${SCHEMA_VERSION}`}>
      <Content className="max-w-5xl">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ThemeCard />
          <Card title="Speicher & Backup">
            <div className="mb-3 flex flex-wrap gap-2 text-xs">
              <Badge tone={persistence === 'memory' ? 'neg' : 'pos'}>{persistence === 'memory' ? 'Kein dauerhafter Speicher' : 'Speichert automatisch'}</Badge>
              {cloud && <Badge tone={live ? 'pos' : 'warn'}>{live ? 'Abgleich zwischen Geräten aktiv' : 'Abgleich unterbrochen'}</Badge>}
              {persistence === 'indexeddb' && settings.persistGranted !== null && (
                <Badge tone={settings.persistGranted ? 'pos' : 'warn'}>{settings.persistGranted ? 'Vor automatischem Löschen geschützt' : 'Browser darf Daten löschen'}</Badge>
              )}
              <Badge tone={backupDue ? 'warn' : 'muted'}>{unexported ? `${count(unexported, 'Partie', 'Partien')} ohne Backup` : 'Alles im Backup'}</Badge>
            </div>
            <p className="mb-3 text-sm leading-relaxed text-muted">
              {cloud
                ? 'Deine Partien liegen privat in deinem Claude-Konto, für niemanden sonst sichtbar. Öffnest du die App auf einem anderen Gerät mit demselben Konto, sind sie dort auch da, und Änderungen kommen automatisch an.'
                : persistence === 'indexeddb'
                  ? 'Deine Partien liegen nur in diesem Browser auf diesem Gerät. Auf iPhone und iPad öffnet „Teilen“ das Menü für Dateien, iCloud Drive und AirDrop.'
                  : 'In dieser Ansicht kann die App nichts dauerhaft speichern. Sichere ein Backup, bevor du sie schließt.'}{' '}
              Letztes Backup: <span className="text-ink">{settings.lastExportAt ? fmtDateTime(settings.lastExportAt) : 'noch keins'}</span>.
            </p>
            <div className="flex flex-col gap-2">
              <Button variant="primary" icon={<IconShare size={18} />} onClick={exportJson}>
                {artifact ? 'JSON-Backup herunterladen' : 'JSON-Backup sichern / teilen'}
              </Button>
              <Button icon={<IconCopy size={18} />} onClick={copyJson}>
                Backup als Text kopieren
              </Button>
              <Button icon={<IconUpload size={18} />} onClick={() => fileRef.current?.click()}>
                Backup wiederherstellen
              </Button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
              <Button icon={<IconDownload size={18} />} onClick={exportCsvFiles} disabled={games.length === 0}>
                Tabellen exportieren (CSV)
              </Button>
            </div>
          </Card>

          <Card title="Demo-Datensatz">
            <Toggle
              checked={demoGames > 0}
              onChange={(v) => {
                setDemo(v);
                toast(v ? '36 Demo-Partien erzeugt (22 Wizard, 14 Canasta)' : 'Demo-Daten rückstandslos entfernt', 'pos');
              }}
              label="Demo-Daten aktiv"
              hint={demoGames > 0 ? `${demoGames} Beispiel-Partien von 6 erfundenen Personen` : '36 Beispiel-Partien zum Ausprobieren, jederzeit wieder abschaltbar'}
            />
            <p className="mt-2 text-xs text-dim">
              Mit dabei: Aggressiver Overbidder (Max), Null-Scharfschützin (Nora), Konservativer Grinder (Gregor), Tilt-anfällig (Tina), Clutch-Finisherin (Clara), Reinstoff-Spezialist (Rainer).
            </p>
          </Card>

          <Card title="Bedienung & Rechenmodell">
            {openFirst.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="min-w-0 flex-1 basis-48 text-sm">
                  Runde 1 offen gespielt
                  <span className="mt-0.5 block text-xs text-dim">{count(openFirst.length, 'Wizard-Partie ist', 'Wizard-Partien sind')} ohne Stirnrunde gespeichert</span>
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setStirnrunde(openFirst, true);
                    toast(`${count(openFirst.length, 'Partie', 'Partien')} auf Stirnrunde umgestellt`, 'pos');
                  }}
                >
                  Auf Stirnrunde umstellen
                </Button>
              </div>
            )}
            <Toggle checked={settings.wakeLock} onChange={(v) => updateSettings({ wakeLock: v })} label="Display im Live-Spiel anlassen" hint="Der Bildschirm geht während einer Partie nicht aus" />
            <Toggle checked={settings.haptics} onChange={(v) => updateSettings({ haptics: v })} label="Haptisches Feedback" hint="Kurzes Vibrieren beim Tippen, wenn das Gerät es kann" />
            <div className="mt-2 flex flex-col gap-2">
              <Stepper label="Elo-Lernrate K" value={settings.eloK} min={ELO_K.min} max={ELO_K.max} step={ELO_K.step} onChange={(v) => updateSettings({ eloK: v })} />
              <p className="-mt-1 flex items-center gap-1 text-xs text-dim">
                Gilt für Wizard-, Canasta- und Combo-Elo 4.0. Standard {DEFAULT_SETTINGS.eloK} – kleiner = ruhiger, größer = bewegt sich stärker. <InfoTip k="elo" />
              </p>
              <Toggle
                checked={settings.eloBoost !== false}
                onChange={(v) => updateSettings({ eloBoost: v })}
                label="Elo-Einspielphase"
                hint="Neue Spieler und Rückkehrer finden schneller ihr Niveau: die erste Partie zählt dreifach, danach immer weniger, bis die Einstufung sicher ist"
              />
              <p className="-mt-1 flex items-center gap-1 text-xs text-dim">
                So funktioniert die Einspielphase <InfoTip k="eloEinspiel" />
              </p>
              <Stepper label="Bayes-Prior m (Spiele)" value={settings.bayesM} min={1} max={20} onChange={(v) => updateSettings({ bayesM: v })} />
            </div>
          </Card>

          <Card title={`Spielabende (${sessions.length})`}>
            {sessions.length === 0 ? (
              <p className="text-sm text-dim">Spielabende werden beim Start einer Partie angelegt.</p>
            ) : (
              <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                {[...sessions]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((s) => (
                    <button key={s.id} type="button" onClick={() => setSessionEdit(s)} className="press flex min-h-12 items-center gap-2 rounded-lg px-2 text-left hover:bg-raised/50" aria-label={`${sessionLine(s)} bearbeiten`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {sessionLine(s)}
                          {s.isDemo && <Badge tone="muted" className="ml-1">Demo</Badge>}
                        </span>
                        <span className="block truncate text-xs text-dim tnum">
                          {count(games.filter((g) => g.sessionId === s.id).length, 'Partie', 'Partien')}
                          {s.season && ` · ${seasonName(s.season)}`}
                        </span>
                      </span>
                      <IconPencil size={16} className="shrink-0 text-dim" />
                    </button>
                  ))}
              </div>
            )}
          </Card>

          <div className="lg:col-span-2">
            <SelfTest />
          </div>

          <Card title="Gefahrenzone" className="lg:col-span-2">
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 basis-64 text-sm text-muted">
                {players.length} Spieler · {count(games.length, 'Partie', 'Partien')} · {count(sessions.length, 'Spielabend', 'Spielabende')}.{' '}
                {cloud ? 'Gelöscht wird in deinem Claude-Konto, also auf allen Geräten.' : 'Keine Daten verlassen dieses Gerät, solange du nichts exportierst.'}
              </p>
              <Button variant="danger" icon={<IconTrash size={18} />} onClick={() => setWipe(true)}>
                Alle Daten löschen
              </Button>
            </div>
          </Card>
        </div>
      </Content>

      {sessionEdit && <SessionSheet key={sessionEdit.id} session={sessionEdit} onClose={() => setSessionEdit(null)} />}
      <Sheet
        open={!!pending}
        onClose={() => setPending(null)}
        title="Backup wiederherstellen"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Abbrechen
            </Button>
            <Button
              variant={importMode === 'replace' ? 'danger' : 'primary'}
              onClick={() => {
                if (!pending) return;
                importSnapshot(pending.data, importMode);
                setPending(null);
                haptic('success');
                toast(`Import erfolgreich (${importMode === 'replace' ? 'ersetzt' : 'zusammengeführt'})`, 'pos');
              }}
            >
              Importieren
            </Button>
          </>
        }
      >
        {pending && (
          <div className="flex flex-col gap-3 text-sm">
            <p className="text-muted">
              Gültiges Backup: <b className="text-ink">{pending.stats.players}</b> Spieler, <b className="text-ink">{pending.stats.games}</b> Partien, <b className="text-ink">{pending.stats.sessions}</b> Spielabende.
            </p>
            <Segmented
              value={importMode}
              onChange={setImportMode}
              options={[
                { value: 'merge', label: 'Zusammenführen' },
                { value: 'replace', label: 'Alles ersetzen' },
              ]}
            />
            <p className="text-xs text-dim">
              {importMode === 'merge' ? 'Einträge mit gleicher ID werden durch das Backup aktualisiert, alles andere bleibt erhalten.' : 'Alle aktuellen Daten werden durch das Backup ersetzt.'}
            </p>
          </div>
        )}
      </Sheet>
      <Sheet
        open={wipe}
        onClose={() => setWipe(false)}
        title="Wirklich alle Daten löschen?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setWipe(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                wipeAll();
                setWipe(false);
                toast('Alle Daten gelöscht');
              }}
            >
              Unwiderruflich löschen
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          Alle Spieler, Partien und Spielabende werden entfernt{cloud ? ', auch auf deinen anderen Geräten' : ''}. Das lässt sich nicht rückgängig machen. Sichere vorher ein Backup, wenn du die Daten noch brauchst.
        </p>
      </Sheet>
    </Page>
  );
}
