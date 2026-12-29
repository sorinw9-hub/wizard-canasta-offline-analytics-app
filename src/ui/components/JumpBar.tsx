/**
 * Kategorien langer Seiten: Jede Karte mit `jump="…"` (Attribut data-jump) bekommt oben ein Zeichen mit Namen.
 * Antippen scrollt hin, beim Scrollen rollt der Chip mit. Die Leiste liegt im Regal der Seite (`Page shelf`),
 * nie im scrollenden Inhalt: So kann nichts hinter den Namen durchscheinen.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type RefObject } from 'react';
import { calm } from '../motion';
import { haptic } from '../platform';
import {
  IconBid, IconBook, IconBolt, IconCalendar, IconCards, IconChart, IconChevronLeft, IconChevronRight, IconDice, IconDna, IconExit, IconFlag, IconFlame, IconGauge, IconGrid, IconHistory,
  IconHourglass, IconLayers, IconMedal, IconMoon, IconOrb, IconPie, IconPulse, IconRival, IconRocket, IconSeat, IconStar, IconSteps, IconStyle, IconSwords, IconTrend, IconTrophy, IconTrump, IconUsers, IconWizardHat,
} from './icons';
import { shelfEdge } from '../shelf';
import { cx } from './ui';

type Ico = ComponentType<{ size?: number; strokeWidth?: number }>;
/** Zeichen je Kategorie in der Leiste */
export const SECTION_ICON: Record<string, Ico> = {
  Rangliste: IconTrophy,
  Spielphasen: IconHourglass,
  Elo: IconTrend,
  'Elo-Rennen': IconFlag,
  Ansagen: IconBid,
  Kalibrierung: IconGauge,
  Risiko: IconDice,
  Punktewert: IconGrid,
  Sitzplatz: IconSeat,
  Druck: IconBolt,
  Siegchance: IconPie,
  Trumpf: IconTrump,
  Anatomie: IconLayers,
  Ausmachen: IconExit,
  Schwellen: IconSteps,
  Partner: IconUsers,
  DNA: IconDna,
  Spielstil: IconStyle,
  Rekorde: IconBook,
  Duelle: IconSwords,
  Form: IconFlame,
  Spielabende: IconMoon,
  Rivalitäten: IconRival,
  Prognose: IconOrb,
  Allrounder: IconStar,
  Momentum: IconRocket,
  Rhythmus: IconPulse,
  Wizard: IconWizardHat,
  Canasta: IconCards,
  Erfolge: IconMedal,
  Vitrine: IconTrophy,
  Partien: IconCalendar,
  Verlauf: IconHistory,
};

interface Mark {
  label: string;
  el: HTMLElement;
}

/** Durchmesser des Chips; er rollt genau um den Weg, den er zurücklegt */
const CHIP = 34;

