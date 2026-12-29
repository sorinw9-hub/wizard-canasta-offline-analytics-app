import type { Game } from '../domain/types';
import { sideLabel } from '../engine/canasta';
import { clamp, competitionPlaces, maxOf, pct, safeDiv, sum } from '../engine/stats';
import { keyRound } from '../engine/wpa';
import type { CanEntry, Prepared, WizEntry } from './prepare';
import { derivedCanasta, derivedWizard, gameTime, wizardEffectiveRounds } from './prepare';
import { liveCanastaWp, liveWizardWp } from './prepare';
import { wpaFromSeries } from '../engine/wpa';
import { count, deNum } from './format';
import { gamePhases, PHASE_SHORT, plannedRounds } from './wizardPhases';

export interface ReportLine {
  label: string;
  color: string;
  playerIds: string[];
  score: number;
  /** Durchschnittsrang (Analytics) */
  rank: number;
  /** Anzeige-Platz (Wettkampf-Zählung 1-1-3) */
  place: number;
  eloDelta: number | null;
  /** Änderung im Combo-Elo (Team: Ø) */
  comboDelta: number | null;
}

export interface ReportHighlight {
  title: string;
  label: string;
  detail: string;
}

/** Phasensieger einer Wizard-Partie (nur vollständig gespielte Phasen) */
export interface ReportPhase {
  label: string;
  /** Runden, z. B. „1–7“ */
  rounds: string;
  winners: string[];
  winnerIds: string[];
  points: number;
}

export interface ReportCard {
  gameId: string;
  type: 'wizard' | 'canasta';
  title: string;
  subtitle: string;
  date: string;
  standings: ReportLine[];
  mvp: ReportHighlight | null;
  keyRound: ReportHighlight | null;
  comeback: ReportHighlight | null;
  sharpest: ReportHighlight | null;
  /** Wizard: Sieger von Early-, Mid- und Lategame (leer bei Canasta und sehr kurzen Partien) */
  phases: ReportPhase[];
  wp: number[][];
  /** Punktestand je Partei vom Start (0) bis zum Ende (Parteien in derselben Reihenfolge wie bei `wp`) */
  course: number[][];
  sideLabels: string[];
  sideColors: string[];
  /** Spieler je Partei (Reihenfolge wie `wp`) */
  sideIds: string[][];
  text: string;
}

const fmtDate = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const sign = (x: number) => (x > 0 ? `+${x}` : `${x}`);

/** Comeback je Partei: max. Rückstand im Verlauf − Rückstand am Ende. */
export function comebackValues(series: readonly (readonly number[])[]): number[] {
  const len = series[0]?.length ?? 0;
  const deficits = series.map(() => [] as number[]);
  for (let t = 0; t < len; t++) {
    const top = maxOf(series.map((s) => s[t] ?? 0));
    series.forEach((s, i) => deficits[i]!.push(top - (s[t] ?? 0)));
  }
  return deficits.map((d) => (d.length ? Math.max(...d) - d[d.length - 1]! : 0));
}

