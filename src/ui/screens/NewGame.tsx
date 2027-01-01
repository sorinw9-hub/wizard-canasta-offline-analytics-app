import { useMemo, useState } from 'react';
import type { CanastaBonuses, CanastaMode, Player } from '../../domain/types';
import { CANASTA_TARGETS } from '../../engine/canasta';
import { maxRounds, WIZARD_MAX_PLAYERS, WIZARD_MIN_PLAYERS } from '../../engine/wizard';
import { addPlayer, addSession, createCanastaGame, createWizardGame, showKickoff, useStore } from '../../store/store';
import { Cover } from '../components/art';
import { Content, Page } from '../components/layout';
import { PlayerCard } from '../components/PlayerCard';
import { Avatar, Badge, Button, Card, cx, fmtInt, NumberField, Segmented, Stepper, TextField, toast, Toggle } from '../components/ui';
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconDice, IconPlus, IconX } from '../components/icons';
import { usePlayerList, usePlayerMap, usePrepared } from '../hooks';
import { preGameForecast } from '../../analytics/eloViews';
import { PreGameForecast } from '../charts/elo';
import { EloStakesPanel } from '../charts/eloBeleg';
import type { StakeSetup } from '../../analytics/eloBeleg';
import { useSize } from '../charts/core';
import { pulse } from '../ambient';
import { calm, useFlip } from '../motion';
import { navigate } from '../nav';
import { haptic } from '../platform';

import { fmtDayDate, seasonName, sessionLine } from '../../analytics/format';
import { nightDate } from '../../analytics/crossExtras';
import { DateTimeField, fromLocalInput, toLocalInput } from '../components/GameDate';

/** Kopf: Titelbild, auf dem die gewählten Karten als Fächer liegen (bei Partner-Canasta zwei Fächer) */
function Lineup({ type, groups, players, dealer, hint }: { type: 'wizard' | 'canasta'; groups: string[][]; players: Map<string, Player>; dealer: string | null; hint: string }) {
  const [box, w] = useSize<HTMLDivElement>();
  const ids = groups.flat();
  const n = ids.length;
  const duel = groups.length === 2 && groups.some((g) => g.length > 1);
  const cw = (w >= 640 ? 108 : 82) * (n > 4 ? 0.86 : 1);
  // Fächer so weit übereinander, dass alle nebeneinander passen
  const room = ((w || 360) - 40 - (duel ? 44 : 0)) / (duel ? 2 : 1);
  const step = (len: number) => (len > 1 ? Math.min(cw * 0.8, (room - cw) / (len - 1)) : 0);
  const fan = useFlip<HTMLDivElement>(ids.join());
  const lead = duel ? groups : [ids];
  return (
    <section
      ref={box}
      data-hero="cover"
      className="cover-host relative isolate mb-3 flex flex-col overflow-hidden rounded-[28px] text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.28),0_28px_56px_-32px_#000] transition-[min-height] duration-700 ease-soft"
      style={{ minHeight: n ? cw * 1.4 + 116 : 150 }}
    >
      <span className="absolute inset-0 -z-20" style={{ background: type === 'wizard' ? 'linear-gradient(150deg, #1d1352, #3a2096 55%, #7a2fc4)' : 'linear-gradient(150deg, #04303c, #0a5a68 55%, #128068)' }} aria-hidden="true" />
      <span className={cx('absolute inset-0 -z-10 transition-opacity duration-700 [mask-image:linear-gradient(to_left,#000_45%,transparent_88%)]', n ? 'opacity-75' : 'opacity-100')} aria-hidden="true">
        <Cover type={type} cards={n === 0} className="cover-band" />
      </span>
      <div className="px-5 pt-5">
        <h2 className="display text-[27px] sm:text-[34px]">{n ? `${n} am Tisch` : 'Wer spielt mit?'}</h2>
        <p className={cx('mt-1 text-[13px] leading-snug text-white/85 sm:max-w-none', n ? 'max-w-[70%]' : 'max-w-[40%]')}>{hint}</p>
      </div>
      {n > 0 && (
        <div ref={fan} className="relative mt-auto flex items-end justify-center px-5 pt-4 pb-5" style={{ gap: duel ? 44 : 0 }}>
          {lead.map((g, gi) => (
            <div key={gi} className="flex items-end" aria-hidden="true">
              {g.map((id, i) => {
                const off = i - (g.length - 1) / 2;
                return (
                  <span key={id} data-flip={id} className="relative block" style={{ width: i === g.length - 1 ? cw : step(g.length), zIndex: i }}>
                    <span className="block transition-transform duration-500 ease-snap" style={{ transform: `translateY(${(Math.abs(off) * Math.abs(off) * 2.4).toFixed(1)}px) rotate(${(off * 5).toFixed(1)}deg)` }}>
                      <span className="deal-in relative block" style={{ width: cw }}>
                        <PlayerCard player={players.get(id)} width={cw} foot={null} />
                        {id === dealer && <span className="pop-in absolute -top-2 left-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-extrabold text-[#14101f] shadow-[0_3px_8px_rgb(0_0_0/0.5),inset_0_0_0_2px_#fff,inset_0_0_0_3px_rgb(0_0_0/0.2)]">G</span>}
                      </span>
                    </span>
                  </span>
                );
              })}
            </div>
          ))}
          {duel && <span className="num absolute bottom-[calc(50%-14px)] left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-black/45 text-sm shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]">vs</span>}
        </div>
      )}
    </section>
  );
}

