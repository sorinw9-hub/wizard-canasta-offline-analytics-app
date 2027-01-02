/** Duell zweier Personen: Plakat mit schräg geteilter Fläche, Streifen für Listen, dazu der direkte Vergleich. */
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import type { H2HCell } from '../../analytics/crossAnalytics';
import { count } from '../../analytics/format';
import { playerRecords, recordRate, recordText } from '../../analytics/records';
import type { Player } from '../../domain/types';
import { pAhead, standing } from '../../engine/elo';
import { pulse } from '../ambient';
import { sparks } from '../fly';
import { useCrossBundle } from '../hooks';
import { calm, Num, useEntered } from '../motion';
import { useSize } from '../charts/core';
import { Rosette } from './art';
import { Letters } from './Letters';
import { PlayerCard } from './PlayerCard';
import { Avatar, Badge, cx, fmtDate, fmtElo, fmtInt, fmtNum, fmtPct, fmtSigned, signTone, Stat } from './ui';

type Players = Map<string, Player>;
const GREY = '#64748B';

/** Zwei Farbflächen mit schräger Naht; `at` = Lage der Naht in Prozent */
function Halves({ a, b, players, at = 50 }: { a: string; b: string; players: Players; at?: number }) {
  return (
    <span className="duel-bg" style={{ '--a': players.get(a)?.color ?? GREY, '--b': players.get(b)?.color ?? GREY, '--at': `${at}%` } as CSSProperties} aria-hidden="true">
      <span className="duel-half duel-a">
        <Rosette id={a} className="duel-rose" />
        <b className="display">{players.get(a)?.initials}</b>
      </span>
      <span className="duel-half duel-b">
        <Rosette id={b} className="duel-rose" />
        <b className="display">{players.get(b)?.initials}</b>
      </span>
      <span className="duel-seam">
        <i />
      </span>
    </span>
  );
}

/** Großes Plakat: Beide Seiten fahren ins Bild, prallen aufeinander, dann schlägt das „VS“ ein. */
export function DuelPoster({ cell, players }: { cell: H2HCell; players: Players }) {
  const vs = useRef<HTMLSpanElement>(null);
  const [box, w] = useSize<HTMLDivElement>();
  const cw = Math.round(Math.min(148, Math.max(92, (w || 350) * 0.31)));
  const [pa, pb] = [players.get(cell.a), players.get(cell.b)];
  useEffect(() => {
    if (calm()) return;
    const id = setTimeout(() => {
      sparks(vs.current, ['#ffffff', pa?.color ?? GREY, pb?.color ?? GREY], { n: 22, reach: 130 });
      pulse(vs.current, pa?.color ?? GREY, 0.8);
    }, 560);
    return () => clearTimeout(id);
  }, [cell.a, cell.b]); // eslint-disable-line react-hooks/exhaustive-deps
  const side = (p: Player | undefined, wins: number, right: boolean) => (
    <div className={cx('flex min-w-0 flex-col items-center', right ? 'duel-from-b' : 'duel-from-a')}>
      <PlayerCard player={p} width={cw} foot={null} tilt />
      <Num value={wins} format={fmtInt} intro className="num mt-3 text-[44px] leading-none" />
      <span className="mt-1 text-xs text-white/85">{wins === 1 ? 'Sieg' : 'Siege'}</span>
    </div>
  );
  return (
    <div ref={box} className="duel duel-poster" data-in>
      <Halves a={cell.a} b={cell.b} players={players} />
      <span className="duel-flash" aria-hidden="true" />
      <div className="relative grid grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] items-start gap-x-1 px-3 pt-6 pb-5 sm:px-6">
        {side(pa, cell.w, false)}
        <span ref={vs} className="duel-vs" style={{ marginTop: cw * 0.7 - 27 }} aria-hidden="true">
          <Letters text="VS" color="#aebbd6" delay={430} step={60} className={cx('display leading-none', cw > 120 ? 'text-[60px]' : 'text-[47px]')} />
        </span>
        {side(pb, cell.l, true)}
      </div>
    </div>
  );
}

