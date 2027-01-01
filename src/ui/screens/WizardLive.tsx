import { useEffect, useMemo, useRef, useState } from 'react';
import { count } from '../../analytics/format';
import { derivedWizard, liveWizardWp, liveWizardWpNow } from '../../analytics/prepare';
import { GAME_PHASES, gamePhaseOf, PHASE_MIN_ROUNDS, PHASE_NAME } from '../../analytics/wizardPhases';
import type { WizardGame } from '../../domain/types';
import { assignRestToLast, bidOrder, cardsInRound, draftClosed, emptyDraft, forbiddenForSeat, lockActive, nextBidder, wizardScore } from '../../engine/wizard';
import { canUndo, finishGame, resumeFinished, setGameStatus, setStirnrunde, showReport, undo, updateGame, useStore } from '../../store/store';
import {
  allHit,
  appendRound,
  bidNext,
  canCommit,
  canResume,
  commitRound,
  currentDealer,
  reopenLastRound,
  restToLast,
  setBid,
  setCloud,
  setTricks,
  setTrump,
  toPhase,
} from '../../store/transitions';
import { LIGHTS, pulse } from '../ambient';
import { WinProbBar } from '../charts/charts';
import { GameDateSheet } from '../components/GameDate';
import { Page } from '../components/layout';
import { Avatar, Badge, Button, Card, cx, fmtDateTime, fmtInt, IconButton, InfoTip, Segmented, Sheet, toast, Toggle } from '../components/ui';
import { IconCalendar, IconCheck, IconDots, IconFlag, IconLock, IconPause, IconPencil, IconPlay, IconTrophy, IconUndo } from '../components/icons';
import { usePlayerMap, usePrepared } from '../hooks';
import { navigate } from '../nav';
import { Confetti } from '../confetti';
import { throwTo } from '../fly';
import { Num } from '../motion';
import { haptic, useKeepVisible, useWakeLock, useWide } from '../platform';
import { BidSub, NumberPad, SeatRow, TrickPanel, TrickPips, TrickStepper, TrumpPicker } from './wizard/parts';
import { FELT, RoundRibbon, WizardTable } from './wizard/Table';
import { RoundEditor } from './wizard/RoundEditor';
import { emptySheet, SheetPad, SheetRows, sheetToRound, type SheetState } from './wizard/SheetEntry';
import { WizardTelemetry } from './wizard/Telemetry';

/** Early-, Mid- und Lategame im Rundenband */
const PHASE_TONE = ['#b7b3ff', '#7c6cff', '#c04bff'];

/* ------------------------------------------------------------ Screen */