export function NewGame({ type, back: startBack }: { type: 'wizard' | 'canasta'; back?: boolean }) {
  const allPlayers = usePlayerList();
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const players = usePlayerMap();
  const active = allPlayers.filter((p) => !p.archived);
  const [seats, setSeats] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  // Wizard
  const [customRounds, setCustomRounds] = useState<number | null>(null);
  const [noEven, setNoEven] = useState(true);
  const [blind, setBlind] = useState(true);
  const [trump, setTrump] = useState(false);
  /** Erster Geber als Person (nicht als Sitz), damit Umsortieren und Hinzufügen die Wahl nicht verschieben */
  const [dealerId, setDealerId] = useState<string | null>(null);
  // Canasta
  const [mode, setMode] = useState<CanastaMode>('teams');
  const [target, setTarget] = useState<number | null>(5000);
  const [wild, setWild] = useState(false);
  const [bonuses, setBonuses] = useState<CanastaBonuses>(settings.canastaBonuses);
  const [showBonuses, setShowBonuses] = useState(false);
  // Zeitpunkt: jetzt live oder schon gespielt (Nachtrag)
  const [back, setBack] = useState(!!startBack);
  const [playedAt, setPlayedAt] = useState(() => toLocalInput(Date.now()));
  const playedT = back ? fromLocalInput(playedAt) : null;
  const dateOk = !back || (playedT !== null && playedT <= Date.now() + 60_000);
  // Spielabend: Vorschlag nach Datum (bis 6 Uhr morgens zählt der Vorabend), eigene Wahl geht vor
  const day = nightDate(playedT ?? Date.now());
  const sameDay = sessions.filter((s) => s.date === day);
  const [sessionPick, setSessionMode] = useState<'none' | 'existing' | 'new' | null>(null);
  const [sessionIdPick, setSessionId] = useState<string | null>(null);
  const [sessionNamePick, setSessionName] = useState<string | null>(null);
  const sessionMode = sessionPick ?? (sameDay.length ? 'existing' : 'new');
  const byDate = useMemo(() => [...sessions].sort((a, b) => b.date.localeCompare(a.date)), [sessions]);
  const sessionId = sessionIdPick ?? sameDay[sameDay.length - 1]?.id ?? byDate[0]?.id ?? null;
  const sessionName = sessionNamePick ?? `Spielabend ${fmtDayDate(day).slice(0, 6)}`;
  const [season, setSeason] = useState(() => {
    const seasons = sessions.map((s) => s.season).filter(Boolean) as string[];
    return seasons[seasons.length - 1] ?? '';
  });

  const n = seats.length;
  const rows = useFlip<HTMLDivElement>(seats.join());
  const firstDealer = Math.max(0, dealerId ? seats.indexOf(dealerId) : 0);
  const prep = usePrepared();
  const isW = type === 'wizard';
  const minP = isW ? WIZARD_MIN_PLAYERS : mode === 'teams' ? 4 : 2;
  const maxP = isW ? WIZARD_MAX_PLAYERS : mode === 'teams' ? 6 : 6;
  const teamsValid = mode === 'single' || n === 4 || n === 6;
  const playersOk = n >= minP && n <= maxP && (isW || teamsValid);
  const valid = playersOk && dateOk;
  const stdRounds = maxRounds(Math.max(n, 3));
  const rounds = customRounds !== null ? Math.min(customRounds, stdRounds) : stdRounds;
  const sides = useMemo(() => {
    if (isW) return [];
    if (mode === 'single') return seats.map((s) => [s]);
    // Partner sitzen sich gegenüber: Sitz 0,2(,4) vs 1,3(,5)
    return [seats.filter((_, i) => i % 2 === 0), seats.filter((_, i) => i % 2 === 1)];
  }, [isW, mode, seats]);

  const toggle = (id: string) => {
    haptic('tap');
    setSeats((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= maxP ? s : [...s, id]));
    if (id === dealerId) setDealerId(null);
  };
  const randomDealer = () => {
    if (n === 0) return;
    haptic('tap');
    const id = seats[Math.floor(Math.random() * n)]!;
    setDealerId(id);
    toast(`Erster Geber: ${players.get(id)?.name ?? '?'}`, 'pos');
  };
  const move = (i: number, d: -1 | 1) => {
    setSeats((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const c = [...s];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
  };
  const quickAdd = () => {
    if (!newName.trim()) return;
    const p = addPlayer({ name: newName });
    setNewName('');
    if (seats.length < maxP) setSeats((s) => [...s, p.id]);
  };

  const start = () => {
    if (!valid) return;
    let sid: string | null = null;
    if (sessionMode === 'existing') sid = sessionId;
    if (sessionMode === 'new') sid = addSession({ name: sessionName, date: day, season }).id;
    const when = back && playedT !== null ? { playedAt: playedT, fromSheet: isW } : {};
    const g = isW
      ? createWizardGame(seats, { rounds, noEvenBids: noEven, blindFirstRound: blind, trackTrump: trump && !back, firstDealer: Math.min(firstDealer, n - 1) }, sid, when)
      : createCanastaGame(seats, { mode, sides, target, bonuses, wildCanastas: wild, firstDealer: Math.min(firstDealer, n - 1) }, sid, when);
    haptic('success');
    const quiet = back || calm();
    if (quiet) {
      toast(back ? 'Partie angelegt – jetzt vom Zettel eintragen' : `${isW ? 'Wizard' : 'Canasta'} gestartet – viel Glück!`, 'pos');
      pulse({ x: window.innerWidth / 2, y: window.innerHeight * 0.86 }, isW ? '#8b6cff' : '#2bd0e6', 1);
    } else showKickoff(g.id);
    navigate({ name: 'live', id: g.id }, { cut: !quiet });
  };

  const fSides = useMemo(() => {
    const fs = isW ? seats.map((id) => [id]) : mode === 'teams' && !teamsValid ? [] : sides;
    return fs.length < 2 || fs.some((sd) => sd.length === 0) ? null : fs;
  }, [isW, seats, mode, teamsValid, sides]);
  const stakeSetup = useMemo<StakeSetup>(() => (isW ? { game: 'wizard', rounds } : { game: 'canasta', target }), [isW, rounds, target]);
  const forecast = useMemo(() => {
    const fs = fSides;
    if (!fs) return null;
    const fc = preGameForecast(prep, isW ? 'wizard' : 'canasta', fs, Date.now());
    return fs.map((side, i) => ({
      id: side.join('+'),
      label: side.map((id) => players.get(id)?.name ?? '?').join(' & '),
      players: side.map((id) => players.get(id)),
      color: players.get(side[0]!)?.color ?? '#64748B',
      p: fc[i]!.p,
      r: fc[i]!.r,
      rd: fc[i]!.rd,
      provisional: fc[i]!.provisional,
    }));
  }, [prep, isW, fSides, players]);

  return (
    <Page title={back ? `${isW ? 'Wizard' : 'Canasta'}-Partie nachtragen` : isW ? 'Neues Wizard-Spiel' : 'Neues Canasta-Spiel'} back={() => navigate({ name: 'home' })} accent={isW ? 'wiz' : 'can'}>
      <Content className="max-w-5xl">
        <Lineup type={type} groups={isW || mode === 'single' ? [seats] : sides} players={players} dealer={seats[firstDealer] ?? null} hint={isW ? '3 bis 6 Spieler, in Sitzreihenfolge antippen' : mode === 'teams' ? '4 oder 6 Spieler, Partner sitzen sich gegenüber' : '2 bis 6 Spieler, in Sitzreihenfolge antippen'} />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Card title={`Spieler & Sitzordnung (${n})`} subtitle={`${minP}–${maxP} Spieler · Reihenfolge = im Uhrzeigersinn`}>
            {!isW && (
              <div className="mb-3">
                <Segmented
                  value={mode}
                  onChange={(m) => {
                    setMode(m);
                    if (m === 'teams' && seats.length > 6) setSeats((s) => s.slice(0, 6));
                  }}
                  options={[
                    { value: 'teams', label: 'Partner (2v2 / 3v3)' },
                    { value: 'single', label: 'Einzel' },
                  ]}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {active.map((p) => {
                const idx = seats.indexOf(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggle(p.id)}
                    className={cx('press chip', idx >= 0 && 'chip-on')}
                    style={{ '--c': p.color } as React.CSSProperties}
                  >
                    <Avatar player={p} size={34} solid />
                    {p.name}
                    {idx >= 0 && <span className="pop-in num text-xs text-muted">#{idx + 1}</span>}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <div className="min-w-0 flex-1">
                <TextField label="Neuer Spieler" value={newName} onChange={setNewName} placeholder="Name" maxLength={24} />
              </div>
              <Button className="shrink-0 self-end" icon={<IconPlus size={18} />} onClick={quickAdd} disabled={!newName.trim()}>
                Hinzufügen
              </Button>
            </div>
            {n > 0 && (
              <div ref={rows} className="relative mt-4 flex flex-col gap-1.5">
                {seats.map((id, i) => {
                  const p = players.get(id);
                  const team = !isW && mode === 'teams' ? (i % 2 === 0 ? 'A' : 'B') : null;
                  return (
                    <div key={id} data-flip={id} className="relative flex min-h-14 items-center gap-1.5 overflow-hidden rounded-xl pl-2 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.09)] sm:gap-2" style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${p?.color ?? '#64748B'} 30%, var(--color-surface)), var(--color-surface) 62%)` }}>
                      <span className="num w-5 shrink-0 text-center text-sm text-ink/80">{i + 1}</span>
                      <Avatar player={p} size={34} solid />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{p?.name}</span>
                        {firstDealer === i && <span className="block text-2xs leading-tight text-muted">gibt zuerst</span>}
                      </span>
                      {team && (
                        <Badge tone={team === 'A' ? 'wiz' : 'can'}>
                          <span className="hidden sm:inline">Team </span>
                          {team}
                        </Badge>
                      )}
                      <button type="button" aria-label="nach oben" className="press flex h-12 w-11 shrink-0 items-center justify-center text-muted disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)}>
                        <IconChevronLeft className="rotate-90" />
                      </button>
                      <button type="button" aria-label="nach unten" className="press flex h-12 w-11 shrink-0 items-center justify-center text-muted disabled:opacity-20" disabled={i === n - 1} onClick={() => move(i, 1)}>
                        <IconChevronRight className="rotate-90" />
                      </button>
                      <button type="button" aria-label="entfernen" className="press flex h-12 w-11 shrink-0 items-center justify-center text-dim" onClick={() => toggle(id)}>
                        <IconX size={18} />
                      </button>
                    </div>
                  );
                })}
                <div className="mt-1.5 flex items-end gap-2">
                  <label className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-xs text-muted">Erster Geber</span>
                    <select
                      value={seats[firstDealer] ?? ''}
                      onChange={(e) => setDealerId(e.target.value || null)}
                      className="h-12 w-full min-w-0 well px-3 text-ink"
                    >
                      {seats.map((id, i) => (
                        <option key={id} value={id}>
                          {i + 1}. {players.get(id)?.name ?? '?'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button className="shrink-0" variant="ghost" icon={<IconDice size={18} />} onClick={randomDealer} disabled={n < 2}>
                    Auslosen
                  </Button>
                </div>
              </div>
            )}
            {!isW && mode === 'teams' && n > 0 && !teamsValid && <p className="mt-2 text-sm text-warn">Partner-Canasta braucht 4 (2v2) oder 6 (3v3) Spieler.</p>}
            {!isW && mode === 'teams' && teamsValid && n > 0 && (
              <p className="mt-2 text-xs text-dim">Partner sitzen sich gegenüber: Team A = Sitz 1/3{n === 6 ? '/5' : ''}, Team B = Sitz 2/4{n === 6 ? '/6' : ''}. Reihenfolge per Pfeil anpassen.</p>
            )}
          </Card>

          <div className="flex flex-col gap-3">
            {forecast && !back && (
              <Card
                title="Elo-Prognose"
                info="eloWinChance"
                n={n}
                subtitle={`Siegchance und Elo-Einsatz laut ${isW ? 'Wizard' : 'Canasta'}-Elo 4.0 – vor dem ersten ${isW ? 'Stich' : 'Ausspielen'}`}
              >
                <PreGameForecast items={forecast} ariaLabel="Siegchancen vor der Partie" />
                {fSides && <EloStakesPanel game={isW ? 'wizard' : 'canasta'} sides={fSides} setup={stakeSetup} labels={forecast.map((f) => f.label)} />}
              </Card>
            )}
            {isW ? (
              <Card title="Regeln">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-3 py-1">
                    <span className="flex-1 text-[15px]">
                      Runden
                      <span className="block text-xs text-dim">Standard 60 / {Math.max(n, 3)} = {stdRounds}</span>
                    </span>
                    <Segmented
                      size="sm"
                      value={customRounds === null ? 'std' : 'custom'}
                      onChange={(v) => setCustomRounds(v === 'std' ? null : stdRounds)}
                      options={[
                        { value: 'std', label: 'Standard' },
                        { value: 'custom', label: 'Custom' },
                      ]}
                    />
                  </div>
                  {customRounds !== null && <Stepper label="Anzahl Runden" value={rounds} min={1} max={stdRounds} onChange={setCustomRounds} />}
                  <Toggle checked={noEven} onChange={setNoEven} label="Stiche dürfen nicht aufgehen" hint="Sperrt die Geber-Ansage k − Σ bisherige Ansagen · Runde 1 ist frei" />
                  <Toggle checked={blind} onChange={setBlind} label="Runde 1 verdeckt (Stirnrunde)" hint="Karte an der Stirn: Alle sehen sie, nur du nicht" />
                  {!back && <Toggle checked={trump} onChange={setTrump} label="Trumpf tracken" hint="1-Tap pro Runde: Rot, Gelb, Grün, Blau, Kein Trumpf" />}
                </div>
              </Card>
            ) : (
              <Card title="Regeln">
                <div className="mb-1 text-xs text-muted">Zielpunktzahl</div>
                <Segmented
                  value={target}
                  onChange={setTarget}
                  options={CANASTA_TARGETS.map((t) => ({ value: t, label: t === null ? 'Open End' : fmtInt(t) }))}
                />
                <Toggle checked={wild} onChange={setWild} label="Wildcard-/Samba-Canastas" hint={`Bonus +${bonuses.wild}`} />
                <button type="button" onClick={() => setShowBonuses((v) => !v)} className="press mt-1 flex min-h-12 w-full items-center gap-2 text-left text-[15px]">
                  <span className="flex-1">Bonus-Werte anpassen</span>
                  <IconChevronDown className={cx('text-dim transition-transform', showBonuses && 'rotate-180')} />
                </button>
                {showBonuses && (
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['pure', 'Reines Canasta'],
                        ['mixed', 'Gemischtes'],
                        ['redThree', 'Rote Drei (je)'],
                        ['allRedThrees', 'Alle 4 Roten 3'],
                        ['goOut', 'Ausmachen'],
                        ['goOutConcealed', 'Verdeckt ausmachen'],
                        ['wild', 'Wild-Canasta'],
                      ] as [keyof CanastaBonuses, string][]
                    ).map(([k, l]) => (
                      <NumberField key={k} label={l} value={bonuses[k]} step={50} min={0} onChange={(v) => setBonuses((b) => ({ ...b, [k]: v }))} />
                    ))}
                  </div>
                )}
              </Card>
            )}

            <Card title="Zeitpunkt & Spielabend">
              <Segmented
                value={back ? 'back' : 'live'}
                onChange={(v) => setBack(v === 'back')}
                options={[
                  { value: 'live', label: 'Jetzt spielen' },
                  { value: 'back', label: 'Schon gespielt' },
                ]}
              />
              {back && (
                <div className="mt-3">
                  <DateTimeField label="Gespielt am" value={playedAt} onChange={setPlayedAt} max={toLocalInput(Date.now())} />
                  {!dateOk && <p className="mt-1 text-xs text-warn">Bitte einen Zeitpunkt in der Vergangenheit wählen.</p>}
                  <p className="mt-2 text-xs leading-relaxed text-dim">
                    {isW ? 'Danach trägst du Runde für Runde Ansagen und Punkte vom Zettel ein. Die Stiche rechnet die App aus.' : 'Danach trägst du die Punkte Hand für Hand ein.'} Elo, Statistiken und Verlauf ordnen die Partie nach diesem Datum ein.
                  </p>
                </div>
              )}
              <div className="mt-4 mb-1 text-xs text-muted">Spielabend</div>
              <Segmented
                value={sessionMode}
                onChange={setSessionMode}
                options={[
                  { value: 'existing', label: 'Bestehender', disabled: sessions.length === 0 },
                  { value: 'new', label: 'Neuer Abend' },
                  { value: 'none', label: 'Ohne' },
                ]}
              />
              {sessionMode === 'existing' && (
                <select
                  value={sessionId ?? ''}
                  onChange={(e) => setSessionId(e.target.value || null)}
                  className="mt-3 h-12 w-full well px-3 text-ink"
                >
                  {byDate.map((s) => (
                    <option key={s.id} value={s.id}>
                      {sessionLine(s)}
                      {s.season ? ` (${seasonName(s.season)})` : ''}
                    </option>
                  ))}
                </select>
              )}
              {sessionMode === 'new' && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <TextField label="Name" value={sessionName} onChange={setSessionName} />
                  <TextField label="Saison (optional)" value={season} onChange={setSeason} placeholder="z. B. Saison 2026" />
                </div>
              )}
            </Card>
          </div>
        </div>
        {/* bleibt beim Scrollen erreichbar, auf dem Handy über der Navigation */}
        <div className="float sticky bottom-[calc(env(safe-area-inset-bottom)+5.75rem)] z-10 mt-3 rounded-[1.4rem] p-1.5 lg:bottom-3 lg:ml-auto lg:w-[calc(50%-6px)]">
        <Button variant={isW ? 'wizard' : 'canasta'} size="lg" block className="go" disabled={!valid} onClick={start}>
          {!playersOk
            ? n < minP
              ? `Mindestens ${minP} Spieler wählen`
              : 'Für Partner 4 oder 6 Spieler wählen'
            : !dateOk
              ? 'Datum prüfen'
              : `${back ? 'Weiter zur Eingabe' : `${isW ? 'Wizard' : 'Canasta'} starten`} · ${n} Spieler${isW ? ` · ${rounds} ${rounds === 1 ? 'Runde' : 'Runden'}` : mode === 'teams' ? ` · ${sides.map((s) => s.length).join('v')}` : ''}`}
        </Button>
        </div>
      </Content>
    </Page>
  );
}
