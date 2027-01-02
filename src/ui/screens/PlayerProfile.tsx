import { useMemo, useRef, useState, type ReactNode } from 'react';
import { BREAKDOWN_KEYS, BREAKDOWN_LABEL, LIFT_MIN_HANDS } from '../../analytics/canastaAnalytics';
import { DNA_AXES, FORM_MIN, FORM_START, type H2HCell } from '../../analytics/crossAnalytics';
import { CURVE_MIN_NIGHTS, curveIsReal, curveLabel } from '../../analytics/crossExtras';
import { rateDiffBand, wilson } from '../../engine/stats';
import { count } from '../../analytics/format';
import { recordText } from '../../analytics/records';
import { playerProfile, type Achievement, type AchIcon, type PlayerProfile as Profile, type ProfileGame } from '../../analytics/playerProfile';
import { K_ADJ_MIN, type KAdjResult } from '../../analytics/wizardAnalytics';
import type { Player } from '../../domain/types';
import { useStore } from '../../store/store';
import { LineChart, Radar, Sparkline, StackedHBar, type LineSeries } from '../charts/charts';
import { EloSourcesCard } from '../charts/eloBeleg';
import { PhaseProfileCard } from '../charts/phases';
import { SpecialProfileCard } from '../charts/special';
import { CH, niceTicks, useSize } from '../charts/core';
import { ELO_TRACKS, eloLadder } from '../../analytics/eloViews';
import { leagueOf } from '../../analytics/league';
import type { Prepared } from '../../analytics/prepare';
import { CI95, learnFactor } from '../../engine/elo';
import { EINSPIEL_SHOW, fmtLambda } from '../../analytics/eloBeleg';
import { GameTile, LEAGUE_COLOR, Medal, medalTier, PlaceMedal, Rosette, seedOf, STAR, SUIT, Sunburst } from '../components/art';
import { JumpBar } from '../components/JumpBar';
import { LeagueBar, PlayerCard } from '../components/PlayerCard';
import { RecordNum, RecordRow } from '../components/Record';
import { glyph, Showcase, Solid } from '../components/Solid';
import { Content, Page } from '../components/layout';
import { Badge, Button, Card, cx, Empty, fmtDate, fmtInt, fmtNum, fmtPct, fmtSigned, InfoTip, Meter, Segmented, Sheet, signTone, Stat, fmtElo } from '../components/ui';
import {
  IconBolt,
  IconCards,
  IconChevronRight,
  IconCrown,
  IconEdit,
  IconEye,
  IconFlag,
  IconFlame,
  IconGem,
  IconMedal,
  IconMoon,
  IconRocket,
  IconShield,
  IconSpark,
  IconStar,
  IconSwords,
  IconTarget,
  IconTrophy,
  IconUsers,
  IconWand,
  IconZero,
} from '../components/icons';
import { useCrossBundle, usePlayerMap } from '../hooks';
import { useArrival } from '../ambient';
import { Num, useParallax } from '../motion';
import type { Glyph } from '../solid';
import { goBack, openGame } from '../nav';
import { BD_COLORS } from './analytics/AnalyticsCanasta';
import { H2HDetail } from '../components/Duel';
import { PlayerLabel } from './analytics/shared';
import { PlayerEditor } from './Players';
import { TrophyCard } from './profile/Trophies';

const WIDE = 'md:col-span-2 xl:col-span-3';
const TWO = 'md:col-span-2';

export const ACH_ICON: Record<AchIcon, (p: { size?: number; className?: string }) => ReactNode> = {
  trophy: IconTrophy,
  crown: IconCrown,
  flame: IconFlame,
  target: IconTarget,
  star: IconStar,
  moon: IconMoon,
  bolt: IconBolt,
  shield: IconShield,
  medal: IconMedal,
  cards: IconCards,
  wand: IconWand,
  spark: IconSpark,
  eye: IconEye,
  gem: IconGem,
  rocket: IconRocket,
  zero: IconZero,
  flag: IconFlag,
  users: IconUsers,
};

/** dieselben Zeichen als Prägung für die Medaille zum Drehen */
const ACH_MARK = Object.fromEntries(Object.entries(ACH_ICON).map(([k, icon]) => [k, glyph(k, icon)])) as Record<AchIcon, Glyph>;

/* ------------------------------------------------------------ Bausteine */

/** Ring-Gauge 0–100 (animiert, respektiert reduced motion via CSS). */
export function ScoreRing({ value, color, size = 112, label, sub }: { value: number; color: string; size?: number; label: string; sub?: ReactNode }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${fmtNum(v, 0)} von 100`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(0 0 0 / 0.35)" strokeWidth={8} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={`${(v / 100) * c} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className="ring-draw"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <Num value={v} intro format={(x) => fmtNum(x, 0)} className="num leading-none" style={{ fontSize: size * 0.3 }} />
          <span className="text-2xs opacity-75">von 100</span>
        </div>
      </div>
      <span className="label">{label}</span>
      {sub && <span className="text-2xs text-dim">{sub}</span>}
    </div>
  );
}

function MiniBar({ value, max, color, ghost }: { value: number; max: number; color: string; ghost?: number }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-line">
      <div className="bar-grow absolute inset-y-0 left-0 rounded-full" style={{ width: `${w}%`, background: color }} />
      {ghost !== undefined && <div className="absolute inset-y-[-2px] w-0.5 rounded bg-white/80" style={{ left: `calc(${Math.max(0, Math.min(100, ghost))}% - 1px)` }} />}
    </div>
  );
}

/** Eigenes Raster je Abschnitt: dichtes Packen bleibt innerhalb des Abschnitts (keine Karten-Wanderung). */
function SectionGrid({ children }: { children: ReactNode }) {
  return <div className={cx(WIDE, 'grid-bento')}>{children}</div>;
}

function SectionHeader({ icon, title, sub, tone, jump, aside }: { icon: ReactNode; title: string; sub?: string; tone: string; jump: string; aside?: ReactNode }) {
  return (
    <div data-jump={jump} className={cx('flex items-center gap-3 pt-2', WIDE)}>
      <span className={cx('flex h-9 w-9 items-center justify-center rounded-xl', tone)}>{icon}</span>
      <div className="min-w-0">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        {sub && <p className="truncate text-xs text-dim">{sub}</p>}
      </div>
      <div className="ml-2 h-px flex-1 bg-gradient-to-r from-line2 to-transparent" />
      {aside}
    </div>
  );
}

/* --------------------------------------------------------------- Hero */

/** Bühnenlicht hinter der Karte: Strahlen und Gravur drehen sich gegeneinander, Farben der Karten funkeln */
const PIPS = [SUIT.heart, STAR, SUIT.spade, SUIT.diamond, STAR, SUIT.club];
function Aura({ player, x, y, r, wide }: { player: Player; x: number; y: number; r: number; wide: boolean }) {
  const ref = useParallax<HTMLDivElement>('.cover-host');
  // Goldener Schnitt statt Zufall: So klumpen die Zeichen nicht. Kartenzeichen nur rechts und nur mit Platz, nie hinter dem Namen.
  const pips = useMemo(() => {
    const k = (seedOf(player.id) % 97) / 97;
    return Array.from({ length: 7 }, (_, i) => ({ d: PIPS[i % PIPS.length]!, x: 58 + ((k + i * 0.618) % 1) * 39, y: 4 + i * 4.5, r: 13 + ((k + i * 0.382) % 1) * 13 }));
  }, [player.id]);
  return (
    <div ref={ref} className="absolute inset-0 -z-10 overflow-hidden" style={{ '--s': '1.4px' } as React.CSSProperties} aria-hidden="true">
      <span className="cover-par" style={{ '--par': 18 } as React.CSSProperties}>
        <Sunburst color="#fff" className="spin-slow opacity-20" style={{ left: x, top: y, width: r * 2, height: r * 2 }} />
      </span>
      <span className="cover-par" style={{ '--par': 34 } as React.CSSProperties}>
        <Rosette id={player.id} className="spin-back -right-24 -bottom-40 aspect-square w-[420px] sm:w-[560px]" style={{ opacity: 0.22 }} />
      </span>
      <span className="cover-par" style={{ '--par': 52 } as React.CSSProperties}>
        {wide && pips.map((p, i) => (
          <svg key={i} viewBox="0 0 24 24" className="twinkle" style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.r, opacity: 0.6, '--k': i } as React.CSSProperties} fill="#fff" fillOpacity={0.42}>
            <path d={p.d} />
          </svg>
        ))}
        {pips.slice(0, 6).map((p, i) => (
          <i key={i} className="cover-dust" style={{ left: `${(p.x * 7.3) % 96}%`, top: `${62 + (p.y % 30)}%`, '--k': i } as React.CSSProperties} />
        ))}
      </span>
    </div>
  );
}

