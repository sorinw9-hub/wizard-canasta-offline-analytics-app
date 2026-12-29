import { competitionPlaces } from '../../engine/stats';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { CanastaConfig, CanastaGame, CanastaHand, CanastaSideDetail, GoOut, Player } from '../../domain/types';
import {
  CARD_VALUES,
  cardSum,
  emptySideDetail,
  meldThreshold,
  sideBreakdown,
  sideLabel,
  validateCanastaHand,
  type CardKey,
} from '../../engine/canasta';
import { derivedCanasta, liveCanastaWp } from '../../analytics/prepare';
import { canUndo, finishGame, resumeFinished, setGameStatus, showReport, undo, updateGame, useStore } from '../../store/store';
import { addHand, canResume, editHand, removeHand } from '../../store/transitions';
import { GameDateSheet } from '../components/GameDate';
import { Page } from '../components/layout';
import { Crown } from '../components/art';
import { Avatar, Badge, Button, Card, cx, fmtDateTime, fmtInt, fmtSigned, IconButton, NumberField, Segmented, Sheet, signTone, Stepper, toast, Toggle } from '../components/ui';
import { IconCalc, IconCalendar, IconCheck, IconDots, IconFlag, IconPause, IconPlay, IconTrash, IconUndo } from '../components/icons';
import { LineChart } from '../charts/charts';
import { EloLiveCard } from '../charts/eloBeleg';
import { usePlayerMap, usePrepared } from '../hooks';
import { calm, Num, useFlip } from '../motion';
import { navigate } from '../nav';
import { haptic, useWakeLock, useWide } from '../platform';
import { CanastaTrack } from './canasta/Track';
import { CanastaWinProbCard } from './canasta/WinProbCard';

/* ------------------------------------------------------------ Draft */

type Mode = 'detail' | 'quick';
interface HandDraft {
  mode: Mode;
  detail: CanastaSideDetail[];
  quick: number[];
}

const emptyDraft = (S: number, mode: Mode = 'detail'): HandDraft => ({
  mode,
  detail: Array.from({ length: S }, emptySideDetail),
  quick: new Array<number>(S).fill(0),
});

const toHand = (d: HandDraft): CanastaHand =>
  d.mode === 'detail' ? { isDetailed: true, detail: d.detail.map((x) => ({ ...x })), quick: null } : { isDetailed: false, detail: null, quick: [...d.quick] };

function fromHand(h: CanastaHand, S: number): HandDraft {
  if (h.isDetailed && h.detail) return { mode: 'detail', detail: h.detail.map((x) => ({ ...x })), quick: new Array<number>(S).fill(0) };
  return { mode: 'quick', detail: Array.from({ length: S }, emptySideDetail), quick: Array.from({ length: S }, (_, i) => h.quick?.[i] ?? 0) };
}

function draftScores(d: HandDraft, cfg: CanastaConfig): number[] {
  return d.mode === 'detail' ? d.detail.map((x) => sideBreakdown(x, cfg).total) : d.quick.map((q) => (Number.isFinite(q) ? q : 0));
}

/* ---------------------------------------------------- Kartenrechner */