/** `watch`: Wert, bei dessen Änderung die Marken neu eingelesen werden (z. B. gefilterter Datenbestand), `color`: Farbe des Chips */
export function JumpBar({ root, watch, color = 'var(--color-wiz)', className }: { root: RefObject<HTMLElement | null>; watch: unknown; color?: string; className?: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [active, setActive] = useState(0);
  // Während des Sprungs gilt das Ziel, sonst liefe die Markierung über alle Zwischenstationen
  const jumping = useRef(0);

  useEffect(() => {
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[data-jump]') ?? [])];
    setMarks(els.map((el) => ({ label: el.dataset.jump!, el })));
  }, [root, watch]);

  useEffect(() => {
    const box = root.current?.closest('.scroll-y');
    if (!box || !marks.length) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      if (Date.now() < jumping.current) return;
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 32;
      let i = 0;
      marks.forEach((m, k) => {
        if (m.el.getBoundingClientRect().top <= line) i = k;
      });
      // Am Seitenende zählt die letzte Karte, auch wenn sie nicht mehr bis oben scrollen kann
      if (box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 4) i = marks.length - 1;
      setActive(i);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      box.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [root, marks]);

  // Aktive Kategorie in der Leiste sichtbar halten (nur waagerecht, die Seite selbst bleibt stehen)
  useEffect(() => {
    const b = bar.current;
    const chip = b?.querySelectorAll<HTMLElement>('button')[active];
    if (!b || !chip) return;
    b.scrollTo({ left: chip.offsetLeft - (b.clientWidth - chip.clientWidth) / 2, behavior: calm() ? 'auto' : 'smooth' });
  }, [active, marks]);

  // Der Chip rollt zum aktiven Zeichen; die Drehung folgt aus dem Weg
  const [chip, setChip] = useState<{ x: number; turn: number } | null>(null);
  // Nur Ränder, hinter denen noch etwas liegt, blenden aus und bekommen einen Pfeil
  const [more, setMore] = useState({ l: false, r: false });
  useLayoutEffect(() => {
    const b = bar.current;
    if (!b) return;
    const place = () => {
      const el = b.querySelector<HTMLElement>('[aria-current="true"]');
      if (!el) return setChip(null);
      const x = el.offsetLeft + el.offsetWidth / 2 - CHIP / 2;
      setChip((c) => (c && Math.abs(c.x - x) < 0.5 ? c : { x, turn: c ? c.turn + ((x - c.x) / (Math.PI * CHIP)) * 360 : 0 }));
    };
    const ends = () => {
      const l = b.scrollLeft > 4;
      const r = b.scrollWidth - b.clientWidth - b.scrollLeft > 4;
      setMore((m) => (m.l === l && m.r === r ? m : { l, r }));
    };
    place();
    ends();
    b.addEventListener('scroll', ends, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => (place(), ends())) : null;
    ro?.observe(b);
    return () => {
      b.removeEventListener('scroll', ends);
      ro?.disconnect();
    };
  }, [active, marks]);

  if (marks.length < 3) return null;
  const jump = (m: Mark, i: number) => {
    haptic('tap');
    const box = root.current?.closest<HTMLElement>('.scroll-y');
    if (!box) return;
    jumping.current = Date.now() + 700;
    setActive(i);
    const quiet = calm();
    box.scrollTo({ top: box.scrollTop + m.el.getBoundingClientRect().top - shelfEdge(box) - 14, behavior: quiet ? 'auto' : 'smooth' });
    // Kurzer Lichtrand: Hier geht es weiter
    if (!quiet) m.el.animate?.([{ outline: `2px solid ${color}`, outlineOffset: '0px', offset: 0 }, { outline: `2px solid ${color}`, outlineOffset: '3px', offset: 0.55 }, { outline: '2px solid transparent', outlineOffset: '9px', offset: 1 }], { duration: 1150, delay: 260, easing: 'ease-out' });
  };
  const slide = (dir: 1 | -1) => bar.current?.scrollBy({ left: dir * bar.current.clientWidth * 0.6, behavior: calm() ? 'auto' : 'smooth' });
  return (
    <div className={cx('cats', className)} style={{ '--c': color } as React.CSSProperties} data-l={more.l || undefined} data-r={more.r || undefined}>
      <div ref={bar} className="cats-row overflow-x-auto no-scrollbar" role="navigation" aria-label="Zu einem Abschnitt springen">
        {chip && (
          <span className="cat-chip" style={{ transform: `translateX(${chip.x}px)` }} aria-hidden="true">
            <i style={{ transform: `rotate(${chip.turn}deg)` }} />
          </span>
        )}
        {marks.map((m, i) => {
          const Icon = SECTION_ICON[m.label] ?? IconChart;
          return (
            <button key={`${m.label}-${i}`} type="button" aria-current={i === active ? 'true' : undefined} onClick={() => jump(m, i)} className="cat">
              <span className="cat-ico" aria-hidden="true">
                <Icon size={19} />
              </span>
              {m.label}
            </button>
          );
        })}
      </div>
      {more.l && (
        <button type="button" tabIndex={-1} className="cats-more left-0" aria-label="Frühere Kategorien zeigen" onClick={() => slide(-1)}>
          <i>
            <IconChevronLeft size={16} />
          </i>
        </button>
      )}
      {more.r && (
        <button type="button" tabIndex={-1} className="cats-more right-0" aria-label="Weitere Kategorien zeigen" onClick={() => slide(1)}>
          <i>
            <IconChevronRight size={16} />
          </i>
        </button>
      )}
    </div>
  );
}