/** Streifen für Listen: Wer öfter gewinnt, drückt die Naht zur anderen Seite. */
export function DuelStrip({ cell, players, note, onClick }: { cell: H2HCell; players: Players; note?: ReactNode; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const seen = useEntered(ref);
  const [pa, pb] = [players.get(cell.a), players.get(cell.b)];
  const share = (cell.w + cell.t / 2) / Math.max(1, cell.w + cell.t + cell.l);
  const side = (p: Player | undefined, behind: boolean) => (
    <span className={cx('flex min-w-0 flex-col items-center gap-1.5 px-1', behind && 'opacity-85')}>
      <Avatar player={p} size={42} solid className="shadow-[0_0_0_2px_rgb(255_255_255/0.85),0_8px_16px_-6px_#000]" />
      <span className="line-clamp-2 text-center text-[13px] leading-[1.15] font-bold break-words">{p?.name ?? '?'}</span>
    </span>
  );
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      data-in={seen || undefined}
      className="press duel duel-strip"
      style={{ '--at': `${(37 + share * 26).toFixed(1)}%` } as CSSProperties}
      aria-label={`Duell ${pa?.name ?? '?'} gegen ${pb?.name ?? '?'}: ${cell.w} zu ${cell.l}${cell.t ? `, ${cell.t} Remis` : ''}`}
    >
      <Halves a={cell.a} b={cell.b} players={players} at={37 + share * 26} />
      {side(pa, cell.w < cell.l)}
      <span aria-hidden="true" />
      {side(pb, cell.l < cell.w)}
      <span className="duel-plate">
        <span className="num text-2xl leading-none">
          {cell.w}
          <span className="mx-1.5 text-white/60">:</span>
          {cell.l}
        </span>
        <span className="mt-1 text-xs leading-tight whitespace-nowrap text-white/85 tnum">{note ?? count(cell.n, 'Duell', 'Duelle')}</span>
      </span>
    </button>
  );
}

const RESULT = {
  1: { label: 'Sieg', tone: 'pos' as const },
  0: { label: 'Remis', tone: 'muted' as const },
  [-1]: { label: 'Niederlage', tone: 'neg' as const },
};
const STREAK: Record<H2HCell['streak']['kind'], [string, string]> = { W: ['Sieg', 'Siege'], T: ['Remis', 'Remis'], L: ['Niederlage', 'Niederlagen'], '–': ['', ''] };

/** Kennzahlen beider Seiten nebeneinander; die bessere trägt die Farbe der Person. */
function Tape({ cell, players }: { cell: H2HCell; players: Players }) {
  const { prep, bundle } = useCrossBundle();
  const rows = useMemo(() => {
    type Row = { label: string; a: number | null; b: number | null; show: (v: number) => string; text?: [string, string] };
    const at = (res: typeof prep.eloCombo, id: string) => (res.history.has(id) ? standing(res, id, bundle.now) : null);
    const elo = (label: string, res: typeof prep.eloCombo): Row => ({ label, a: at(res, cell.a)?.r ?? null, b: at(res, cell.b)?.r ?? null, show: fmtElo });
    const [sa, sb] = [at(prep.eloCombo, cell.a), at(prep.eloCombo, cell.b)];
    const p = sa && sb ? pAhead(sa.r, sa.rd, sb.r, sb.rd) * 100 : null;
    const form = (id: string) => bundle.form.find((f) => f.playerId === id)?.now ?? null;
    const hit = (id: string) => bundle.wizard.players.find((x) => x.playerId === id)?.hit.rate ?? null;
    const perHand = (id: string) => bundle.canasta.players.find((x) => x.playerId === id)?.avgPerHand ?? null;
    const pct = (v: number) => fmtPct(v, 0);
    const records = playerRecords(bundle.set);
    const record = (label: string, type: 'wizard' | 'canasta'): Row => {
      const [a, b] = [records.get(cell.a)?.[type], records.get(cell.b)?.[type]];
      return { label, a: a ? recordRate(a) : null, b: b ? recordRate(b) : null, show: pct, text: a && b ? [recordText(a), recordText(b)] : undefined };
    };
    return [
      { label: 'Chance laut Elo', a: p, b: p === null ? null : 100 - p, show: pct },
      record('Wizard-Record', 'wizard'),
      record('Canasta-Record', 'canasta'),
      elo('Combo-Elo', prep.eloCombo),
      elo('Wizard-Elo', prep.eloWizard),
      elo('Canasta-Elo', prep.eloCanasta),
      { label: 'Form', a: form(cell.a), b: form(cell.b), show: (v: number) => fmtNum(v, 0) },
      { label: 'Wizard-Trefferquote', a: hit(cell.a), b: hit(cell.b), show: pct },
      { label: 'Canasta je Hand', a: perHand(cell.a), b: perHand(cell.b), show: fmtInt },
    ].filter((r): r is Row & { a: number; b: number } => r.a !== null && r.b !== null && Number.isFinite(r.a) && Number.isFinite(r.b));
  }, [prep, bundle, cell]);
  if (!rows.length) return null;
  const side = (id: string, text: string, best: boolean) => (
    <span className={cx('tape-v num', best && 'tape-best')} style={{ '--c': players.get(id)?.color ?? GREY } as CSSProperties}>
      {text}
    </span>
  );
  return (
    <div className="well px-3 py-1.5" role="table" aria-label="Direkter Vergleich">
      {rows.map((r) => {
        const [ta, tb] = r.text ?? [r.show(r.a), r.show(r.b)];
        return (
          <div key={r.label} role="row" className="grid min-h-11 grid-cols-[4.75rem_minmax(0,1fr)_4.75rem] items-center border-t border-white/[0.055] first:border-t-0">
            {side(cell.a, ta, ta !== tb && r.a > r.b)}
            <span className="px-1 text-center text-[13px] leading-tight text-muted">{r.label}</span>
            {side(cell.b, tb, ta !== tb && r.b > r.a)}
          </div>
        );
      })}
    </div>
  );
}