function Hero({ player, p, start }: { player: Player; p: Profile; start: number }) {
  const [box, w] = useSize<HTMLDivElement>();
  const color = player.color;
  const t = p.totals;
  const combo = p.elo.combo;
  const topRanks = p.ranks.filter((r) => r.rank <= 3).slice(0, 4);
  const form = p.form;
  const card = w >= 900 ? 208 : w >= 560 ? 172 : 136;
  const arrive = useArrival<HTMLDivElement>(player.id, color);
  return (
    <section ref={box} className={cx('cover-host hero-in relative isolate overflow-hidden rounded-[28px] text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.3),0_30px_60px_-34px_#000]', WIDE)}>
      {/* Bühne in der Farbe der Person */}
      <div className="absolute inset-0 -z-20" style={{ background: `radial-gradient(90% 130% at 12% 0%, color-mix(in oklab, ${color} 82%, white 6%), transparent 62%), linear-gradient(140deg, color-mix(in oklab, ${color} 62%, #0b0a14), color-mix(in oklab, ${color} 22%, #07060e) 78%)` }} aria-hidden="true" />
      <Aura player={player} x={16 + card / 2} y={20 + card * 0.7} r={card * 3} wide={w >= 900} />
      <div className="p-4 sm:p-6">
        <div className="flex items-center gap-4 sm:gap-7">
          <div ref={arrive} className="deal-in relative shrink-0" data-hero="avatar">
            <div className="sway">
              <PlayerCard player={player} width={card} elo={combo?.now} start={start} provisional={combo?.provisional} corner={combo && combo.of > 1 ? combo.rank : undefined} tilt live />
            </div>
            {form?.status === 'hot' && (
              <span className="pop-in absolute -right-2.5 -bottom-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-b from-[#ffd36b] to-[#f0751f] text-[#3a1500] shadow-[0_6px_16px_-4px_#000,0_0_0_3px_rgb(0_0_0/0.35)]" title="In Topform">
                <IconFlame size={21} strokeWidth={2.4} />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="display text-[clamp(26px,8.4vw,40px)] break-words sm:text-[56px]">{player.name}</h2>
            <p className="mt-1.5 text-[13px] leading-snug font-medium text-white tnum [text-shadow:0_0_12px_rgb(0_0_0/0.5),0_1px_2px_rgb(0_0_0/0.35)] sm:text-base">
              {fmtInt(t.games)}&nbsp;{t.games === 1 ? 'Partie' : 'Partien'} · {fmtInt(t.nights)}&nbsp;{t.nights === 1 ? 'Abend' : 'Abende'}
              {t.firstT !== null && <span className="block sm:inline"><span className="hidden sm:inline"> · </span>seit&nbsp;{fmtDate(t.firstT)}</span>}
            </p>
            {p.archetypes.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.archetypes.slice(0, 3).map((a) => (
                  <span key={a.key} className="rounded-full bg-black/30 px-2.5 py-1 text-xs font-semibold shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] sm:text-[13px]" title={a.reason}>
                    {a.title}
                  </span>
                ))}
              </div>
            )}
          </div>
          {combo && w >= 560 && (
            <span className="league-stage" style={{ '--c': LEAGUE_COLOR[leagueOf(combo.now, start).id][1] } as React.CSSProperties}>
              <Solid spec={{ kind: 'crest', league: leagueOf(combo.now, start).id }} size={w >= 900 ? 264 : 168} label={`Liga ${leagueOf(combo.now, start).name}, drehbar`} a={color} />
            </span>
          )}
        </div>
        {t.games > 0 && <RecordRow r={p.record} className="mt-4 sm:mt-5" />}
        {t.games > 0 && (
          <div className="mt-2 grid gap-x-7 gap-y-4 rounded-3xl bg-black/35 p-4 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.12)] sm:grid-cols-[auto_auto_minmax(0,1fr)] sm:items-center sm:px-6 sm:py-5">
            <div className="flex items-center justify-around gap-6 sm:contents">
              <ScoreRing
                value={t.placement}
                color="#fff"
                size={w >= 900 ? 116 : 100}
                label="Karriere-Score"
                sub={
                  <span className="inline-flex items-center gap-0.5 text-white/85">
                    Ø Platz-Score <InfoTip k="placement" n={t.games} />
                  </span>
                }
              />
              {form && form.n >= 3 && (
                <div className="flex flex-col items-center gap-1.5">
                  <Sparkline values={form.curve.map((r) => r.value)} baseline={FORM_START} color="#fff" width={120} height={54} />
                  <span className="num text-xl leading-none">{fmtNum(form.now, 0)}</span>
                  <span className="label text-white/80">Form</span>
                  {form.ready ? (
                    form.status === 'hot' ? <Badge tone="pos">Topform ▲</Badge> : form.status === 'cold' ? <Badge tone="neg">Formtief ▼</Badge> : <span className="text-2xs text-white/85">stabil um 50</span>
                  ) : (
                    <span className="text-2xs text-white/85">Urteil ab {FORM_MIN} Partien</span>
                  )}
                </div>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-3.5">
              {combo && <LeagueBar elo={combo.now} start={start} info />}
              {topRanks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {topRanks.map((r) => (
                    <span key={r.key} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 py-1 pr-2.5 pl-1 text-xs font-semibold">
                      <PlaceMedal place={r.rank} size={22} />
                      {r.label}
                      <span className="font-normal text-white/80">von {r.of}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- KPIs */

function Kpis({ p }: { p: Profile }) {
  const t = p.totals;
  const cur = p.streaks.current;
  const ex = p.elo.combo;
  const last = p.games.slice(-10).filter((g) => g.comboDelta !== null);
  const trend = { n: last.length, sum: last.reduce((a, g) => a + (g.comboDelta ?? 0), 0) };
  return (
    <div className={cx('grid grid-cols-2 gap-2 sm:grid-cols-4', WIDE)}>
      <Stat label="Partien" value={fmtInt(t.games)} sub={`${t.wizard} Wizard · ${t.canasta} Canasta`} info="games" n={t.games} />
      <Stat label="Winrate" value={fmtPct(t.winRate, 1)} sub={`${fmtNum(t.wins, Number.isInteger(t.wins) ? 0 : 1)} ${t.wins === 1 ? 'Sieg' : 'Siege'} · CI ${fmtNum(t.ci.lo, 0)}–${fmtNum(t.ci.hi, 0)} %`} info="winRate" n={t.games} tone="text-ink" />
      <Stat label="Podium" value={fmtPct(t.podiumRate, 0)} sub={`${t.podiums}× unter den Top 3`} info="podium" n={t.games} />
      <Stat
        label="Serie"
        value={cur ? `${cur.len}× ${cur.kind === 'W' ? 'Sieg' : 'ohne Sieg'}` : '–'}
        tone={cur?.kind === 'W' ? 'text-pos' : cur ? 'text-muted' : 'text-dim'}
        sub={`Rekord: ${p.streaks.longestWin} ${p.streaks.longestWin === 1 ? 'Sieg' : 'Siege'} am Stück`}
        info="streaks"
      />
      <Stat
        label="Abend-Titel"
        value={fmtInt(p.nightRow?.titles ?? 0)}
        sub={p.nightRow?.nights ? `aus ${count(p.nightRow.nights, 'Abend', 'Abenden')} · ${fmtPct(p.nightRow.titleRate, 0)}` : 'noch kein Abend mit 2 Partien'}
        info="nights"
        n={p.nightRow?.nights ?? 0}
      />
      <Stat label="Bayes-Score" value={fmtNum(t.adjPlacement, 1)} sub={`roh ${fmtNum(t.placement, 1)} · zur Gruppe geschrumpft`} info="bayes" n={t.games} />
      <Stat
        label="Combo-Elo"
        value={ex ? fmtElo(ex.now) : '–'}
        tone={ex ? 'text-ink' : 'text-dim'}
        sub={ex ? `± ${fmtElo(ex.rd)} · Rang ${ex.rank}/${ex.of}${ex.provisional ? ' · vorläufig' : ''}` : 'noch keine Partie'}
        info="comboElo"
        n={ex?.games}
      />
      <Stat
        label="Elo-Trend"
        value={trend.n ? `${fmtSigned(trend.sum, 1)}` : '–'}
        tone={trend.n ? signTone(trend.sum) : 'text-dim'}
        sub={trend.n > 1 ? `Combo-Elo, letzte ${trend.n} Partien` : trend.n ? 'Combo-Elo, 1 Partie' : 'noch keine Partie'}
        info="comboElo"
        n={trend.n}
      />
    </div>
  );
}

/* ----------------------------------------------------------- Karriere */

/** Werte nach jeder Partie um den Startpunkt ergänzen: Jede Wertung beginnt direkt vor ihrer ersten Partie beim Startwert. */
export function fromStart(after: readonly (number | null)[], start: number): (number | null)[] {
  const out: (number | null)[] = [null, ...after];
  const first = after.findIndex((x) => x !== null);
  if (first >= 0) out[first] = start;
  return out;
}

function CareerCard({ p, start, rd0 }: { p: Profile; start: number; rd0: number }) {
  const [band, setBand] = useState(false);
  const series: LineSeries[] = [];
  if (p.elo.combo)
    series.push({
      id: 'x',
      label: 'Combo-Elo',
      short: 'Combo',
      color: CH.gold,
      width: 3,
      values: fromStart(p.timeline.map((x) => x.combo), start),
      band: band ? fromStart(p.timeline.map((x) => x.comboRd), rd0) : undefined,
      area: true,
      origin: true,
    });
  if (p.elo.wizard) series.push({ id: 'w', label: 'Wizard-Elo', short: 'Wiz', color: CH.wiz, width: 2, values: fromStart(p.timeline.map((x) => x.wiz), start), origin: true });
  if (p.elo.canasta) series.push({ id: 'c', label: 'Canasta-Elo', short: 'Can', color: CH.can, width: 2, values: fromStart(p.timeline.map((x) => x.can), start), origin: true });
  return (
    <Card
      className={TWO}
      jump="Elo"
      title="Elo-Karriere"
      info="comboElo"
      n={p.timeline.length}
      subtitle={`Alle Wertungen beginnen bei ${start} · x = eigene Partien${band ? ' · Band = Combo ± σ' : ''}`}
      actions={
        p.elo.combo ? (
          <button type="button" aria-pressed={band} onClick={() => setBand((b) => !b)} className={cx('press hit-y min-h-9 rounded-full px-3 text-xs font-semibold', band ? 'btn bg-raised text-ink' : 'bg-surface text-muted')}>
            ± σ zeigen
          </button>
        ) : undefined
      }
    >
      {series.length ? (
        <LineChart
          series={series}
          height={260}
          refLines={[{ y: start, label: `Start ${start}` }]}
          xLabel={(i) => (i ? `#${i}` : 'Start')}
          tipTitle={(i) => {
            const x = p.timeline[i - 1];
            return x ? `#${x.idx} · ${fmtDate(x.t)} · ${x.type === 'wizard' ? 'Wizard' : 'Canasta'}` : 'Start';
          }}
          tipFormat={(v) => fmtElo(v)}
          yFormat={(v) => fmtElo(v)}
          bandLabel="± σ"
          ariaLabel={`Elo-Verlauf Combo, Wizard und Canasta über alle Partien des Spielers, Beginn bei ${start}, Combo mit Unsicherheitsband`}
        />
      ) : (
        <p className="py-6 text-center text-sm text-dim">Noch keine Elo-Historie</p>
      )}
    </Card>
  );
}

/** Elo 4.0 je Wertung: Rating ± σ, Rang, Peak und Position in der Gruppe (Strip-Plot). */
function EloProfileCard({ p, prep, now, players }: { p: Profile; prep: Prepared; now: number; players: Map<string, Player> }) {
  const active = (pid: string) => pid === p.playerId || (!!players.get(pid) && !players.get(pid)!.archived);
  const tracks = ELO_TRACKS.map((t) => ({ ...t, s: t.key === 'combo' ? p.elo.combo : t.key === 'wizard' ? p.elo.wizard : p.elo.canasta })).filter((t) => t.s);
  const color = players.get(p.playerId)?.color ?? CH.ink;
  return (
    <Card className="md:col-span-2 xl:col-span-1" title="Elo 4.0" info="eloSigma" n={p.elo.combo?.games} subtitle="Rating ± σ · Strich = andere Spieler · Balken = deine 68 % / 95 %">
      {tracks.length ? (
        <div className="flex flex-col gap-4">
          {tracks.map((t) => {
            const s = t.s!;
            const group = eloLadder(prep, t.key, now, active);
            const me = group.find((g) => g.playerId === p.playerId);
            const lo95 = s.now - CI95 * s.rd;
            const hi95 = s.now + CI95 * s.rd;
            const ticks = niceTicks(Math.min(lo95, ...group.map((g) => g.r)), Math.max(hi95, ...group.map((g) => g.r)), 3);
            const d0 = ticks[0]!;
            const d1 = ticks[ticks.length - 1]!;
            const pos = (v: number) => ((Math.max(d0, Math.min(d1, v)) - d0) / Math.max(1e-9, d1 - d0)) * 100;
            return (
              <div key={t.key}>
                <div className="flex items-baseline gap-2">
                  <span className="flex items-center gap-1 text-[13px] font-semibold text-ink">
                    {t.label}-Elo <InfoTip k={t.info} n={s.games} />
                  </span>
                  {s.provisional && <Badge tone="warn">vorläufig</Badge>}
                  <Num value={s.now} format={fmtElo} className="num ml-auto text-[22px] leading-none" />
                  <span className="text-xs text-dim tnum">± {fmtElo(s.rd)}</span>
                </div>
                <div className="relative mt-1.5 h-7" role="img" aria-label={`${t.label}-Elo ${Math.round(s.now)} ± ${Math.round(s.rd)}, Rang ${s.rank} von ${s.of}, 95-%-Bereich ${Math.round(lo95)} bis ${Math.round(hi95)}`}>
                  <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2" style={{ background: CH.grid }} />
                  <span className="absolute inset-y-1 border-l border-dashed" style={{ left: `${pos(prep.eloStart)}%`, borderColor: CH.axis }} />
                  {group
                    .filter((g) => g.playerId !== p.playerId)
                    .map((g) => (
                      <span key={g.playerId} title={`${players.get(g.playerId)?.name ?? '?'}: ${Math.round(g.r)}`} className="absolute top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${pos(g.r)}%`, background: CH.ink2, opacity: 0.55 }} />
                    ))}
                  <span className="absolute top-1/2 h-[2px] -translate-y-1/2 rounded-full" style={{ left: `${pos(lo95)}%`, width: `${pos(hi95) - pos(lo95)}%`, background: color, opacity: 0.45 }} />
                  <span className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full" style={{ left: `${pos(s.now - s.rd)}%`, width: `${pos(s.now + s.rd) - pos(s.now - s.rd)}%`, background: color, opacity: 0.55 }} />
                  <span
                    className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{ left: `${pos(s.now)}%`, background: s.provisional ? CH.surface : color, border: `2px solid ${s.provisional ? color : CH.surface}`, boxShadow: `0 0 0 1px ${color}` }}
                  />
                </div>
                <div className="mt-0.5 flex justify-between text-2xs text-dim tnum" aria-hidden="true">
                  <span>{fmtElo(d0)}</span>
                  <span>{fmtElo(d1)}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted tnum">
                  <span>
                    Rang <b className="text-ink">{s.rank}</b>/{s.of}
                  </span>
                  <span>Peak {fmtElo(s.peak)}</span>
                  <span>{count(s.games, 'Partie', 'Partien')}</span>
                  {learnFactor(s.rd, prep.eloParams) >= EINSPIEL_SHOW && (
                    <span title="Einspielphase: Die Einstufung ist noch unsicher, deshalb zählt die nächste Partie mehr">
                      Einspielphase: nächste Partie <b className="text-ink">{fmtLambda(learnFactor(s.rd, prep.eloParams))}</b>
                    </span>
                  )}
                  {me?.nextId && me.pNext !== null && (
                    <span>
                      stärker als {players.get(me.nextId)?.name ?? '?'}: <b className="text-ink">{fmtPct(me.pNext * 100, 0)}</b>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-dim">Noch keine Elo-Historie</p>
      )}
    </Card>
  );
}

function PlacesCard({ p }: { p: Profile }) {
  const max = Math.max(1, ...p.placeDist.map((d) => d.total));
  const avgPlace = p.games.length ? p.games.reduce((a, g) => a + g.place, 0) / p.games.length : 0;
  return (
    <Card title="Platzierungen" info="placeDist" n={p.games.length} subtitle={`Ø Platz ${fmtNum(avgPlace, 2)} · Wettkampf-Platz (1-1-3)`}>
      <div className="flex flex-col gap-2.5">
        {p.placeDist.map((d) => (
          <div key={d.place} className="grid grid-cols-[2.25rem_1fr_3.5rem] items-center gap-2">
            <PlaceMedal place={d.place} size={30} />
            <div className="relative h-6 overflow-hidden rounded-full bg-black/25 shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)]">
              <div className="bar-grow absolute inset-y-0 left-0 flex overflow-hidden rounded-full" style={{ width: `${(d.total / max) * 100}%` }}>
                {d.wizard > 0 && (
                  <div
                    className="h-full bg-wiz"
                    style={{
                      width: `${(d.wizard / Math.max(1, d.total)) * 100}%`,
                    }}
                    title={`${d.wizard}× Wizard`}
                  />
                )}
                {d.canasta > 0 && (
                  <div
                    className="h-full border-l-2 border-panel bg-can"
                    style={{
                      width: `${(d.canasta / Math.max(1, d.total)) * 100}%`,
                    }}
                    title={`${d.canasta}× Canasta`}
                  />
                )}
              </div>
            </div>
            <span className="num text-right text-base">
              {d.total}
              <span className="ml-0.5 text-xs font-normal text-muted">×</span>
            </span>
          </div>
        ))}
        <div className="mt-1 flex items-center gap-3 text-2xs text-dim">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-wiz" /> Wizard
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-can" /> Canasta
          </span>
        </div>
      </div>
    </Card>
  );
}

function FormCard({ p, color }: { p: Profile; color: string }) {
  const f = p.form;
  if (!f || f.n < 2) return null;
  const state = f.status === 'hot' ? 'Topform' : f.status === 'cold' ? 'Formtief' : f.ready ? 'im Rahmen' : 'noch offen';
  return (
    <Card className={TWO} jump="Form" title="Formkurve" info="form" n={f.n} subtitle={`Start bei ${FORM_START} · jetzt ${fmtNum(f.now, 0)} (${state}) · Punkte zeigen einzelne Partien`}>
      <LineChart
        series={[
          { id: 'form', label: 'Form', short: fmtNum(f.now, 0), color, values: f.curve.map((x) => x.value), area: true },
          { id: 'game', label: 'Einzelpartie', color, values: f.curve.map((x) => x.perf), dots: true },
        ]}
        height={230}
        legend={false}
        yDomain={[0, 100]}
        refLines={[{ y: FORM_START, label: 'wie erwartet' }]}
        xLabel={(i) => (i ? `#${i}` : 'Start')}
        tipTitle={(i) => {
          const x = p.timeline[i - 1];
          return x ? `#${x.idx} · ${fmtDate(x.t)}` : 'Start';
        }}
        tipFormat={(v) => fmtNum(v, 0)}
        ariaLabel="Formkurve: beginnt bei 50, jede Partie zieht sie zur Leistung in dieser Partie"
      />
    </Card>
  );
}

function RateRow({ label, rc, color, info }: { label: string; rc: { n: number; wins: number; rate: number }; color: string; info?: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,8.5rem)_1fr_4.5rem] items-center gap-2 text-sm">
      <span className="flex items-center gap-1 truncate text-muted">
        {label}
        {info}
      </span>
      <MiniBar value={rc.n ? rc.rate : 0} max={100} color={color} />
      <span className="text-right font-semibold tnum">
        {rc.n ? fmtPct(rc.rate, 0) : '–'}
        <span className="block text-2xs font-normal text-dim">n={rc.n}</span>
      </span>
    </div>
  );
}

/** Ab so vielen Beobachtungen lohnt sich ein Blick auf Quoten; darunter steht nur, wie viel noch fehlt. */
const RHYTHM_MIN = 4;

/** Einordnung gegen die Zufallsspanne: erst außerhalb wird aus einer Zahl eine Aussage */
function Verdict({ real, children, band, unit }: { real: boolean; children: ReactNode; band: number; unit: string }) {
  return (
    <p className="text-xs leading-relaxed text-muted">
      {children}{' '}
      <span className="text-dim">
        {real ? 'Das ist mehr als Zufall' : 'Das kann noch Zufall sein'} (Spanne ±{fmtNum(band, 0)} {unit}).
      </span>
    </p>
  );
}

function RhythmCard({ p, color }: { p: Profile; color: string }) {
  const m = p.momentum;
  const c = p.nightCurve;
  const s = p.surprise;
  const mn = m ? m.afterWin.n + m.afterLoss.n : 0;
  if (!mn && !c && !s) return null;
  const mBoth = !!m && m.afterWin.n > 0 && m.afterLoss.n > 0 && mn >= RHYTHM_MIN;
  const mBand = mBoth ? rateDiffBand(m!.afterWin.rate, m!.afterWin.n, m!.afterLoss.rate, m!.afterLoss.n) : NaN;
  const curveOk = !!c && c.n >= RHYTHM_MIN;
  const heading = 'flex items-center gap-1 label';
  return (
    <Card jump="Rhythmus" title="Rhythmus & Psychologie" subtitle="Elo-Erwartung, Momentum, Abend-Verlauf">
      <div className="flex flex-col gap-4">
        {s && s.n > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className={heading}>
              Elo-Erwartung <InfoTip k="surprise" n={s.n} />
            </div>
            <div className="flex items-baseline gap-2 text-sm">
              <span className="text-muted">erwartet</span>
              <span className="font-semibold tnum">{fmtPct(s.expected, 0)}</span>
              <span className="text-dim">→</span>
              <span className="text-muted">erreicht</span>
              <span className="font-semibold tnum">{fmtPct(s.actual, 0)}</span>
              <span className={cx('ml-auto font-bold tnum', Math.abs(s.delta) > s.band ? signTone(s.delta) : 'text-ink')}>{fmtSigned(s.delta, 0)} pp</span>
            </div>
            <Verdict real={Math.abs(s.delta) > s.band} band={s.band} unit="pp">
              Anteil geschlagener Gegner in {count(s.n, 'Partie', 'Partien')}, verglichen mit den Elo-Werten davor.
            </Verdict>
          </div>
        )}
        {m && mn > 0 && (
          <div className="flex flex-col gap-2">
            <div className={heading}>
              Momentum (gleicher Abend) <InfoTip k="momentum" n={mn} />
            </div>
            {mBoth ? (
              <>
                <RateRow label="nach einem Sieg" rc={m.afterWin} color={CH.pos} />
                <RateRow label="nach Nicht-Sieg" rc={m.afterLoss} color="#64748B" />
                <Verdict real={Math.abs(m.delta) > mBand} band={mBand} unit="pp">
                  Unterschied <span className="font-semibold text-ink tnum">{fmtSigned(m.delta, 0)} pp</span>.
                </Verdict>
              </>
            ) : (
              <p className="text-xs leading-relaxed text-dim">
                Bisher {count(mn, 'Folgepartie', 'Folgepartien')} am selben Abend. Für einen Vergleich braucht es mindestens {RHYTHM_MIN}, darunter nach Sieg und nach Nicht-Sieg.
              </p>
            )}
          </div>
        )}
        {c && (
          <div className="flex flex-col gap-2">
            <div className={heading}>
              Abend-Verlauf <InfoTip k="nightCurve" n={c.n} />
              {curveOk && (
                <span className="ml-auto normal-case tracking-normal">
                  <Badge tone={!curveIsReal(c) ? 'muted' : c.slope > 0 ? 'pos' : 'neg'}>{curveLabel(c)}</Badge>
                </span>
              )}
            </div>
            {curveOk ? (
              <>
                <div className="grid grid-cols-4 items-end gap-2">
                  {c.slots.map((sl) => (
                    <div key={sl.slot} className="flex flex-col items-center gap-1">
                      <span className="text-xs font-semibold tnum">{sl.n ? fmtNum(sl.placement, 0) : '–'}</span>
                      <div className="flex h-20 w-full items-end overflow-hidden rounded-lg bg-surface">
                        <div
                          className="bar-rise w-full rounded-t-md"
                          style={{
                            height: `${sl.n ? Math.max(4, sl.placement) : 0}%`,
                            background: sl.n ? color : 'transparent',
                            opacity: sl.n ? 0.4 + 0.6 * Math.min(1, sl.n / 6) : 1,
                          }}
                        />
                      </div>
                      <span className="text-2xs text-dim">{sl.slot === 4 ? '4.+' : `${sl.slot}.`} Partie</span>
                      <span className="text-2xs text-dim tnum">n={sl.n}</span>
                    </div>
                  ))}
                </div>
                {c.nights >= CURVE_MIN_NIGHTS ? (
                  <Verdict real={curveIsReal(c)} band={c.band} unit="Punkte">
                    Trend <span className="font-semibold text-ink tnum">{fmtSigned(c.slope, 0)}</span> Platz-Score-Punkte je weiterer Partie des Abends.
                  </Verdict>
                ) : (
                  <p className="text-xs leading-relaxed text-muted">Bisher erst ein Abend mit mehreren Partien. Ob es ein Muster gibt, zeigt sich ab dem zweiten.</p>
                )}
              </>
            ) : (
              <p className="text-xs leading-relaxed text-dim">Bisher {count(c.n, 'Partie', 'Partien')} an Abenden mit mehreren Partien. Der Verlauf erscheint ab {RHYTHM_MIN}.</p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------- Wizard */

/** Vergleich mit den eigenen übrigen Runden; Farbe erst, wenn er über die Zufallsspanne hinausgeht. */
const kAdjStat = (x: KAdjResult, when: string) =>
  x.n < K_ADJ_MIN
    ? { value: '–', tone: 'text-dim', sub: `${when}: erst ${count(x.n, 'Runde', 'Runden')}` }
    : { value: `${fmtSigned(x.delta, 0)} pp`, tone: Math.abs(x.delta) > x.band ? signTone(x.delta) : 'text-ink', sub: `${when} · Zufall ±${fmtNum(x.band, 0)} · n=${x.n}` };

function WizardBlock({ p, color, players }: { p: Profile; color: string; players: Map<string, Player> }) {
  const w = p.wizard;
  if (!w) return null;
  const g = p.wizardGlobal;
  const bids = (() => {
    const out: { label: string; n: number; hits: number }[] = [];
    let tail = { n: 0, hits: 0 };
    for (const b of p.bidDist) {
      if (b.bid >= 8) tail = { n: tail.n + b.n, hits: tail.hits + b.hits };
      else out.push({ label: String(b.bid), n: b.n, hits: b.hits });
    }
    if (tail.n) out.push({ label: '8+', ...tail });
    return out;
  })();
  const maxBidN = Math.max(1, ...bids.map((b) => b.n));
  const dna = p.dna;
  const phases = p.phases.players.get(p.playerId);
  return (
    <>
      <SectionHeader jump="Wizard" icon={<IconWand size={20} />} title="Wizard" sub={`${w.games} ${w.games === 1 ? 'Partie' : 'Partien'} · ${fmtInt(w.rounds)} Runden`} tone="bg-wiz/15 text-wizink" aside={p.record.wizard && <RecordNum r={p.record.wizard} className="text-2xl" />} />
      <SectionGrid>
        <PhaseProfileCard className={WIDE} r={phases} table={p.phases.table} group={[...p.phases.players.values()]} />
        <Card className={TWO} title="Ansage-Profil" accent="wiz" n={w.rounds} subtitle={`Vergleich: Tisch-Schnitt ${fmtPct(g.hitRate, 1)} Hit-Rate`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <Stat
              label="Hit-Rate"
              value={fmtPct(w.hit.rate, 1)}
              sub={`CI ${fmtNum(w.hit.ci.lo, 0)}–${fmtNum(w.hit.ci.hi, 0)} % · Tisch ${fmtNum(g.hitRate, 0)}`}
              tone={g.hitRate < w.hit.ci.lo ? 'text-pos' : g.hitRate > w.hit.ci.hi ? 'text-neg' : 'text-ink'}
              info="hitRate"
              n={w.rounds}
            />
            <Stat label="Aggressivität" value={fmtNum(w.aggression, 0)} sub="100 = fairer Anteil" info="aggression" n={w.rounds} />
            <Stat label="MSE" value={fmtSigned(w.mse, 2)} sub={w.mse < -0.1 ? 'eher Overbidder' : w.mse > 0.1 ? 'eher Underbidder' : 'neutral'} info="mse" n={w.rounds} />
            <Stat label="MAE" value={fmtNum(w.mae, 2)} sub="Ø Stiche daneben" info="mae" n={w.rounds} />
            <Stat label="Ø Pkt / Runde" value={fmtNum(w.avgPerRound, 1)} sub={`Tisch-Median ${fmtNum(g.medianPpr, 1)}`} info="perRound" n={w.rounds} />
            <Stat label="Volatilität σ" value={fmtNum(w.volatility, 1)} sub={`RAE ${fmtNum(w.rae, 2)}`} info="volatility" n={w.rounds} />
            <Stat label="WPA / Partie" value={`${fmtSigned(w.wpa.perGame * 100, 1)} pp`} tone={signTone(w.wpa.perGame)} sub={`Clutch Σ ${fmtSigned(w.wpa.clutch * 100, 0)} pp`} info="wpa" n={w.games} />
            <Stat label="Clutch-Hit-Rate" value={w.clutch.n ? fmtPct(w.clutch.rate, 0) : '–'} sub={`letzte 3 Runden · Tisch ${fmtPct(g.clutchRate, 0)} · n=${w.clutch.n}`} info="clutch" n={w.clutch.n} />
            <Stat
              label="Lead-Conversion"
              value={w.leadConversion.n ? fmtPct(w.leadConversion.rate, 0) : '–'}
              sub={`${w.leadConversion.wins}/${w.leadConversion.n} Halbzeit-Führungen`}
              info="leadConversion"
              n={w.leadConversion.n}
            />
            <Stat
              label="Tilt Δ"
              {...kAdjStat(w.tilt, 'nach Bad Beat')}
              info="tilt"
              n={w.tilt.n}
            />
            <Stat
              label="Geber-Fluch Δ"
              {...kAdjStat(w.dealerCurse, 'gesperrt')}
              info="dealerCurse"
              n={w.dealerCurse.n}
            />
            <Stat label="Höchster Endstand" value={fmtInt(w.high)} sub={`Ø ${fmtNum(w.avgFinal, 0)} · Median ${fmtNum(w.medianFinal, 0)}`} info="avgFinal" n={w.games} />
          </div>
        </Card>
        <Card title="Hit-Rate nach Kartenzahl" info="byK" n={w.rounds} accent="wiz" subtitle="Balken = du · weiße Marke = Tisch-Schnitt">
          <div className="flex flex-col gap-3">
            {p.byK.map((b) => {
              // Farbe nur, wenn der Tisch-Schnitt außerhalb des 95-%-Bereichs der eigenen Quote liegt
              const ci = wilson(b.hits, b.n);
              const tone = !b.n ? 'text-dim' : b.groupRate < ci.lo ? 'text-pos' : b.groupRate > ci.hi ? 'text-neg' : 'text-ink';
              return (
                <div key={b.band} className="grid grid-cols-[4.25rem_1fr_5.5rem] items-center gap-2 text-sm">
                  <span className="text-muted tnum">{b.label}</span>
                  <MiniBar value={b.n ? b.rate : 0} max={100} color={color} ghost={b.groupRate} />
                  <span className="text-right tnum">
                    <span className={cx('font-semibold', tone)}>{b.n ? fmtPct(b.rate, 0) : '–'}</span>
                    <span className="block text-2xs text-dim">
                      Tisch {fmtNum(b.groupRate, 0)} · n={b.n}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
        <SpecialProfileCard className={WIDE} s={p.special} />
        <Card className={dna ? 'xl:col-span-2' : 'xl:col-span-3'} title="Ansage-Verteilung" info="bidDist" n={w.rounds} accent="wiz" subtitle="Höhe = wie oft angesagt · heller Teil = davon getroffen">
          <div className="flex h-44 items-end gap-1.5">
            {bids.map((b) => (
              <div key={b.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <span className="text-2xs font-semibold text-muted tnum">{b.n ? `${fmtNum((b.hits / b.n) * 100, 0)}%` : ''}</span>
                <div className="relative w-full overflow-hidden rounded-t-md bg-wiz/25" style={{ height: `${Math.max(2, (b.n / maxBidN) * 112)}px` }} title={`Ansage ${b.label}: ${b.n}× · ${b.hits} getroffen`}>
                  <div className="bar-rise absolute inset-x-0 bottom-0 bg-wiz" style={{ height: `${b.n ? (b.hits / b.n) * 100 : 0}%` }} />
                </div>
                <span className="text-xs font-semibold tnum">{b.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-dim">x = Ansage (Stiche) · Prozent = Trefferquote je Ansage</p>
        </Card>
        {dna && (
          <Card className="md:col-span-2 xl:col-span-1" title="Spieler-DNA" info="dna" subtitle="Perzentile in der Gruppe · grau = Gruppen-Median (50)">
            <Radar
              focusId={p.playerId}
              axes={DNA_AXES.map((a) => ({ key: a.key, label: a.label }))}
              series={[
                {
                  id: 'grp',
                  label: 'Gruppen-Median',
                  color: '#64748B',
                  values: DNA_AXES.map(() => 50),
                },
                {
                  id: p.playerId,
                  label: players.get(p.playerId)?.name ?? '?',
                  color,
                  values: dna.values,
                },
              ]}
              size={300}
              ariaLabel="Spieler-DNA: sechs Perzentil-Achsen im Vergleich zum Gruppen-Median"
            />
          </Card>
        )}
      </SectionGrid>
    </>
  );
}

/* ------------------------------------------------------------- Canasta */

function CanastaBlock({ p, players }: { p: Profile; players: Map<string, Player> }) {
  const c = p.canasta;
  if (!c) return null;
  const g = p.canastaGlobal;
  const bdKeys = BREAKDOWN_KEYS.filter((k) => k !== 'wild' || c.breakdownPerHand.wild !== 0);
  // Farbe nur, wenn der Abstand zum Tisch größer ist als die Zufallsspanne des eigenen Schnitts
  const handBand = c.hands >= 2 ? (1.96 * c.sdPerHand) / Math.sqrt(c.hands) : Infinity;
  return (
    <>
      <SectionHeader jump="Canasta" icon={<IconCards size={20} />} title="Canasta" sub={`${count(c.games, 'Partie', 'Partien')} · ${count(c.hands, 'Hand', 'Hände')}${c.detailedHands ? ` · ${fmtInt(c.detailedHands)} im Detail erfasst` : ''}`} tone="bg-can/15 text-can" aside={p.record.canasta && <RecordNum r={p.record.canasta} className="text-2xl" />} />
      <SectionGrid>
        <Card className={WIDE} title="Canasta-Profil" accent="can" n={c.hands} subtitle={`Vergleich: Tisch-Schnitt ${fmtNum(g.avgPerHand, 0)} Pkt. / Hand`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <Stat
              label="Pkt / Hand"
              value={fmtNum(c.avgPerHand, 0)}
              sub={`Median ${fmtNum(c.medianPerHand, 0)} · σ ${fmtNum(c.sdPerHand, 0)}`}
              tone={Math.abs(c.avgPerHand - g.avgPerHand) > handBand ? signTone(c.avgPerHand - g.avgPerHand) : 'text-ink'}
              info="perHand"
              n={c.hands}
            />
            <Stat label="Einzel / Team" value={`${c.single.games ? fmtPct(c.single.rate, 0) : '–'} / ${c.team.games ? fmtPct(c.team.rate, 0) : '–'}`} sub={[c.single.games && `Einzel ${recordText(p.record.canasta!.single)}`, c.team.games && `Team ${recordText(p.record.canasta!.team)}`].filter(Boolean).join(' · ')} info="recordCanasta" n={c.games} />
            <Stat label="Pace" value={c.pace.n ? fmtNum(c.pace.avg, 1) : '–'} sub={`Hände bis Ziel · n=${c.pace.n}`} info="pace" n={c.pace.n} />
            <Stat label="Negativ-Hände" value={fmtPct(c.negRate, 0)} sub="Hände unter null" info="negRate" n={c.hands} />
            {c.detailedHands > 0 && (
              <>
                <Stat label="Purity" value={fmtPct(c.purity, 0)} sub={`${c.pureCount} rein · ${c.mixedCount} gemischt`} info="purity" n={c.detailedHands} />
                <Stat label="Going-Out" value={fmtPct(c.goOutRate, 0)} sub={`verdeckt ${fmtPct(c.concealedRate, 0)}`} info="goOut" n={c.detailedHands} />
                <Stat label="Caught Heavy" value={c.caughtHeavy.n ? `−${fmtNum(c.caughtHeavy.avg, 0)}` : '–'} sub={`Ø wenn Gegner ausmacht · n=${c.caughtHeavy.n}`} info="caughtHeavy" n={c.caughtHeavy.n} />
              </>
            )}
            <Stat
              label="Höchste Hand"
              value={c.biggestHand ? fmtInt(c.biggestHand.value) : '–'}
              sub={c.biggestComeback ? `Comeback ${fmtInt(c.biggestComeback.value)} Pkt.` : 'kein Comeback-Sieg'}
              info="perHand"
              n={c.hands}
            />
          </div>
        </Card>
        {c.detailedHands > 0 && (
          <Card className={p.partners.length > 0 ? 'xl:col-span-2' : WIDE} title="Score-Anatomie je Hand" info="anatomy" n={c.detailedHands} accent="can" subtitle="Woher deine Punkte kommen (Ø je Detail-Hand)">
            <StackedHBar
              rows={[
                {
                  id: p.playerId,
                  label: players.get(p.playerId)?.name ?? '?',
                  segs: bdKeys.map((k) => ({
                    key: k,
                    label: BREAKDOWN_LABEL[k],
                    value: c.breakdownPerHand[k],
                    color: BD_COLORS[k],
                  })),
                  total: bdKeys.reduce((a, k) => a + c.breakdownPerHand[k], 0),
                },
              ]}
              legend={bdKeys.map((k) => ({
                key: k,
                label: BREAKDOWN_LABEL[k],
                color: BD_COLORS[k],
              }))}
              ariaLabel="Score-Anatomie: Ø Beiträge je Hand"
            />
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              {bdKeys.map((k) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: BD_COLORS[k] }} />
                    {BREAKDOWN_LABEL[k]}
                  </span>
                  <span className="font-semibold tnum">{fmtSigned(c.breakdownPerHand[k], 0)}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
        {p.partners.length > 0 && (
          <Card className={c.detailedHands > 0 ? undefined : WIDE} title="Partner im Team" info="partners" n={p.partners.reduce((a, x) => a + x.games, 0)} accent="can" subtitle="Team-Canasta: Bilanz je Partner">
            <div className="flex flex-col divide-y divide-line/60">
              {p.partners.map((x) => (
                <div key={x.id} className="flex min-h-14 items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1">
                    <PlayerLabel wrap id={x.id} player={players.get(x.id)} n={x.games} sub={`${count(x.games, 'Partie', 'Partien')} · Ø ${fmtNum(x.avgPerHand, 0)} je Hand`} />
                  </span>
                  <span className="w-16 sm:w-24">
                    <Meter value={x.winRate} tone="bg-can" />
                  </span>
                  <span className="w-16 text-right">
                    <span className="block text-sm font-semibold tnum">{fmtPct(x.winRate, 0)}</span>
                    <span className={cx('block text-2xs tnum', x.hands < LIFT_MIN_HANDS ? 'text-dim' : signTone(x.lift))}>Lift {fmtSigned(x.lift, 0)}</span>
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </SectionGrid>
    </>
  );
}

/* -------------------------------------------------------------- Gegner */

function OpponentHighlight({ label, tone, row, players, onOpen, icon }: { label: string; tone: 'pos' | 'neg'; row: Profile['nemesis']; players: Map<string, Player>; onOpen: (c: H2HCell) => void; icon: ReactNode }) {
  if (!row) return null;
  const pl = players.get(row.id);
  const c = row.cell;
  return (
    <button
      type="button"
      onClick={() => onOpen(c)}
      className="press relative flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl p-3 text-left shadow-[inset_0_1px_0_0_rgb(255_255_255/0.14)]"
      style={{ background: `linear-gradient(115deg, color-mix(in oklab, ${pl?.color ?? '#64748B'} 46%, var(--color-panel)), color-mix(in oklab, ${pl?.color ?? '#64748B'} 12%, var(--color-panel)))` }}
    >
      <PlayerCard player={pl} width={46} foot={null} className="-my-0.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className={cx('flex items-center gap-1 text-xs font-semibold', tone === 'neg' ? 'text-neg' : 'text-pos')}>
          {icon} {label}
        </span>
        <span className="mt-0.5 block truncate text-base font-bold">{pl?.name ?? '?'}</span>
      </span>
      <span className="text-right">
        <RecordNum r={c} className="block text-lg leading-tight" />
        <span className={cx('block text-xs tnum', tone === 'neg' ? 'text-neg' : 'text-pos')}>{fmtSigned(c.balance * 100, 0)} %</span>
      </span>
    </button>
  );
}

function OpponentsCard({ p, players, onOpen }: { p: Profile; players: Map<string, Player>; onOpen: (c: H2HCell) => void }) {
  if (!p.opponents.length) return null;
  return (
    <Card className={TWO} title="Gegner-Bilanz" info="h2h" n={p.opponents.reduce((a, o) => a + o.cell.n, 0)} subtitle="Nur Partien als Gegner · antippen für das Duell im Detail">
      {(p.nemesis || p.favorite) && (
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <OpponentHighlight label="Angstgegner" tone="neg" row={p.nemesis} players={players} onOpen={onOpen} icon={<IconSwords size={15} />} />
          <OpponentHighlight label="Lieblingsgegner" tone="pos" row={p.favorite} players={players} onOpen={onOpen} icon={<IconTrophy size={15} />} />
        </div>
      )}
      <div className="flex flex-col divide-y divide-line/60">
        {p.opponents.map((o) => {
          const c = o.cell;
          const pctW = (c.w / c.n) * 100;
          const pctT = (c.t / c.n) * 100;
          return (
            <div
              key={o.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(c)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen(c)}
              className="press grid min-h-14 cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 py-2.5 hover:bg-raised/40 sm:grid-cols-[38%_minmax(0,1fr)_5rem_auto] sm:py-1.5"
            >
              <span className="min-w-0">
                <PlayerLabel wrap id={o.id} player={players.get(o.id)} n={c.n} sub={`${count(c.n, 'Duell', 'Duelle')}${c.streak.len >= 2 ? ` · ${c.streak.len} ${c.streak.kind === 'W' ? 'Siege' : c.streak.kind === 'L' ? 'Niederlagen' : 'Remis'} in Folge` : ''}`} />
              </span>
              <span className="order-last col-span-full flex h-2 overflow-hidden rounded-full bg-neg/70 sm:order-none sm:col-span-1 sm:h-3" aria-hidden="true">
                <span className="bar-grow h-full bg-pos" style={{ width: `${pctW}%` }} />
                <span className="h-full bg-line2" style={{ width: `${pctT}%` }} />
              </span>
              <span className="text-right">
                <RecordNum r={c} className="block text-[15px]" />
                <span className={cx('block text-2xs tnum', c.n < 5 ? 'text-dim' : signTone(c.balance))}>{fmtSigned(c.balance * 100, 0)} %</span>
              </span>
              <IconChevronRight size={16} className="shrink-0 text-dim" />
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------- Erfolge */

/** Medaille mit Zeichen; offene Erfolge sind mattes Metall mit einem Ring für den Fortschritt */
function AchievementMedal({ a, size }: { a: Achievement; size: number }) {
  const Icon = ACH_ICON[a.icon];
  const r = size / 2 + 3;
  const c = 2 * Math.PI * r;
  const shown = !a.unlocked && a.progress > 0;
  return (
    <span className="relative inline-flex" style={{ width: size + 12, height: size + 12, padding: 6 }}>
      {shown && (
        <svg className="absolute inset-0" width={size + 12} height={size + 12} viewBox={`${-size / 2 - 6} ${-size / 2 - 6} ${size + 12} ${size + 12}`} aria-hidden="true">
          <circle r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth={3} />
          <circle r={r} fill="none" stroke="var(--color-muted)" strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(Math.min(1, a.progress) * c).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90)" className="ring-draw" />
        </svg>
      )}
      <Medal tier={a.unlocked ? medalTier(a.rarity) : 'aus'} size={size} className={a.unlocked ? 'medal-lit' : undefined}>
        <Icon size={24} />
      </Medal>
    </span>
  );
}

const TIER_TEXT = { gold: 'Gold: selten', silber: 'Silber', bronze: 'Bronze', aus: 'noch offen' } as const;

function AchievementsCard({ list, className = WIDE }: { list: Achievement[]; className?: string }) {
  const [showLocked, setShowLocked] = useState(true);
  const [open, setOpen] = useState<Achievement | null>(null);
  const unlocked = list.filter((a) => a.unlocked).sort((a, b) => a.rarity - b.rarity);
  const locked = list.filter((a) => !a.unlocked).sort((a, b) => b.progress - a.progress);
  const shown = showLocked ? [...unlocked, ...locked] : unlocked;
  return (
    <Card
      className={className}
      jump="Erfolge"
      title={
        <>
          Erfolge
          <span className="ml-1.5 rounded-full bg-raised px-2 py-0.5 text-xs font-bold text-ink tnum">
            {unlocked.length}/{list.length}
          </span>
        </>
      }
      info="achievements"
      subtitle="Je seltener in der Gruppe, desto edler das Metall · antippen für Details"
      actions={
        <Button size="sm" variant="ghost" onClick={() => setShowLocked((v) => !v)}>
          {showLocked ? 'Nur erreichte' : 'Alle zeigen'}
        </Button>
      }
    >
      <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-black/30 shadow-[inset_0_1px_2px_rgb(0_0_0/0.5)]">
        <div className="bar-grow h-full rounded-full" style={{ width: `${(unlocked.length / Math.max(1, list.length)) * 100}%`, background: 'linear-gradient(90deg, #cf7f49, #c9d3e4 48%, #f2b838)' }} />
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-dim">Noch keine Medaille in der Vitrine</p>
      ) : (
        <ul className="grid grid-cols-3 gap-x-1 gap-y-3 sm:grid-cols-5 xl:grid-cols-7">
          {shown.map((a) => (
            <li key={a.key} className="min-w-0">
              <button
                type="button"
                onClick={() => setOpen(a)}
                aria-label={`${a.title}: ${a.unlocked ? 'erreicht' : a.progressText}`}
                className="press flex h-full w-full flex-col items-center rounded-2xl px-1 py-2 text-center hover:bg-white/4"
              >
                <AchievementMedal a={a} size={62} />
                <span className={cx('mt-1.5 line-clamp-2 text-[13px] leading-tight font-semibold hyphens-auto', a.unlocked ? 'text-ink' : 'text-muted')}>{a.title}</span>
                <span className="mt-0.5 text-2xs text-muted tnum">{a.unlocked ? (a.t !== null ? fmtDate(a.t) : 'erreicht') : a.progressText}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.title ?? ''}
        footer={
          open?.unlocked && open.gameId ? (
            <Button
              variant="primary"
              block
              onClick={() => {
                const id = open.gameId!;
                setOpen(null);
                openGame(id);
              }}
            >
              Partie öffnen
            </Button>
          ) : undefined
        }
      >
        {open && (
          <div className="flex flex-col items-center pb-2 text-center">
            {open.unlocked ? (
              <Showcase
                height={264}
                size={236}
                spec={{ kind: 'medal', metal: medalTier(open.rarity), mark: ACH_MARK[open.icon], back: [open.t !== null ? fmtDate(open.t) : 'erreicht', `${fmtNum(open.rarity, 0)} %`, 'haben ihn'] }}
                label={`Medaille ${open.title}, drehbar`}
                className="w-full"
              />
            ) : (
              <div className="relative flex h-48 w-full items-center justify-center overflow-hidden rounded-3xl bg-black/20">
                <span className="pop-in">
                  <AchievementMedal a={open} size={124} />
                </span>
              </div>
            )}
            <p className="mt-4 max-w-sm text-base leading-snug text-ink">{open.desc}</p>
            <p className="mt-2 text-sm text-muted tnum">
              {open.unlocked
                ? `${TIER_TEXT[medalTier(open.rarity)]} · ${open.t !== null ? `erreicht am ${fmtDate(open.t)}` : 'erreicht'} · ${fmtNum(open.rarity, 0)} % der Gruppe haben ihn`
                : `Noch offen: ${open.progressText}`}
            </p>
          </div>
        )}
      </Sheet>
    </Card>
  );
}

/* --------------------------------------------------- Rekorde & Partien */

function RecordsCard({ p }: { p: Profile }) {
  if (!p.records.length) return null;
  return (
    <Card className="md:col-span-2 xl:col-span-1" jump="Rekorde" title="Persönliche Rekorde" info="personalRecords" n={p.records.length} subtitle="Antippen öffnet die Partie">
      <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2 xl:grid-cols-1">
        {p.records.map((r) => {
          const inner = (
            <>
              {r.type === 'cross' ? (
                <Medal tier="gold" size={32}>
                  <IconStar size={22} strokeWidth={2.4} />
                </Medal>
              ) : (
                <GameTile type={r.type} size={32} />
              )}
              <span className="min-w-0 flex-1">
                <span className="block label">{r.label}</span>
                <span className="line-clamp-2 text-xs text-muted">{[r.sub, r.t !== null ? fmtDate(r.t) : null].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="num shrink-0 text-right text-[17px]">{r.display}</span>
            </>
          );
          return r.gameId ? (
            <button key={r.key} type="button" onClick={() => openGame(r.gameId!)} className="press flex min-h-14 items-center gap-3 border-b border-white/[0.06] py-1.5 text-left">
              {inner}
              <IconChevronRight size={16} className="shrink-0 text-dim" />
            </button>
          ) : (
            <div key={r.key} className="flex min-h-14 items-center gap-3 border-b border-white/[0.06] py-1.5">
              {inner}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function GameLogRow({ g, players }: { g: ProfileGame; players: Map<string, Player> }) {
  const wiz = g.type === 'wizard';
  return (
    <button type="button" onClick={() => openGame(g.gameId)} className="press flex min-h-16 w-full items-center gap-3 py-2 text-left hover:bg-raised/40">
      <PlaceMedal place={g.place} size={42} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <Badge tone={wiz ? 'wiz' : 'can'}>{wiz ? 'Wizard' : 'Canasta'}</Badge>
          <span className="shrink-0 text-xs text-dim tnum">{fmtDate(g.t)}</span>
          {g.partners.length > 0 && <span className="truncate text-xs text-dim">mit {g.partners.map((id) => players.get(id)?.name ?? '?').join(' & ')}</span>}
        </span>
        <span className="mt-0.5 line-clamp-2 text-xs text-muted">
          {g.detail} · gegen {g.opponents.map((id) => players.get(id)?.initials ?? '?').join(', ')}
        </span>
      </span>
      <span className="text-right">
        <span className="num block text-[17px] leading-tight">{fmtInt(g.score)}</span>
        {g.eloDelta !== null ? <span className={cx('block text-2xs font-semibold tnum', signTone(g.eloDelta))}>Elo {fmtSigned(g.eloDelta, 1)}</span> : <span className="block text-2xs text-dim">–</span>}
        {g.comboDelta !== null && <span className="block text-2xs text-dim tnum">Combo {fmtSigned(g.comboDelta, 1)}</span>}
      </span>
      <IconChevronRight size={16} className="shrink-0 text-dim" />
    </button>
  );
}

function GameLogCard({ p, players }: { p: Profile; players: Map<string, Player> }) {
  const [all, setAll] = useState(false);
  const [type, setType] = useState<'all' | 'wizard' | 'canasta'>('all');
  const list = [...p.games].reverse().filter((g) => type === 'all' || g.type === type);
  const shown = all ? list : list.slice(0, 12);
  return (
    <Card
      className={WIDE}
      jump="Partien"
      title="Partien"
      n={list.length}
      subtitle="Neueste zuerst · Medaille = Wettkampf-Platz"
      actions={
        <Segmented
          size="sm"
          value={type}
          onChange={setType}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'wizard', label: 'Wizard' },
            { value: 'canasta', label: 'Canasta' },
          ]}
        />
      }
      bodyClass="py-1"
    >
      {shown.length ? (
        <div className="flex flex-col divide-y divide-line/60">
          {shown.map((g) => (
            <GameLogRow key={g.gameId} g={g} players={players} />
          ))}
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-dim">Keine Partien</p>
      )}
      {list.length > 12 && (
        <div className="py-2">
          <Button size="sm" variant="ghost" block onClick={() => setAll((v) => !v)}>
            {all ? 'Weniger anzeigen' : `Alle ${list.length} Partien anzeigen`}
          </Button>
        </div>
      )}
    </Card>
  );
}

/* --------------------------------------------------------------- Screen */

export function PlayerProfile({ id }: { id: string }) {
  const players = usePlayerMap();
  const bayesM = useStore((s) => s.settings.bayesM);
  const { prep, bundle, ach } = useCrossBundle();
  const player = players.get(id);
  const stored = useStore((s) => s.players.find((p) => p.id === id));
  const page = useRef<HTMLDivElement>(null);
  const profile = useMemo(() => (player ? playerProfile(prep, bundle, bundle.extras, id, bayesM, ach) : null), [prep, bundle, id, bayesM, ach, player]);
  const [edit, setEdit] = useState(false);
  const [h2h, setH2h] = useState<H2HCell | null>(null);

  if (!player || !profile)
    return (
      <Page title="Spieler" back={() => goBack({ name: 'players' })}>
        <Content>
          <Empty icon={<IconUsers size={32} />} title="Spieler nicht gefunden" hint="Der Spieler wurde gelöscht oder der Link ist veraltet." action={<Button onClick={() => goBack({ name: 'players' })}>Zurück</Button>} />
        </Content>
      </Page>
    );

  const color = player.color;
  return (
    <Page
      title={player.name}
      subtitle="Spielerprofil · alle Partien"
      back={() => goBack({ name: 'players' })}
      actions={
        <Button size="sm" icon={<IconEdit size={16} />} onClick={() => setEdit(true)}>
          Bearbeiten
        </Button>
      }
      shelf={
        profile.totals.games > 0
          ? {
              bar: (
                <div className="mx-auto max-w-[1500px] px-3 pt-1 pb-1 safe-x sm:px-5">
                  <div className="rail mx-auto w-full px-1 pt-1 lg:w-fit lg:min-w-[60%]">
                    <JumpBar root={page} watch={profile} color={color} />
                  </div>
                </div>
              ),
            }
          : undefined
      }
    >
      <Content>
        <div ref={page} className="grid-bento">
          <Hero player={player} p={profile} start={prep.eloStart} />
          {profile.totals.games === 0 ? (
            <div className={WIDE}>
              <Empty icon={<IconTrophy size={32} />} title="Noch keine abgeschlossenen Partien" hint="Sobald eine Partie mit diesem Spieler beendet ist, erscheinen hier Statistiken, Rekorde und Erfolge." />
            </div>
          ) : (
            <>
              <Kpis p={profile} />
              <TrophyCard player={player} games={profile.games} players={players} className={WIDE} />
              <SectionGrid>
                <CareerCard p={profile} start={prep.eloStart} rd0={prep.eloCombo.params.rd0} />
                <EloProfileCard p={profile} prep={prep} now={bundle.now} players={players} />
                <PlacesCard p={profile} />
                <FormCard p={profile} color={color} />
                <RhythmCard p={profile} color={color} />
                <EloSourcesCard playerId={profile.playerId} className={TWO} />
              </SectionGrid>
              <WizardBlock p={profile} color={color} players={players} />
              <CanastaBlock p={profile} players={players} />
              <SectionHeader jump="Duelle" icon={<IconSwords size={20} />} title="Duelle, Erfolge & Rekorde" tone="bg-warn/15 text-warn" />
              <SectionGrid>
                <OpponentsCard p={profile} players={players} onOpen={setH2h} />
                <RecordsCard p={profile} />
                <AchievementsCard list={profile.achievements} />
                <GameLogCard p={profile} players={players} />
              </SectionGrid>
            </>
          )}
          {profile.totals.games === 0 && <AchievementsCard list={profile.achievements} />}
        </div>
      </Content>
      {edit && <PlayerEditor player={stored ?? player} onClose={() => setEdit(false)} />}
      <Sheet open={!!h2h} onClose={() => setH2h(null)} title={h2h ? `${players.get(h2h.a)?.name ?? '?'} vs. ${players.get(h2h.b)?.name ?? '?'}` : ''} wide>
        {h2h && (
          <H2HDetail
            cell={h2h}
            players={players}
            openGame={(gid) => {
              setH2h(null);
              openGame(gid);
            }}
          />
        )}
      </Sheet>
    </Page>
  );
}