function CardCalculator({ open, title, onClose, onApply }: { open: boolean; title: string; onClose: () => void; onApply: (v: number) => void }) {
  const [counts, setCounts] = useState<Partial<Record<CardKey, number>>>({});
  const total = cardSum(counts);
  const close = () => {
    setCounts({});
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title={`Schnell-Kartenrechner · ${title}`}
      footer={
        <>
          <Button variant="ghost" onClick={() => setCounts({})}>
            Zurücksetzen
          </Button>
          <Button
            variant="canasta"
            icon={<IconCheck size={18} />}
            onClick={() => {
              onApply(total);
              haptic('success');
              close();
            }}
          >
            Übernehmen · {fmtInt(total)}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex items-baseline justify-between well px-4 py-3">
        <span className="text-sm text-muted">Summe</span>
        <Num value={total} format={fmtInt} className="num text-[32px] leading-none text-ink" />
      </div>
      <div className="flex flex-col gap-2">
        {CARD_VALUES.map((c) => (
          <Stepper
            key={c.key}
            label={
              <span>
                <span className="font-semibold text-ink">{c.label}</span> <span className="text-dim">· {c.value} Pkt.</span>
                {(counts[c.key] ?? 0) > 0 && <span className="ml-2 text-xs text-muted tnum">= {fmtInt((counts[c.key] ?? 0) * c.value)}</span>}
              </span>
            }
            value={counts[c.key] ?? 0}
            min={0}
            max={60}
            onChange={(v) => setCounts((s) => ({ ...s, [c.key]: v }))}
          />
        ))}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------ Hand-Editor */

function Chip({ label, value }: { label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/7 px-2.5 py-1 text-xs text-muted">
      {label}
      <span className={cx('font-semibold tnum', signTone(value))}>{fmtSigned(value)}</span>
    </span>
  );
}

/** Köpfe einer Partei, leicht überlappend */
function Heads({ ids, players, size }: { ids: readonly string[]; players: Map<string, Player>; size: number }) {
  return (
    <span className="flex shrink-0">
      {ids.map((id, j) => (
        <span key={id} className="rounded-full shadow-[0_0_0_2px_#0b1a20]" style={{ marginLeft: j ? -size * 0.36 : 0 }}>
          <Avatar player={players.get(id)} size={size} solid />
        </span>
      ))}
    </span>
  );
}

function SideDetailEditor({
  cfg,
  d,
  ids,
  players,
  label,
  color,
  threshold,
  onChange,
  onOut,
  onCalc,
}: {
  cfg: CanastaConfig;
  d: CanastaSideDetail;
  ids: readonly string[];
  players: Map<string, Player>;
  label: string;
  color: string;
  threshold: number;
  onChange: (patch: Partial<CanastaSideDetail>) => void;
  onOut: (out: GoOut) => void;
  onCalc: (field: 'table' | 'hand') => void;
}) {
  const b = sideBreakdown(d, cfg);
  const bonus = b.pure + b.mixed + b.wild + b.redThrees + b.goOut;
  const off = !d.melded;
  return (
    <div className="overflow-hidden rounded-2xl bg-black/20 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.08)]">
      <div className="flex min-h-14 items-center gap-2.5 px-3 py-2" style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${color} 42%, transparent), color-mix(in oklab, ${color} 8%, transparent))` }}>
        <Heads ids={ids} players={players} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-tight font-bold">{label}</span>
          <span className="block text-2xs text-ink/75 tnum">Erstmeldung ab {threshold}</span>
        </span>
        <Num value={b.total} format={fmtSigned} className={cx('num text-[26px] leading-none', b.total === 0 ? 'text-muted' : 'text-ink')} />
      </div>
      <div className="flex flex-col gap-3 p-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted">Ausgemacht</span>
          <Segmented<GoOut>
            className="w-full [&>button]:flex-1"
            value={d.out}
            onChange={onOut}
            options={[
              { value: 'none', label: 'Nein' },
              { value: 'regular', label: `Regulär +${cfg.bonuses.goOut}`, disabled: off },
              { value: 'concealed', label: `Verdeckt +${cfg.bonuses.goOutConcealed}`, disabled: off },
            ]}
          />
        </div>
        <div className={cx('grid grid-cols-1 gap-2 sm:grid-cols-2', off && 'pointer-events-none opacity-35')} aria-disabled={off}>
          <Stepper label={`Reine (${cfg.bonuses.pure})`} value={d.pure} min={0} max={15} onChange={(v) => onChange({ pure: v })} compact />
          <Stepper label={`Gemischte (${cfg.bonuses.mixed})`} value={d.mixed} min={0} max={15} onChange={(v) => onChange({ mixed: v })} compact />
          {cfg.wildCanastas && <Stepper label={`Wild (${cfg.bonuses.wild})`} value={d.wild} min={0} max={6} onChange={(v) => onChange({ wild: v })} compact />}
        </div>
        <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2">
          <Stepper label={`Rote Dreien${d.redThrees === 4 ? ` (alle: ${d.melded ? '+' : '−'}${cfg.bonuses.allRedThrees})` : ''}`} value={d.redThrees} min={0} max={4} onChange={(v) => onChange({ redThrees: v })} tone={off && d.redThrees > 0 ? 'text-neg' : undefined} compact />
          <Toggle
            checked={off}
            onChange={(v) =>
              onChange(v ? { melded: false, out: 'none', pure: 0, mixed: 0, wild: 0, table: 0 } : { melded: true })
            }
            label="Ohne Auslage"
            hint="Rote Dreien zählen negativ"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className={cx('flex items-end gap-1.5', off && 'pointer-events-none opacity-35')}>
            <NumberField className="flex-1" label="Tisch-Kartenpunkte" value={d.table} min={0} max={5000} step={5} onChange={(v) => onChange({ table: v })} />
            <IconButton label="Kartenrechner Tisch" onClick={() => onCalc('table')}>
              <IconCalc />
            </IconButton>
          </div>
          <div className="flex items-end gap-1.5">
            <NumberField className="flex-1" label="Hand-Abzug" value={d.hand} min={0} max={5000} step={5} onChange={(v) => onChange({ hand: v })} />
            <IconButton label="Kartenrechner Hand" onClick={() => onCalc('hand')}>
              <IconCalc />
            </IconButton>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip label="Boni" value={bonus} />
          <Chip label="Tisch" value={b.table} />
          <Chip label="Hand" value={b.hand} />
        </div>
      </div>
    </div>
  );
}

function HandEditor({
  cfg,
  draft,
  setDraft,
  labels,
  colors,
  thresholds,
}: {
  cfg: CanastaConfig;
  draft: HandDraft;
  setDraft: (d: HandDraft) => void;
  labels: string[];
  colors: string[];
  thresholds: number[];
}) {
  const players = usePlayerMap();
  const [calc, setCalc] = useState<{ side: number; field: 'table' | 'hand' } | null>(null);
  const patchSide = (i: number, patch: Partial<CanastaSideDetail>) => setDraft({ ...draft, detail: draft.detail.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const setOut = (i: number, out: GoOut) =>
    setDraft({
      ...draft,
      detail: draft.detail.map((x, j) => (j === i ? { ...x, out, hand: out !== 'none' ? 0 : x.hand } : out !== 'none' ? { ...x, out: 'none' } : x)),
    });
  const validation = validateCanastaHand(toHand(draft), cfg);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Segmented<Mode>
          value={draft.mode}
          onChange={(mode) => setDraft({ ...draft, mode })}
          options={[
            { value: 'detail', label: 'Detail' },
            { value: 'quick', label: 'Quick' },
          ]}
        />
        <span className="min-w-0 flex-1 text-xs leading-snug text-muted">
          {draft.mode === 'detail' ? 'Boni + Tisch − Hand, mit genauer Auswertung' : 'Nur Endpunkte, ohne genaue Auswertung'}
        </span>
      </div>
      {draft.mode === 'detail' ? (
        draft.detail.map((d, i) => (
          <SideDetailEditor
            key={i}
            cfg={cfg}
            d={d}
            ids={cfg.sides[i] ?? []}
            players={players}
            label={labels[i] ?? `Partei ${i + 1}`}
            color={colors[i] ?? '#94A3B8'}
            threshold={thresholds[i] ?? 50}
            onChange={(p) => patchSide(i, p)}
            onOut={(o) => setOut(i, o)}
            onCalc={(field) => setCalc({ side: i, field })}
          />
        ))
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {draft.quick.map((q, i) => (
            <div key={i} className="rounded-2xl p-3 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.08)]" style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${colors[i] ?? '#94A3B8'} 30%, transparent), rgb(0 0 0 / 0.2) 70%)` }}>
              <div className="mb-2.5 flex items-center gap-2.5">
                <Heads ids={cfg.sides[i] ?? []} players={players} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm leading-tight font-bold">{labels[i]}</span>
                  <span className="block text-2xs text-ink/75 tnum">Erstmeldung ab {thresholds[i]}</span>
                </span>
              </div>
              <NumberField label="Rundenpunkte" value={q} allowNegative step={5} min={-20000} max={20000} onChange={(v) => setDraft({ ...draft, quick: draft.quick.map((x, j) => (j === i ? v : x)) })} />
            </div>
          ))}
        </div>
      )}
      {(validation.errors.length > 0 || validation.warnings.length > 0) && (
        <div className="flex flex-col gap-1.5">
          {validation.errors.map((e) => (
            <div key={e} className="rounded-xl bg-neg/12 px-3 py-2 text-sm text-neg">
              {e}
            </div>
          ))}
          {validation.warnings.map((w) => (
            <div key={w} className="rounded-xl bg-warn/12 px-3 py-2 text-sm text-warn">
              {w}
            </div>
          ))}
        </div>
      )}
      <CardCalculator
        open={calc !== null}
        title={calc ? `${labels[calc.side]} · ${calc.field === 'table' ? 'Tisch' : 'Hand'}` : ''}
        onClose={() => setCalc(null)}
        onApply={(v) => calc && patchSide(calc.side, { [calc.field]: v })}
      />
    </div>
  );
}