/** Alles zu einem Duell: Plakat, Vergleich, Verlauf und die einzelnen Partien */
export function H2HDetail({ cell, players, openGame }: { cell: H2HCell; players: Players; openGame: (id: string) => void }) {
  const games = [...cell.games].sort((a, b) => b.t - a.t);
  const last = games.slice(0, 18).reverse();
  const nameA = players.get(cell.a)?.name ?? '?';
  const { kind, len } = cell.streak;
  return (
    <div className="flex flex-col gap-3">
      <DuelPoster cell={cell} players={players} />
      <Tape cell={cell} players={players} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Gemeinsame Partien" value={fmtInt(cell.n)} info="h2h" n={cell.n} />
        <Stat label="Record" value={recordText(cell)} sub={`Balance ${fmtSigned(cell.balance * 100, 0)} %`} tone={signTone(cell.balance)} />
        <Stat label="Ø Diff. Wizard" value={cell.diffWizard.n ? fmtSigned(cell.diffWizard.avg, 1) : '–'} sub={`n=${cell.diffWizard.n}`} tone={cell.diffWizard.n ? signTone(cell.diffWizard.avg) : 'text-dim'} />
        <Stat label="Ø Diff. Canasta" value={cell.diffCanasta.n ? fmtSigned(cell.diffCanasta.avg, 0) : '–'} sub={`n=${cell.diffCanasta.n}`} tone={cell.diffCanasta.n ? signTone(cell.diffCanasta.avg) : 'text-dim'} />
      </div>
      {last.length > 1 && (
        <div className="well px-3 py-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
            <span className="text-muted">{games.length > last.length ? `Letzte ${last.length} Duelle` : 'Verlauf'} · links das älteste</span>
            {len > 1 && (
              <span className="font-semibold text-ink">
                {nameA}: {len} {STREAK[kind][1]} in Folge
              </span>
            )}
          </div>
          <ol className="mt-2 flex flex-wrap gap-1.5" aria-label="Wer hat gewonnen?">
            {last.map((g, i) => {
              const id = g.result === 1 ? cell.a : g.result === -1 ? cell.b : null;
              return (
                <li key={`${g.gameId}-${g.t}`} className="rise-in" style={{ animationDelay: `${420 + i * 45}ms` }}>
                  {id ? <Avatar player={players.get(id)} size={30} solid /> : <span className="num flex h-[30px] w-[30px] items-center justify-center rounded-full bg-raised text-sm text-muted">=</span>}
                  <span className="sr-only">{id ? players.get(id)?.name : 'Remis'}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <div className="well flex flex-col divide-y divide-white/[0.055]">
        {games.map((g) => {
          const res = RESULT[g.result];
          return (
            <button key={`${g.gameId}-${g.t}`} type="button" onClick={() => openGame(g.gameId)} className="press flex min-h-12 items-center gap-2 px-3 text-left text-sm hover:bg-raised/50">
              <span className="w-20 shrink-0 text-muted tnum">{fmtDate(g.t)}</span>
              <Badge tone={g.type === 'wizard' ? 'wiz' : 'can'}>{g.type === 'wizard' ? 'Wizard' : 'Canasta'}</Badge>
              <Badge tone={res.tone}>{res.label}</Badge>
              <span className={cx('ml-auto font-semibold tnum', signTone(g.diff))}>{fmtSigned(g.diff, 0)}</span>
              <span className="text-dim">›</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