export function buildReportCard(game: Game, prep: Prepared): ReportCard {
  const nameOf = prep.nameOf;
  const colorOf = (id: string) => prep.players.get(id)?.color ?? '#94A3B8';
  const date = fmtDate(gameTime(game));

  if (game.type === 'wizard') {
    const entry: WizEntry = prep.wizard.find((e) => e.g.id === game.id) ?? { g: game, d: derivedWizard(game), t: gameTime(game), R: wizardEffectiveRounds(game) };
    const d = entry.d;
    const wp = prep.wizard.includes(entry) ? prep.wpWizard(entry) : liveWizardWp(game, prep.wizWp);
    const wpa = wpaFromSeries(wp);
    const elo = prep.eloWizard.perGame.get(game.id);
    const combo = prep.eloCombo.perGame.get(game.id);
    const places = competitionPlaces(d.totals);
    const standings: ReportLine[] = game.seats
      .map((pid, s) => ({
        label: nameOf(pid),
        color: colorOf(pid),
        playerIds: [pid],
        score: d.totals[s]!,
        rank: d.ranks[s]!,
        place: places[s]!,
        eloDelta: elo?.get(pid)?.delta ?? null,
        comboDelta: combo?.get(pid)?.delta ?? null,
      }))
      .sort((a, b) => a.rank - b.rank);
    const R = d.rounds.length;
    const hitRate = game.seats.map((_, s) => pct(d.rounds.filter((r) => r.hits[s]).length, R));
    const mae = game.seats.map((_, s) => safeDiv(sum(d.rounds.map((r) => Math.abs(r.tricks[s]! - r.bids[s]!))), R));
    const clutch = game.seats.map((_, s) => clamp(sum(wpa.map((row) => Math.max(0, row[s] ?? 0))), 0, 1) * 100);
    const impact = game.seats.map((_, s) => 0.5 * d.placement[s]! + 0.3 * hitRate[s]! + 0.2 * clutch[s]!);
    const mvpS = impact.indexOf(Math.max(...impact));
    const mvp: ReportHighlight | null =
      mvpS >= 0
        ? { title: 'MVP', label: nameOf(game.seats[mvpS]!), detail: `Impact ${deNum(impact[mvpS]!)} · ${deNum(hitRate[mvpS]!)} % Treffer · ${deNum(d.totals[mvpS]!)} Pkt.` }
        : null;
    const kr = keyRound(wpa);
    let keyRoundH: ReportHighlight | null = null;
    if (kr.index >= 0) {
      const row = wpa[kr.index]!;
      const gainer = row.indexOf(Math.max(...row));
      keyRoundH = {
        title: 'Schlüsselrunde',
        label: `Runde ${kr.index + 1} (${kr.index + 1} Karten)`,
        detail: `Swing ${(kr.swing * 100).toFixed(0)} pp · ${nameOf(game.seats[gainer]!)} ${sign(Math.round(row[gainer]! * 100))} pp`,
      };
    }
    const cb = comebackValues(d.series);
    const cbS = cb.indexOf(Math.max(...cb));
    const comeback: ReportHighlight | null =
      cbS >= 0 && cb[cbS]! > 0 ? { title: 'Größtes Comeback', label: nameOf(game.seats[cbS]!), detail: `${deNum(cb[cbS]!)} Pkt. Rückstand aufgeholt → Platz ${places[cbS]}` } : null;
    let best = -1;
    game.seats.forEach((_, s) => {
      if (best < 0 || hitRate[s]! > hitRate[best]! || (hitRate[s] === hitRate[best] && mae[s]! < mae[best]!)) best = s;
    });
    const sharpest: ReportHighlight | null =
      best >= 0 ? { title: 'Schärfster Ansager', label: nameOf(game.seats[best]!), detail: `${deNum(hitRate[best]!)} % Hit-Rate · MAE ${deNum(mae[best]!, 2)}` } : null;
    const phases: ReportPhase[] = gamePhases(d, plannedRounds(game))
      .filter((p) => p.complete)
      .map((p) => {
        const seats = game.seats.map((_, s) => s).filter((s) => p.shares[s]! > 0);
        return {
          label: PHASE_SHORT[p.phase],
          rounds: p.from === p.to ? `${p.from}` : `${p.from}–${p.to}`,
          winners: seats.map((s) => nameOf(game.seats[s]!)),
          winnerIds: seats.map((s) => game.seats[s]!),
          points: Math.max(...p.points),
        };
      });
    const subtitle = `${game.seats.length} Spieler · ${count(R, 'Runde', 'Runden')}${game.endedEarly ? ' · vorzeitig beendet' : ''}`;
    const card: ReportCard = {
      gameId: game.id,
      type: 'wizard',
      title: 'Wizard',
      subtitle,
      date,
      standings,
      mvp,
      keyRound: keyRoundH,
      comeback,
      sharpest,
      phases,
      wp,
      course: d.series,
      sideLabels: game.seats.map(nameOf),
      sideColors: game.seats.map(colorOf),
      sideIds: game.seats.map((id) => [id]),
      text: '',
    };
    card.text = reportText(card);
    return card;
  }

  const entry: CanEntry = prep.canasta.find((e) => e.g.id === game.id) ?? { g: game, d: derivedCanasta(game), t: gameTime(game) };
  const d = entry.d;
  const cfg = game.config;
  const wp = prep.canasta.includes(entry) ? prep.wpCanasta(entry) : liveCanastaWp(game, prep.canWp);
  const wpa = wpaFromSeries(wp);
  const elo = prep.eloCanasta.perGame.get(game.id);
  const combo = prep.eloCombo.perGame.get(game.id);
  const labels = cfg.sides.map((_, i) => sideLabel(cfg, i, nameOf));
  const colors = cfg.sides.map((s) => colorOf(s[0] ?? ''));
  const places = competitionPlaces(d.totals);
  const standings: ReportLine[] = cfg.sides
    .map((side, i) => {
      const deltas = side.map((p) => elo?.get(p)?.delta).filter((x): x is number => x !== undefined);
      const cDeltas = side.map((p) => combo?.get(p)?.delta).filter((x): x is number => x !== undefined);
      return {
        label: labels[i]!,
        color: colors[i]!,
        playerIds: side,
        score: d.totals[i]!,
        rank: d.ranks[i]!,
        place: places[i]!,
        eloDelta: deltas.length ? safeDiv(sum(deltas), deltas.length) : null,
        comboDelta: cDeltas.length ? safeDiv(sum(cDeltas), cDeltas.length) : null,
      };
    })
    .sort((a, b) => a.rank - b.rank);
  const det = d.hands.filter((h) => h.isDetailed && h.detail);
  const pure = cfg.sides.map((_, i) => sum(det.map((h) => (h.detail![i]!.melded ? h.detail![i]!.pure : 0))));
  const mixed = cfg.sides.map((_, i) => sum(det.map((h) => (h.detail![i]!.melded ? h.detail![i]!.mixed : 0))));
  const outs = cfg.sides.map((_, i) => det.filter((h) => h.outSide === i).length);
  const impact = cfg.sides.map((_, i) =>
    det.length ? 0.5 * d.placement[i]! + 0.25 * pct(pure[i]!, sum(pure)) + 0.25 * pct(outs[i]!, sum(outs)) : d.placement[i]!,
  );
  const mvpI = impact.indexOf(Math.max(...impact));
  const avgHand = cfg.sides.map((_, i) => safeDiv(d.totals[i]!, d.hands.length));
  const mvp: ReportHighlight | null =
    mvpI >= 0 ? { title: 'MVP', label: labels[mvpI]!, detail: `Impact ${deNum(impact[mvpI]!)} · Ø ${deNum(avgHand[mvpI]!)} Pkt./Hand${det.length ? ` · ${outs[mvpI]}× ausgemacht` : ''}` } : null;
  const kr = keyRound(wpa);
  let keyRoundH: ReportHighlight | null = null;
  if (kr.index >= 0) {
    const row = wpa[kr.index]!;
    const gainer = row.indexOf(Math.max(...row));
    keyRoundH = { title: 'Schlüssel-Hand', label: `Hand ${kr.index + 1}`, detail: `Swing ${(kr.swing * 100).toFixed(0)} pp · ${labels[gainer]} ${sign(Math.round(row[gainer]! * 100))} pp` };
  }
  const cb = comebackValues(d.series);
  const cbI = cb.indexOf(Math.max(...cb));
  const comeback: ReportHighlight | null =
    cbI >= 0 && cb[cbI]! > 0 ? { title: 'Größtes Comeback', label: labels[cbI]!, detail: `${deNum(cb[cbI]!)} Pkt. Rückstand aufgeholt → Platz ${places[cbI]}` } : null;
  let king = -1;
  cfg.sides.forEach((_, i) => {
    if (king < 0 || pure[i]! > pure[king]! || (pure[i] === pure[king] && pct(pure[i]!, pure[i]! + mixed[i]!) > pct(pure[king]!, pure[king]! + mixed[king]!))) king = i;
  });
  const sharpest: ReportHighlight | null =
    det.length && king >= 0
      ? { title: 'Reinstoff-König', label: labels[king]!, detail: `${pure[king]} reine Canastas · Purity ${deNum(pct(pure[king]!, pure[king]! + mixed[king]!))} %` }
      : null;
  const subtitle = `${cfg.mode === 'teams' ? `${cfg.sides.map((s) => s.length).join('v')} Teams` : `${cfg.sides.length} Einzel`} · ${d.hands.length} Hände · Ziel ${cfg.target ?? 'Open End'}`;
  const card: ReportCard = {
    gameId: game.id,
    type: 'canasta',
    title: 'Canasta',
    subtitle,
    date,
    standings,
    mvp,
    keyRound: keyRoundH,
    comeback,
    sharpest,
    phases: [],
    wp,
    course: d.series,
    sideLabels: labels,
    sideColors: colors,
    sideIds: game.config.sides.map((s) => [...s]),
    text: '',
  };
  card.text = reportText(card);
  return card;
}

export function reportText(c: ReportCard): string {
  const medal = (p: number) => (p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : '▫️');
  const lines = [`${c.type === 'wizard' ? '🧙' : '🃏'} ${c.title} · ${c.date}`, c.subtitle, ''];
  for (const s of c.standings) {
    const elo = s.eloDelta === null ? '' : ` (Elo ${s.eloDelta >= 0 ? '+' : ''}${deNum(s.eloDelta, 1)})`;
    lines.push(`${medal(s.place)} ${s.place}. ${s.label} — ${deNum(s.score)}${elo}`);
  }
  lines.push('');
  for (const h of [c.mvp, c.keyRound, c.comeback, c.sharpest]) if (h) lines.push(`• ${h.title}: ${h.label} — ${h.detail}`);
  if (c.phases.length) lines.push(`• Phasensieger: ${c.phases.map((p) => `${p.label} ${p.winners.join(' & ')} (${deNum(p.points)})`).join(' · ')}`);
  lines.push('', '— Stichwerk');
  return lines.join('\n');
}