/* ------------------------------------------------------ Edit-Sheet */

function EditHandSheet({
  game,
  index,
  onClose,
  labels,
  colors,
}: {
  game: CanastaGame;
  index: number;
  onClose: () => void;
  labels: string[];
  colors: string[];
}) {
  const cfg = game.config;
  const S = cfg.sides.length;
  const hand = game.hands[index];
  const [draft, setDraft] = useState<HandDraft>(() => (hand ? fromHand(hand, S) : emptyDraft(S)));
  const d = derivedCanasta(game);
  const before = d.hands[index]?.before ?? new Array<number>(S).fill(0);
  const isLast = index === game.hands.length - 1;
  const save = () => {
    const h = toHand(draft);
    const v = validateCanastaHand(h, cfg);
    if (!v.ok) {
      haptic('error');
      toast(v.errors[0] ?? 'Ungültige Eingabe', 'neg');
      return;
    }
    const next = updateGame<CanastaGame>(game.id, (g) => editHand(g, index, h));
    haptic('success');
    toast(`Hand ${index + 1} korrigiert – alle Folgewerte neu berechnet`, 'pos');
    if (next && next.status !== 'finished' && derivedCanasta(next).targetReached) finishGame(game.id);
    onClose();
  };
  const del = () => {
    updateGame<CanastaGame>(game.id, (g) => removeHand(g, index));
    haptic('tap');
    toast(game.status === 'finished' ? `Hand ${index + 1} gelöscht, die Partie läuft weiter` : `Hand ${index + 1} gelöscht`);
    onClose();
  };
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={`Hand ${index + 1} bearbeiten`}
      footer={
        <>
          {isLast && (
            <Button variant="danger" icon={<IconTrash size={18} />} onClick={del}>
              Letzte Hand löschen
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="canasta" icon={<IconCheck size={18} />} onClick={save}>
            Speichern
          </Button>
        </>
      }
    >
      <HandEditor cfg={cfg} draft={draft} setDraft={setDraft} labels={labels} colors={colors} thresholds={before.map(meldThreshold)} />
    </Sheet>
  );
}

/* ------------------------------------------------------ Hauptscreen */

export function CanastaLive({ game }: { game: CanastaGame }) {
  return <CanastaLiveInner key={game.id} game={game} />;
}

function CanastaLiveInner({ game }: { game: CanastaGame }) {
  const settings = useStore((s) => s.settings);
  const players = usePlayerMap();
  const wide = useWide();
  const finished = game.status === 'finished';
  const paused = game.status === 'paused';
  const waiting = useStore((s) => s.kickoff?.id === game.id && !s.kickoff.out);
  const wl = useWakeLock(settings.wakeLock && !finished);
  const cfg = game.config;
  const S = cfg.sides.length;
  const nameOf = (id: string) => players.get(id)?.name ?? '?';
  const labels = cfg.sides.map((_, i) => sideLabel(cfg, i, nameOf));
  const shorts = cfg.sides.map((side) => side.map((p) => players.get(p)?.initials ?? '?').join('/'));
  const colors = cfg.sides.map((side) => players.get(side[0] ?? '')?.color ?? '#94A3B8');
  const d = useMemo(() => derivedCanasta(game), [game]);
  const [draft, setDraft] = useState<HandDraft>(() => emptyDraft(S));
  const [tab, setTab] = useState<'input' | 'table' | 'history'>('input');
  const [menu, setMenu] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const H = game.hands.length;
  const thresholds = d.totals.map(meldThreshold);
  const leader = Math.max(...d.totals);
  const preview = draftScores(draft, cfg);
  const validation = validateCanastaHand(toHand(draft), cfg);
  const undoable = canUndo(game.id);
  const prep = usePrepared();
  const wpAll = useMemo(() => liveCanastaWp(game, prep.canWp), [game, prep.canWp]);
  const wpNow = wpAll[wpAll.length - 1] ?? [];
  const places = competitionPlaces(d.totals);
  const ranking = cfg.sides.map((_, i) => i).sort((a, b) => (d.ranks[a] ?? 0) - (d.ranks[b] ?? 0));
  const board = useFlip<HTMLDivElement>(ranking.join());
  const top = useRef<HTMLDivElement>(null);

  const commit = () => {
    if (finished) return;
    const hand = toHand(draft);
    const v = validateCanastaHand(hand, cfg);
    if (!v.ok) {
      haptic('error');
      toast(v.errors[0] ?? 'Ungültige Eingabe', 'neg');
      return;
    }
    let done = false;
    const next = updateGame<CanastaGame>(game.id, (g) => {
      const r = addHand(g, hand);
      done = r.finished;
      return r.game;
    });
    setDraft(emptyDraft(S, draft.mode));
    haptic('success');
    if (done) finishGame(game.id);
    else {
      // Zurück zur Rennbahn, damit der neue Stand zu sehen ist
      top.current?.closest('.scroll-y')?.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
      const after = next ? derivedCanasta(next).totals.map(meldThreshold) : thresholds;
      const jumped = after.flatMap((t, i) => (t !== thresholds[i] ? [`${shorts[i]} braucht jetzt ${t}`] : []));
      toast(`Hand ${H + 1} gespeichert${jumped.length ? ` · Erstmeldung: ${jumped.join(', ')}` : ''}`, 'pos');
    }
  };

  const doUndo = () => {
    if (undo(game.id)) {
      haptic('tap');
      toast('Letzte Aktion rückgängig gemacht');
    }
  };

  /* ---------------- Bausteine */

  const track = (
    <div ref={top}>
    <CanastaTrack
      key={waiting ? 'warten' : 'bahn'}
      hold={waiting}
      gameId={game.id}
      hands={H}
      sides={cfg.sides}
      labels={labels}
      colors={colors}
      totals={d.totals}
      target={cfg.target}
      preview={finished ? null : preview}
      players={players}
      wp={wpNow}
      lastScores={d.hands[H - 1]?.scores ?? null}
    />
    </div>
  );

  const statusBanner = (finished || paused) && (
    <div className={cx('flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3', finished ? 'bg-pos/12' : 'bg-warn/12')}>
      <span className={cx('min-w-0 flex-1 basis-40 text-sm font-semibold', finished ? 'text-pos' : 'text-warn')}>
        {finished ? `Partie beendet${game.endedEarly ? ' (manuell)' : ''}. Hände lassen sich weiter korrigieren.` : 'Partie pausiert'}
      </span>
      {finished ? (
        <>
          {canResume(game) && (
            <Button
              size="sm"
              icon={<IconPlay size={16} />}
              onClick={() => {
                resumeFinished(game.id);
                toast('Die Partie läuft weiter und zählt erst nach ihrem Ende wieder');
              }}
            >
              Weiterspielen
            </Button>
          )}
          <Button size="sm" variant="success" onClick={() => showReport(game.id)}>
            Report-Card
          </Button>
        </>
      ) : (
        <Button size="sm" variant="canasta" icon={<IconPlay size={16} />} onClick={() => setGameStatus(game.id, 'active')}>
          Fortsetzen
        </Button>
      )}
    </div>
  );

  const editor = !finished && (
    <Card title={`Hand ${H + 1} erfassen`} subtitle={`${cfg.target ? `Ziel ${fmtInt(cfg.target)}` : 'Open End'}${game.playedAt !== undefined ? ` · gespielt ${fmtDateTime(game.playedAt)}` : ''}`} accent="can" bodyClass="p-3">
      <HandEditor cfg={cfg} draft={draft} setDraft={setDraft} labels={labels} colors={colors} thresholds={thresholds} />
    </Card>
  );

  const scoreboard = (
    <Card title="Live-Scoreboard" info="canastaScoring" bodyClass="p-0">
      <div ref={board} className="flex flex-col gap-1 p-2.5">
        {ranking.map((i) => {
          const tot = d.totals[i] ?? 0;
          const last = d.hands[H - 1]?.scores[i];
          const first = H > 0 && places[i] === 1;
          const reach = leader > 0 ? Math.max(0, tot) / leader : 0;
          return (
            <div key={i} data-flip={String(i)} className="relative isolate flex min-h-16 items-center gap-2.5 overflow-hidden rounded-2xl px-2">
              <span
                className="absolute inset-0 -z-10 origin-left rounded-2xl transition-transform duration-900 ease-soft"
                style={{ background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${colors[i]} ${first ? 36 : 22}%, transparent))`, transform: `scaleX(${Math.max(0.02, reach).toFixed(3)})` }}
                aria-hidden="true"
              />
              <span className="flex w-7 shrink-0 justify-center">{first ? <Crown size={26} /> : <span className="num text-sm text-muted">{H > 0 ? places[i] : '–'}</span>}</span>
              <Heads ids={cfg.sides[i] ?? []} players={players} size={34} />
              <span className="min-w-0 flex-1">
                <span className={cx('block truncate text-[15px]', first ? 'font-bold' : 'font-medium')}>{labels[i]}</span>
                {last !== undefined && (
                  <span className="block truncate text-2xs text-muted">
                    letzte Hand <span className={cx('font-semibold tnum', signTone(last))}>{fmtSigned(last)}</span>
                  </span>
                )}
              </span>
              <span className="text-right">
                <Num value={tot} format={fmtInt} className="num block text-[22px] leading-tight" />
                <span className={cx('block text-xs tnum', first ? 'font-semibold text-pos' : 'text-muted')}>{H === 0 ? 'Start' : tot === leader ? 'Führung' : `−${fmtInt(leader - tot)}`}</span>
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );

  const chart = (
    <Card title="Punkteverlauf" subtitle={`${H} ${H === 1 ? 'Hand' : 'Hände'}`}>
      {H === 0 ? (
        <p className="py-8 text-center text-sm text-dim">Noch keine Hand gespielt</p>
      ) : (
        <LineChart
          ariaLabel="Kumulierter Punkteverlauf je Partei"
          series={cfg.sides.map((_, i) => ({ id: String(i), label: labels[i] ?? '', short: shorts[i], color: colors[i] ?? '#94A3B8', values: d.series[i] ?? [] }))}
          xLabel={(i) => (i === 0 ? 'Start' : `H${i}`)}
          tipTitle={(i) => (i === 0 ? 'Start' : `Nach Hand ${i}`)}
          refLines={cfg.target ? [{ y: cfg.target, label: `Ziel ${fmtInt(cfg.target)}`, color: 'var(--color-can)' }] : []}
          height={wide ? 240 : 210}
        />
      )}
    </Card>
  );

  const winProb = <CanastaWinProbCard game={game} labels={labels} shorts={shorts} colors={colors} height={wide ? 190 : 170} />;

  const eloLive = !finished && H > 0 ? <EloLiveCard game={game} totals={d.totals} played={H} /> : null;

  const history = (
    <Card title="Hände" subtitle="Tippen zum Korrigieren" bodyClass="p-0">
      {H === 0 ? (
        <p className="py-6 text-center text-sm text-dim">Noch keine Hände</p>
      ) : (
        <div className="divide-y divide-line/70">
          {[...d.hands].reverse().map((h) => (
            <button key={h.h} type="button" onClick={() => setEditIdx(h.h)} className="press flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-raised/50">
              <span className="w-14 shrink-0">
                <span className="block text-sm font-semibold text-ink">Hand {h.h + 1}</span>
                <Badge tone={h.isDetailed ? 'can' : 'muted'}>{h.isDetailed ? 'Detail' : 'Quick'}</Badge>
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap justify-end gap-x-4 gap-y-1">
                {h.scores.map((sc, i) => (
                  <span key={i} className="flex items-center gap-1.5 text-sm">
                    <span className="h-2 w-2 rounded-full" style={{ background: colors[i] }} />
                    <span className="text-xs text-muted">{shorts[i]}</span>
                    {h.outSide === i && <Badge tone="pos">{h.outType === 'concealed' ? 'verdeckt' : 'aus'}</Badge>}
                    <span className={cx('min-w-12 text-right font-semibold tnum', signTone(sc))}>{fmtSigned(sc)}</span>
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );

  const commitBar = !finished && (
    <div className="glass safe-bottom relative z-10 shrink-0 rounded-t-3xl px-3 pt-3.5 pb-3">
      <div className="mb-2.5 flex flex-wrap gap-x-4 gap-y-0.5 px-1 text-xs text-muted">
        {preview.map((p, i) => (
          <span key={i} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: colors[i] }} />
            {shorts[i]} <span className={cx('font-semibold tnum', signTone(p))}>{fmtSigned(p)}</span>
            <span className="tnum">
              → <Num value={(d.totals[i] ?? 0) + p} format={fmtInt} className="font-semibold text-ink" />
            </span>
          </span>
        ))}
      </div>
      <Button variant="canasta" size="lg" block className="go min-h-14" disabled={!validation.ok || paused} icon={<IconCheck />} onClick={commit}>
        Hand {H + 1} speichern
      </Button>
    </div>
  );

  const headerActions = (
    <>
      {wl === 'active' && (
        <Badge tone="pos" className="hidden sm:inline-flex">
          Display an
        </Badge>
      )}
      <IconButton label="Rückgängig" onClick={doUndo} disabled={!undoable}>
        <IconUndo />
      </IconButton>
      {!finished && !paused && (
        <IconButton
          label="Pausieren"
          onClick={() => {
            setGameStatus(game.id, 'paused');
            navigate({ name: 'home' });
          }}
        >
          <IconPause />
        </IconButton>
      )}
      <IconButton label="Menü" onClick={() => setMenu(true)}>
        <IconDots />
      </IconButton>
    </>
  );

  const modeLabel = cfg.mode === 'teams' ? cfg.sides.map((s) => s.length).join('v') : `${S} Einzel`;
  const subtitle = `Hand ${finished ? H : H + 1} · Ziel ${cfg.target ? fmtInt(cfg.target) : 'Open End'} · ${modeLabel}${wl === 'active' ? ' · Display bleibt an' : ''}`;

  return (
    <Page title="Canasta" subtitle={subtitle} accent="can" back={() => navigate({ name: 'home' })} actions={headerActions} noScroll>
      {wide ? (
        <div className="grid h-full min-h-0 grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col shadow-[inset_-1px_0_0_0_var(--color-line)]">
            <div className="scroll-y flex min-h-0 flex-1 flex-col gap-3 p-4">
              {statusBanner}
              {track}
              {editor}
              {history}
            </div>
            {commitBar}
          </div>
          <div className="scroll-y flex min-h-0 flex-col gap-3 p-4">
            {scoreboard}
            {winProb}
            {eloLive}
            {chart}
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="shrink-0 px-3 pt-2 safe-x">
            <Segmented
              className="w-full [&>button]:flex-1"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'input', label: 'Eingabe' },
                { value: 'table', label: 'Tabelle' },
                { value: 'history', label: 'Verlauf' },
              ]}
            />
          </div>
          <div className="scroll-y flex min-h-0 flex-1 flex-col gap-3 p-3 safe-x">
            {statusBanner}
            {tab === 'input' && (
              <>
                {track}
                {editor}
                {finished && scoreboard}
              </>
            )}
            {tab === 'table' && (
              <>
                {scoreboard}
                {winProb}
                {eloLive}
              </>
            )}
            {tab === 'history' && (
              <>
                {chart}
                {history}
              </>
            )}
          </div>
          {tab === 'input' && commitBar}
        </div>
      )}

      {dateOpen && <GameDateSheet game={game} onClose={() => setDateOpen(false)} />}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Partie">
        <div className="flex flex-col gap-2">
          {finished ? (
            <Button
              block
              variant="success"
              onClick={() => {
                setMenu(false);
                showReport(game.id);
              }}
            >
              Report-Card anzeigen
            </Button>
          ) : (
            <Button
              block
              variant="danger"
              icon={<IconFlag size={18} />}
              onClick={() => {
                setMenu(false);
                setConfirmEnd(true);
              }}
            >
              Partie beenden
            </Button>
          )}
          {paused && (
            <Button
              block
              variant="canasta"
              icon={<IconPlay size={18} />}
              onClick={() => {
                setGameStatus(game.id, 'active');
                setMenu(false);
              }}
            >
              Fortsetzen
            </Button>
          )}
          <Button
            block
            icon={<IconCalendar size={18} />}
            onClick={() => {
              setMenu(false);
              setDateOpen(true);
            }}
          >
            Datum ändern
          </Button>
          <Button
            block
            variant="ghost"
            onClick={() => {
              setMenu(false);
              navigate({ name: 'game', id: game.id });
            }}
          >
            Partie-Details
          </Button>
          <p className="mt-2 text-xs text-dim">
            {cfg.target === null
              ? 'Open End: Die Partie endet nur durch manuelles Beenden.'
              : `Die Partie endet automatisch, sobald eine Partei ${fmtInt(cfg.target)} Punkte erreicht.`}
          </p>
        </div>
      </Sheet>

      <Sheet
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title="Partie jetzt beenden?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmEnd(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              icon={<IconFlag size={18} />}
              disabled={H === 0}
              onClick={() => {
                setConfirmEnd(false);
                haptic('success');
                finishGame(game.id, cfg.target !== null);
              }}
            >
              Beenden & werten
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {H === 0
            ? 'Es wurde noch keine Hand gespielt – eine leere Partie kann nicht gewertet werden.'
            : `Der aktuelle Stand nach ${H} ${H === 1 ? 'Hand' : 'Händen'} wird als Endstand gewertet (Elo, Statistiken, Report-Card).`}
        </p>
        <ExtraStandings labels={labels} colors={colors} totals={d.totals} />
      </Sheet>

      {editIdx !== null && game.hands[editIdx] && <EditHandSheet game={game} index={editIdx} onClose={() => setEditIdx(null)} labels={labels} colors={colors} />}
    </Page>
  );
}

function ExtraStandings({ labels, colors, totals }: { labels: string[]; colors: string[]; totals: number[] }): ReactNode {
  return (
    <div className="mt-3 flex flex-col gap-1">
      {totals
        .map((t, i) => ({ t, i }))
        .sort((a, b) => b.t - a.t)
        .map(({ t, i }) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: colors[i] }} />
            <span className="min-w-0 flex-1 truncate text-muted">{labels[i]}</span>
            <span className="font-semibold tnum text-ink">{fmtInt(t)}</span>
          </div>
        ))}
    </div>
  );
}