export function WizardLive({ game }: { game: WizardGame }) {
  const players = usePlayerMap();
  const settings = useStore((s) => s.settings);
  const wide = useWide();
  const finished = game.status === 'finished';
  const paused = game.status === 'paused';
  const wake = useWakeLock(settings.wakeLock && !finished && !paused);
  const [tab, setTab] = useState<'input' | 'table' | 'chart'>('input');
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  /** Runde, in der alle getroffen haben: kleiner Konfettiregen */
  const [party, setParty] = useState<number | null>(null);
  const n = game.seats.length;
  const r = game.rounds.length;
  const k = cardsInRound(r);
  const dealer = currentDealer(game);
  const draft = game.draft ?? emptyDraft(n);
  const order = bidOrder(n, dealer);
  const next = nextBidder(draft, n, dealer);
  const bidsSum = draft.bids.reduce<number>((a, b) => a + (b ?? 0), 0);
  const bidsDone = draft.bids.every((b) => b !== null);
  const tricksSum = draft.tricks.reduce<number>((a, b) => a + (b ?? 0), 0);
  const rest = k - tricksSum;
  const restTarget = draft.phase === 'tricks' ? assignRestToLast(draft, n, dealer, k) : null;
  const missingTricks = draft.tricks.flatMap((t, i) => (t === null ? [i] : []));
  const restSeat = missingTricks.length === 1 ? missingTricks[0]! : order[n - 1]!;
  const commit = canCommit({ ...game, draft });
  // Hinter dem Einmarsch hält der Tisch nur seinen Platz frei. Öffnen sich die Bahnen, wird ausgeteilt
  const waiting = useStore((x) => x.kickoff?.id === game.id && !x.kickoff.out);
  const pname = (s: number) => players.get(game.seats[s]!)?.name ?? '?';
  useEffect(() => setSel(null), [r, draft.phase]);

  // Eingabe vom Zettel: gehört zu genau einer Runde, eine neue Runde beginnt leer
  const sheetMode = !!game.fromSheet && !finished;
  const [sheetAt, setSheetAt] = useState<{ r: number; st: SheetState } | null>(null);
  const sheet = sheetAt?.r === r && sheetAt.st.cells.length === n ? sheetAt.st : emptySheet(n);
  const sheetRd = sheetMode ? sheetToRound(sheet, k) : null;

  const upd = (fn: (g: WizardGame) => WizardGame) => updateGame<WizardGame>(game.id, fn);
  // Siegchance-Streifen in der Eingabe (Handy): reagiert schon auf die Ansagen der laufenden Runde
  const prep = usePrepared();
  const derived = derivedWizard(game);
  const liveNow = useMemo(() => liveWizardWpNow(game, prep.wizWp), [game, prep.wizWp]);
  const liveHist = useMemo(() => (r > 0 ? liveWizardWp(game, prep.wizWp) : []), [game, prep.wizWp, r]);
  const liveItems = game.seats.map((pid, s) => ({ id: pid, label: pname(s), short: players.get(pid)?.initials ?? '?', color: players.get(pid)?.color ?? '#64748B', p: liveNow.wp[s] ?? 0 }));

  const doCommit = () => {
    const res = commitRound({ ...game, draft });
    if (!res) {
      haptic('error');
      toast(commit.errors.join(' · ') || 'Runde unvollständig', 'neg');
      return;
    }
    const hits = res.game.rounds[r]!.bids.filter((b, s) => b === res.game.rounds[r]!.tricks[s]).length;
    updateGame<WizardGame>(game.id, () => res.game);
    haptic('success');
    if (res.finished) finishGame(game.id);
    else {
      toast(hits === n ? `Runde ${r + 1}: Alle haben getroffen` : `Runde ${r + 1}: ${hits}/${n} getroffen`, hits === n ? 'pos' : 'muted');
      if (hits === n) setParty(r + 1);
      setTab('input');
    }
  };

  const commitSheet = () => {
    if (!sheetRd) return;
    const res = appendRound(game, sheetRd);
    if ('errors' in res) {
      haptic('error');
      toast(res.errors.join(' · '), 'neg');
      return;
    }
    updateGame<WizardGame>(game.id, () => res.game);
    setSheetAt(null);
    haptic('success');
    if (res.finished) finishGame(game.id);
    else toast(`Runde ${r + 1} eingetragen`, 'pos');
  };

  /** Letzte Runde zurückholen; in der Zettel-Eingabe stehen Ansagen und Punkte dann wieder in den Feldern */
  const reopen = () => {
    const last = game.rounds[r - 1];
    if (!last) return;
    if (game.fromSheet)
      setSheetAt({ r: r - 1, st: { ...emptySheet(n), cells: last.bids.map((b, s) => ({ bid: b - (last.cloud?.[s] ?? 0), points: wizardScore(b, last.tricks[s]!) })) } });
    upd(reopenLastRound);
  };

  // Geber-Sperre: ab Runde 2 und nur solange die Ansage offen ist (danach ändert nur noch die Wolke)
  const lock = lockActive(game.config.noEvenBids, r);
  const closed = draftClosed(draft);
  const dealerForbidden = forbiddenForSeat(draft, dealer, n, dealer, k, lock);
  const dealerConflict = bidsDone && !closed && dealerForbidden !== null && draft.bids[dealer] === dealerForbidden;
  // Wer sagt an: angetippter Spieler, sonst der nächste offene. Ist die Geber-Ansage gesperrt, muss der Geber neu ansagen
  const selSeat = sel !== null && draft.bids[sel] !== undefined ? sel : (next ?? (dealerConflict ? dealer : null));
  const forbiddenSel = selSeat === null || closed ? null : forbiddenForSeat(draft, selSeat, n, dealer, k, lock);
  const pickBid = (v: number, key: HTMLElement) => {
    if (selSeat === null) return;
    // Der Jeton fliegt von der Taste zum Platz; eingetragen ist die Ansage sofort
    const from = key.getBoundingClientRect();
    const seat = selSeat;
    const color = players.get(game.seats[seat]!)?.color ?? '#7c6cff';
    requestAnimationFrame(() => {
      const chip = document.querySelector<HTMLElement>(`[data-chip="${seat}"]`);
      throwTo(from, chip, { land: () => pulse(chip, color, 0.5) });
    });
    if (sel !== null || next === null) {
      upd((g) => setBid(g, selSeat, v));
      setSel(null);
    } else upd((g) => bidNext(g, v));
  };

  // Stich-Modus: aufgeklapptes Panel (sel = −1 → bewusst zugeklappt, sonst erster Sitz ohne Stiche)
  const panelSeat = draft.phase === 'tricks' ? (sel === -1 ? null : sel !== null ? sel : (order.find((s) => draft.tricks[s] === null) ?? null)) : null;
  const list = useRef<HTMLDivElement>(null);
  const here = sheetMode ? JSON.stringify(sheet.sel ?? sheet.cells) : (panelSeat ?? selSeat);
  useKeepVisible(list, `${r}-${sheetMode ? 'sheet' : draft.phase}-${tab}`, here);
  const nextOpenSeat = (s: number) => order.find((x) => x !== s && draft.tricks[x] === null);
  const bombLabel = commit.ok && rest > 0 ? (rest === 1 ? ' · mit Bombe' : ` · ${rest} Stiche fehlen`) : '';

  const inputPanel = finished ? (
    <Card title="Partie beendet" accent="wiz">
      <p className="mb-3 text-sm leading-relaxed text-muted">
        {canResume(game) ? `Beendet nach ${r} von ${game.config.rounds} Runden.` : 'Alle Runden sind gespielt.'} Runden lassen sich weiterhin korrigieren, alle Statistiken werden sofort neu berechnet.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="wizard" icon={<IconTrophy size={18} />} onClick={() => showReport(game.id)}>
          Report-Card
        </Button>
        {canResume(game) && (
          <Button
            icon={<IconPlay size={18} />}
            onClick={() => {
              resumeFinished(game.id);
              toast('Die Partie läuft weiter und zählt erst nach ihrem Ende wieder');
            }}
          >
            Weiterspielen
          </Button>
        )}
        <Button onClick={() => navigate({ name: 'game', id: game.id })}>Partie-Details</Button>
      </div>
    </Card>
  ) : paused ? (
    <Card title="Pausiert">
      <Button variant="wizard" size="lg" block icon={<IconPlay />} onClick={() => setGameStatus(game.id, 'active')}>
        Fortsetzen
      </Button>
    </Card>
  ) : (
    <div className="flex flex-col gap-3">
      <div>
        <RoundRibbon played={r} total={game.config.rounds} colorOf={(i) => PHASE_TONE[GAME_PHASES.indexOf(gamePhaseOf(i, game.config.rounds))] ?? PHASE_TONE[1]!} label={`${r} von ${game.config.rounds} Runden gespielt`} />
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {game.config.rounds >= PHASE_MIN_ROUNDS && <Badge tone="wiz">{PHASE_NAME[gamePhaseOf(r, game.config.rounds)]}</Badge>}
          <Badge tone="muted">
            {k} {k === 1 ? 'Karte' : 'Karten'}
          </Badge>
          <Badge tone="muted">Geber: {pname(dealer)}</Badge>
          {game.config.blindFirstRound && r === 0 && <Badge tone="warn">Stirnrunde (verdeckt)</Badge>}
          {game.config.noEvenBids && <Badge tone={lock ? 'warn' : 'muted'}>{lock ? 'Darf nicht aufgehen' : 'Runde 1: darf aufgehen'}</Badge>}
          {sheetMode && game.playedAt !== undefined && <Badge tone="muted">gespielt {fmtDateTime(game.playedAt)}</Badge>}
          {!sheetMode && wide && wake === 'active' && <span className="ml-auto text-2xs text-dim">Display bleibt an</span>}
        </div>
      </div>
      {/* Beim Ansagen steht die Siegchance schon an jedem Platz des Tisches */}
      {!wide && r > 0 && !sheetMode && draft.phase === 'tricks' && (
        <button
          type="button"
          onClick={() => setTab('chart')}
          className="press card w-full rounded-2xl px-3.5 py-2.5 text-left"
          aria-label="Siegchance – Verlauf und Details"
        >
          <span className="mb-1.5 flex items-center justify-between text-2xs text-dim">
            <span>
              Siegchance
              {liveNow.withBids > 0 ? ` · inkl. ${liveNow.withBids} Ansage${liveNow.withBids === 1 ? '' : 'n'}` : ` · nach Runde ${r}`}
            </span>
            <span>Verlauf ›</span>
          </span>
          <WinProbBar items={liveItems} prev={liveNow.withBids > 0 ? liveHist[liveHist.length - 1] : liveHist[liveHist.length - 2]} />
        </button>
      )}
      {game.config.trackTrump && !sheetMode && (
        <TrumpPicker value={draft.trump} onChange={(t) => upd((g) => setTrump(g, t))} />
      )}
      {!sheetMode && (
        <Segmented
          className="w-full [&>button]:flex-1"
          value={draft.phase}
          onChange={(ph) => upd((g) => toPhase(g, ph))}
          options={[
            { value: 'bid', label: '1 · Ansagen' },
            { value: 'tricks', label: '2 · Stiche', disabled: !bidsDone || dealerConflict },
          ]}
        />
      )}
      {sheetMode ? (
        <SheetRows game={game} players={players} state={sheet} onChange={(st) => setSheetAt({ r, st })} />
      ) : draft.phase === 'bid' ? (
        <>
          <WizardTable
            key={`${r}${waiting}`}
            hold={waiting}
            gameId={game.id}
            r={r}
            k={k}
            seats={game.seats}
            players={players}
            bids={draft.bids}
            order={order}
            dealer={dealer}
            active={selSeat}
            onSeat={(s) => setSel(sel === s ? null : s)}
            totals={derived.totals}
            wp={liveNow.wp}
            wpBefore={liveNow.withBids > 0 ? (liveHist[liveHist.length - 1] ?? null) : null}
            lastPoints={derived.rounds[r - 1]?.points ?? null}
            trump={game.config.trackTrump ? draft.trump : null}
          />
          {dealerConflict && (
            <div className="rounded-xl bg-neg/12 p-3 text-sm text-neg">
              Die Ansage {dealerForbidden} von {pname(dealer)} ist jetzt gesperrt, die Summe wäre genau {k}. Bitte neu ansagen.
            </div>
          )}
        </>
      ) : (
        <>
          <div className="card flex min-h-18 items-center gap-3 rounded-2xl px-4 py-3">
            <span className="min-w-0">
              <span className="block text-xs whitespace-nowrap text-muted">{missingTricks.length === 0 && rest > 0 ? (rest === 1 ? 'Ohne Gewinner (Bombe)' : 'Fehlende Stiche') : 'Reststiche'}</span>
              <span className="flex items-baseline gap-2">
                <Num value={rest} format={fmtInt} className={cx('num text-[32px] leading-none', rest === 0 ? 'text-pos' : rest > 0 ? 'text-warn' : 'text-neg')} />
                <span className="text-xs whitespace-nowrap text-muted tnum">
                  Σ {tricksSum} / {k}
                </span>
              </span>
            </span>
            <TrickPips k={k} taken={tricksSum} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="success" icon={<IconCheck size={16} />} disabled={bidsSum !== k} onClick={() => upd(allHit)} title={bidsSum !== k ? 'Nur möglich, wenn Σ Ansagen = k' : undefined}>
              Alle getroffen
            </Button>
            <Button size="sm" disabled={!restTarget} onClick={() => upd(restToLast)} title={restTarget ? undefined : 'Erst die Stiche aller übrigen Spieler erfassen'}>
              Rest → {pname(restSeat)}
            </Button>
          </div>
          {missingTricks.length === 0 && rest > 1 ? (
            <p className="rounded-xl bg-warn/12 px-3 py-2 text-sm text-warn">Es fehlen {rest} Stiche. Eine Bombe erklärt nur einen – bitte noch einmal prüfen. Abschließen geht trotzdem.</p>
          ) : (
            <p className="px-1 text-xs text-muted">Spieler antippen: Stiche wählen, bei Wolke die Ansage ±1 korrigieren · Bombe: ein Stich darf fehlen</p>
          )}
          <div className="flex flex-col gap-1.5">
            {order.map((s) => (
              <div key={s} data-here={panelSeat === s ? '' : undefined} className="flex flex-col gap-1.5">
                <SeatRow
                  p={players.get(game.seats[s]!)}
                  active={s === panelSeat}
                  dealer={s === dealer}
                  onClick={() => setSel(panelSeat === s ? -1 : s)}
                  sub={<BidSub bid={draft.bids[s] ?? 0} cloud={draft.cloud?.[s] ?? 0} tricks={draft.tricks[s] ?? null} />}
                  right={<TrickStepper value={draft.tricks[s] ?? null} k={k} bid={draft.bids[s] ?? 0} onChange={(v) => upd((g) => setTricks(g, s, v))} />}
                />
                {panelSeat === s && (
                  <TrickPanel
                    name={pname(s)}
                    k={k}
                    bid={draft.bids[s] ?? 0}
                    cloud={draft.cloud?.[s] ?? 0}
                    tricks={draft.tricks[s] ?? null}
                    onTricks={(v) => {
                      upd((g) => setTricks(g, s, v));
                      // Treffer → weiter zum nächsten offenen Spieler; sonst offen lassen (evtl. Wolke)
                      setSel(v === (draft.bids[s] ?? 0) ? (nextOpenSeat(s) ?? -1) : s);
                    }}
                    onCloud={(d) => {
                      upd((g) => setCloud(g, s, d));
                      setSel(s);
                    }}
                    onNext={() => setSel(nextOpenSeat(s) ?? -1)}
                  />
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );

  // Eingabefeld am unteren Rand: Zahlen und Hauptknopf bleiben stehen, nur die Liste darüber scrollt
  const dock =
    finished || paused ? null : sheetMode ? (
      <SheetPad game={game} players={players} state={sheet} onChange={(st) => setSheetAt({ r, st })} onCommit={commitSheet} />
    ) : draft.phase === 'tricks' ? (
      <Button variant="wizard" size="lg" block className="go" disabled={!commit.ok} onClick={doCommit}>
        {commit.ok ? `Runde ${r + 1} abschließen${bombLabel}` : rest < 0 ? `${count(-rest, 'Stich', 'Stiche')} zu viel` : rest === 0 ? 'Eingaben unvollständig' : `Noch ${count(rest, 'Stich', 'Stiche')} zu verteilen`}
      </Button>
    ) : selSeat !== null ? (
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-sm">
          <Avatar key={selSeat} player={players.get(game.seats[selSeat]!)} size={26} solid className="pop-in" />
          <span className="text-muted">Ansage für</span>
          <span className="min-w-0 truncate text-base font-bold">{pname(selSeat)}</span>
          {forbiddenSel !== null && (
            <Badge tone="neg">
              <IconLock size={11} /> {forbiddenSel} gesperrt
            </Badge>
          )}
        </div>
        <NumberPad k={k} value={draft.bids[selSeat] ?? null} forbidden={forbiddenSel} onPick={pickBid} wide={wide} />
      </div>
    ) : (
      <Button variant="wizard" size="lg" block className="go" onClick={() => upd((g) => toPhase(g, 'tricks'))}>
        Weiter zu den Stichen
      </Button>
    );

  const inputArea = (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={list} className={cx('scroll-y min-h-0 flex-1', wide ? 'p-4' : 'p-3')}>
        {inputPanel}
      </div>
      {dock && (
        <div className="glass safe-bottom relative z-10 shrink-0 rounded-t-3xl">
          <div className={wide ? 'px-4 py-3.5' : 'p-3 pt-3.5'}>{dock}</div>
        </div>
      )}
    </div>
  );

  const actions = (
    <>
      <IconButton label="Rückgängig" disabled={!canUndo(game.id)} onClick={() => undo(game.id) && toast('Letzte Eingabe rückgängig')}>
        <IconUndo />
      </IconButton>
      {!finished && (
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
      <IconButton label="Mehr" onClick={() => setMenu(true)}>
        <IconDots />
      </IconButton>
    </>
  );

  const trump = !finished && !sheetMode && game.config.trackTrump ? draft.trump : null;
  const lights = trump ? LIGHTS.wizard.map((l, i) => (i === 0 ? { ...l, c: FELT[trump], o: 0.6 } : l)) : undefined;
  const step = finished ? 'Beendet' : `Runde ${r + 1}/${game.config.rounds}`;
  // Auf dem Handy ist neben den drei Knöpfen nur Platz für die Runde
  const title = wide ? `Wizard · ${step}` : step;
  return (
    <Page title={title} subtitle={game.seats.map((s) => players.get(s)?.name).join(' · ')} back={() => navigate({ name: 'home' })} actions={actions} accent="wiz" lights={lights} noScroll>
      {wide ? (
        <div className="grid h-full min-h-0 grid-cols-[minmax(380px,1fr)_minmax(0,1.15fr)] grid-rows-[minmax(0,1fr)]">
          <div className="min-h-0 border-r border-line">{inputArea}</div>
          <div className="scroll-y min-h-0 p-4 pb-10">
            <WizardTelemetry game={game} players={players} onEditRound={setEditIdx} />
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="shrink-0 px-3 pt-3">
            <Segmented
              className="w-full [&>button]:flex-1"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'input', label: 'Eingabe' },
                { value: 'table', label: 'Tabelle' },
                { value: 'chart', label: 'Verlauf' },
              ]}
            />
          </div>
          <div className="min-h-0 flex-1">
            {tab === 'input' ? (
              inputArea
            ) : (
              <div className="scroll-y h-full p-3 pb-6">
                <WizardTelemetry game={game} players={players} onEditRound={setEditIdx} compact part={tab === 'table' ? 'table' : 'charts'} />
              </div>
            )}
          </div>
        </div>
      )}
      {party !== null && <Confetti key={party} kind="rain" colors={game.seats.map((id) => players.get(id)?.color ?? '#7c6cff')} />}
      {dateOpen && <GameDateSheet game={game} onClose={() => setDateOpen(false)} />}
      {editIdx !== null && <RoundEditor game={game} index={editIdx} players={players} onClose={() => setEditIdx(null)} />}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Partie">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 well p-3 text-sm text-muted">
            Regeln: {game.config.rounds} Runden · {game.config.noEvenBids ? 'Stiche dürfen nicht aufgehen (ab Runde 2)' : 'freie Ansage'}
            {game.config.trackTrump ? ' · Trumpf-Tracking' : ''}
            <InfoTip k="wizardRules" />
          </div>
          <Toggle checked={game.config.blindFirstRound} onChange={(v) => setStirnrunde([game.id], v)} label="Runde 1 verdeckt (Stirnrunde)" hint="Karte an der Stirn: Alle sehen sie, nur du nicht" />
          {!finished && (
            <Button
              icon={<IconPencil size={18} />}
              onClick={() => {
                updateGame<WizardGame>(game.id, (g) => ({ ...g, fromSheet: g.fromSheet ? undefined : true, updatedAt: Date.now() }), { undo: false });
                setMenu(false);
                setTab('input');
              }}
            >
              {sheetMode ? 'Zur normalen Eingabe wechseln' : 'Runden vom Zettel eintragen'}
            </Button>
          )}
          <Button
            icon={<IconCalendar size={18} />}
            onClick={() => {
              setMenu(false);
              setDateOpen(true);
            }}
          >
            Datum ändern
          </Button>
          {r > 0 && (
            <Button
              icon={<IconUndo size={18} />}
              onClick={() => {
                reopen();
                setMenu(false);
                toast(`Runde ${r} wieder geöffnet`);
              }}
            >
              Letzte Runde wieder öffnen
            </Button>
          )}
          {!finished && r > 0 && (
            <Button
              variant="danger"
              icon={<IconFlag size={18} />}
              onClick={() => {
                setMenu(false);
                finishGame(game.id, true);
              }}
            >
              Partie vorzeitig beenden (nach {count(r, 'Runde', 'Runden')})
            </Button>
          )}
          {finished && (
            <Button variant="wizard" icon={<IconTrophy size={18} />} onClick={() => { setMenu(false); showReport(game.id); }}>
              Report-Card anzeigen
            </Button>
          )}
          <Button variant="ghost" onClick={() => { setMenu(false); navigate({ name: 'game', id: game.id }); }}>
            Partie-Details
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}
