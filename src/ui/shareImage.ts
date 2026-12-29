/**
 * Ergebnis einer Partie als Bild für den Gruppenchat (1080 × 1350 px), direkt auf eine Leinwand gezeichnet.
 * Gleiche Karten, Farben und Zeichen wie in der App, nichts wird geladen oder verschickt.
 */
import type { ReportCard } from '../analytics/report';
import type { Player } from '../domain/types';
import { rosetteCanvas, STAR, SUIT } from './components/art';
import { cupLines, GAME_MARK } from './components/Solid';
import { CROWN_PIC, CUP_PIC } from './components/sprites';
import { fmtInt, fmtSigned } from './components/ui';
import { rng } from './confetti';
import { shell, type ShellKind } from './fireworks';
import { openStudio } from './solid';

const W = 1080;
const H = 1350;
const FONT = '"Stichwerk Sans", system-ui, sans-serif';
type G = CanvasRenderingContext2D;
type Who = Pick<Player, 'id' | 'name' | 'initials' | 'color'>;

const rgb = (hex: string): [number, number, number] => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex);
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : [100, 116, 139];
};
/** wie `mix`, als #rrggbb zum Weiterrechnen */
const mixHex = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** Farbe mischen: t = 0 → a, t = 1 → b */
const mix = (a: string, b: string, t: number, alpha = 1): string => {
  const x = rgb(a);
  const y = rgb(b);
  return `rgba(${x.map((v, i) => Math.round(v + (y[i]! - v) * t)).join(',')},${alpha})`;
};

function rr(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

interface Type {
  size: number;
  weight?: number;
  color?: string | CanvasGradient;
  align?: CanvasTextAlign;
  max?: number;
  stretch?: CanvasFontStretch;
}
/** Schrift setzen; wird der Text breiter als `max`, schrumpft er. Ergebnis ist die verwendete Größe. */
function text(g: G, t: string, x: number, y: number, o: Type): number {
  let size = o.size;
  const font = () => {
    g.font = `${o.weight ?? 600} ${size}px ${FONT}`;
    if ('fontStretch' in g) g.fontStretch = o.stretch ?? 'normal';
  };
  font();
  if (o.max) while (size > 14 && g.measureText(t).width > o.max) (size -= 1), font();
  g.fillStyle = o.color ?? '#fff';
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(t, x, y);
  return size;
}

/** Schrift aus Metall wie in der Siegerehrung: dunkle Kante nach unten, vorn ein Verlauf mit hellem Band */
function metal(g: G, t: string, x: number, y: number, c: string, depth: number, o: Omit<Type, 'color'>) {
  const at = (color: string | CanvasGradient, dy: number) => text(g, t, x, y + dy, { ...o, color });
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = depth * 3;
  g.shadowOffsetY = depth * 1.4;
  const size = at(mix(c, '#05060c', 0.62), depth);
  g.restore();
  for (let i = depth - 1; i > 0; i--) at(mix(c, '#05060c', 0.34 + (i / depth) * 0.28), i);
  const f = g.createLinearGradient(0, y - size * 0.76, 0, y + size * 0.04);
  f.addColorStop(0, '#ffffff');
  f.addColorStop(0.42, mix(c, '#ffffff', 0.86));
  f.addColorStop(0.56, mix(c, '#ffffff', 0.44));
  f.addColorStop(0.72, mix(c, '#ffffff', 0.66));
  f.addColorStop(1, mix(c, '#ffffff', 0.92));
  at(f, 0);
}

/** Hologramm-Folie auf den Linien der Gravur */
function foil(ros: HTMLCanvasElement): HTMLCanvasElement | null {
  const cv = document.createElement('canvas');
  cv.width = ros.width;
  cv.height = ros.height;
  const f = cv.getContext('2d');
  if (!f) return null;
  const l = f.createLinearGradient(0, 0, cv.width, cv.height);
  ['#ff7ac8', '#ffe27a', '#7affc4', '#7ac8ff', '#c79bff', '#ff7ac8', '#ffe27a', '#7affc4', '#7ac8ff'].forEach((c, i, all) => l.addColorStop(0.18 + (i / (all.length - 1)) * 0.64, c));
  f.fillStyle = l;
  f.fillRect(0, 0, cv.width, cv.height);
  f.globalCompositeOperation = 'destination-in';
  f.drawImage(ros, 0, 0);
  return cv;
}

/** Rand der Karte nach Platz: Gold, Silber, Bronze, sonst Weiß */
const RIM: Record<string, [string, string, string]> = { 1: ['#fff3c4', '#f2b838', '#9a6410'], 2: ['#ffffff', '#b9c4d6', '#66728a'], 3: ['#ffe0c8', '#cf8250', '#7a4224'] };

function icon(g: G, d: string, x: number, y: number, size: number, color: string) {
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 24, size / 24);
  g.fillStyle = color;
  g.fill(new Path2D(d));
  g.restore();
}

function playerCard(g: G, p: Who | undefined, cx: number, top: number, w: number, corner: string, angle = 0) {
  const h = w * 1.4;
  const c = p?.color ?? '#64748b';
  g.save();
  g.translate(cx, top + h);
  g.rotate(angle);
  g.translate(-w / 2, -h);
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = w * 0.16;
  g.shadowOffsetY = w * 0.07;
  rr(g, 0, 0, w, h, w * 0.105);
  g.fillStyle = c;
  g.fill();
  g.shadowColor = 'transparent';
  g.clip();
  const lin = g.createLinearGradient(w * 0.2, 0, w * 0.8, h);
  lin.addColorStop(0, c);
  lin.addColorStop(0.92, mix(c, '#05060c', 0.52));
  g.fillStyle = lin;
  g.fillRect(0, 0, w, h);
  const rad = g.createRadialGradient(w * 0.18, 0, 0, w * 0.18, 0, w * 1.1);
  rad.addColorStop(0, mix(c, '#ffffff', 0.28));
  rad.addColorStop(1, mix(c, '#ffffff', 0.1, 0));
  g.fillStyle = rad;
  g.fillRect(0, 0, w, h);
  const ros = rosetteCanvas(p?.id ?? '?');
  if (ros) {
    const at = [w / 2 - w * 0.825, h / 2 - w * 0.825, w * 1.65, w * 1.65] as const;
    g.globalAlpha = 0.24;
    g.drawImage(ros, ...at);
    const holo = foil(ros);
    if (holo) {
      g.globalCompositeOperation = 'color-dodge';
      g.globalAlpha = 0.46;
      g.drawImage(holo, ...at);
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
  }
  const foot = g.createLinearGradient(0, h * 0.66, 0, h);
  foot.addColorStop(0, 'rgba(0,0,0,0)');
  foot.addColorStop(1, 'rgba(0,0,0,0.58)');
  g.fillStyle = foot;
  g.fillRect(0, h * 0.66, w, h * 0.34);
  // Ein Lichtstreif quer über die Karte
  const shine = g.createLinearGradient(0, h * 0.1, w, h * 0.62);
  shine.addColorStop(0.28, 'rgba(255,255,255,0)');
  shine.addColorStop(0.46, 'rgba(255,255,255,0.2)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0.07)');
  shine.addColorStop(0.62, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  g.fillRect(0, 0, w, h);
  const rim = RIM[corner];
  const edge = g.createLinearGradient(0, 0, w, h);
  (rim ?? ['rgba(255,255,255,0.7)', 'rgba(255,255,255,0.25)', 'rgba(255,255,255,0.45)']).forEach((x, i) => edge.addColorStop(i / 2, x));
  if (rim) edge.addColorStop(0.8, rim[0]);
  g.strokeStyle = edge;
  g.lineWidth = w * (rim ? 0.05 : 0.02);
  rr(g, 0, 0, w, h, w * 0.105);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.3)';
  g.lineWidth = Math.max(1.5, w * 0.006);
  rr(g, w * 0.05, w * 0.05, w * 0.9, h - w * 0.1, w * 0.07);
  g.stroke();
  const ini = p?.initials ?? '?';
  text(g, corner, w * 0.105, w * 0.26, { size: w * 0.19, weight: 800, stretch: 'expanded' });
  metal(g, ini, w / 2, h * 0.565, c, Math.max(2, Math.round(w * 0.018)), { size: w * (ini.length > 2 ? 0.36 : 0.46), weight: 900, align: 'center', max: w * 0.8, stretch: 'expanded' });
  text(g, p?.name ?? '?', w / 2, h - w * 0.125, { size: w * 0.135, weight: 700, align: 'center', max: w * 0.82 });
  g.restore();
}

const picture = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });

/** Der Siegerpokal mit Gravur; ohne Grafikchip oder wenn es zu lange dauert, der fertige Pokal ohne Namen */
async function trophy(card: ReportCard, winners: readonly { label: string }[], players: ReadonlyMap<string, Who>): Promise<{ pic: CanvasImageSource; fill: number } | null> {
  const ids = card.standings.filter((s) => s.place === 1).flatMap((s) => s.playerIds);
  const names = winners.length > 1 && card.standings.length > 2 ? winners.map((w) => w.label) : ids.map((id) => players.get(id)?.name ?? '?');
  const st = await Promise.race([openStudio().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 1600))]);
  const live = st?.still({ kind: 'cup', metal: 'gold', lines: cupLines(names), small: `${card.title} · ${card.date}`, mark: GAME_MARK[card.type] }, 640, { yaw: -0.16, pitch: 0.06 });
  if (live) return { pic: live, fill: 0.855 };
  const flat = await picture(CUP_PIC.gold);
  return flat && { pic: flat, fill: 1 };
}

/** Pokal so zeichnen, dass er `h` hoch ist und mit dem Fuß auf `floor` steht */
function stand(g: G, cup: { pic: CanvasImageSource; fill: number }, cx: number, floor: number, h: number) {
  const s = h / cup.fill;
  g.save();
  const glow = g.createRadialGradient(cx, floor - 8, 0, cx, floor - 8, h * 0.42);
  glow.addColorStop(0, 'rgba(0,0,0,0.6)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.translate(0, (floor - 8) * 0.84);
  g.scale(1, 0.16);
  g.fillStyle = glow;
  g.fillRect(cx - h, floor - 8 - h, h * 2, h * 2);
  g.restore();
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = 26;
  g.shadowOffsetY = 12;
  g.drawImage(cup.pic, cx - s / 2, floor - h - (s - h) / 2, s, s);
  g.restore();
}

/** Ein Feuerwerk mitten im Aufgehen: Funken in der Form eines Kartenzeichens mit Schweif nach innen */
function burst(g: G, kind: ShellKind, x: number, y: number, r: number, color: string, seed: number) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const halo = g.createRadialGradient(x, y, 0, x, y, r * 1.5);
  halo.addColorStop(0, mix(color, '#ffffff', 0.1, 0.34));
  halo.addColorStop(1, mix(color, '#ffffff', 0, 0));
  g.fillStyle = halo;
  g.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
  g.lineCap = 'round';
  for (const [dx, dy] of shell(kind, kind === 'peony' ? 70 : 84, rng(seed))) {
    const [ex, ey] = [x + dx * r, y + dy * r];
    const [sx, sy] = [x + dx * r * 0.62, y + dy * r * 0.62];
    const l = g.createLinearGradient(sx, sy, ex, ey);
    l.addColorStop(0, mix(color, '#ffffff', 0.1, 0));
    l.addColorStop(1, mix(color, '#ffffff', 0.35, 0.85));
    g.strokeStyle = l;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(ex, ey);
    g.stroke();
    g.fillStyle = mix(color, '#ffffff', 0.72, 0.95);
    g.beginPath();
    g.arc(ex, ey, 3.4, 0, 7);
    g.fill();
  }
  g.restore();
}

/** Drei Scheinwerfer von oben auf die Karten */
function beams(g: G, color: string) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const [x0, x1, half] of [[90, 420, 130], [W - 90, W - 420, 130], [W / 2, W / 2, 170]] as const) {
    const l = g.createLinearGradient(x0, 0, x1, 900);
    l.addColorStop(0, mix(color, '#ffffff', 0.55, 0.3));
    l.addColorStop(1, mix(color, '#ffffff', 0.4, 0));
    g.fillStyle = l;
    g.beginPath();
    g.moveTo(x0 - 14, -10);
    g.lineTo(x0 + 14, -10);
    g.lineTo(x1 + half, 900);
    g.lineTo(x1 - half, 900);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** Konfetti am Rand, die Mitte mit Karten und Zahlen bleibt frei */
function confetti(g: G, colors: readonly string[]) {
  const r = rng(29);
  const signs = [SUIT.heart, SUIT.spade, SUIT.diamond, SUIT.club, STAR];
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : 0;
    const x = side ? W - 14 - r() ** 1.7 * 230 : 14 + r() ** 1.7 * 230;
    const y = 300 + r() * 660;
    const c = colors[i % colors.length] ?? '#f7cf62';
    g.save();
    g.translate(x, y);
    g.rotate(r() * Math.PI * 2);
    g.globalAlpha = 0.55 + r() * 0.45;
    if (i % 3 === 0) icon(g, signs[i % signs.length]!, 0, 0, 18 + r() * 14, c);
    else {
      g.scale(1, 0.35 + r() * 0.65);
      g.fillStyle = c;
      g.fillRect(-9, -6, 18, 12);
    }
    g.restore();
  }
}

function backdrop(g: G, wiz: boolean, accent: string) {
  const lin = g.createLinearGradient(0, 0, W, H);
  const cs = wiz ? ['#1d1352', '#4a28b4', '#8f35cf'] : ['#04303c', '#0a7383', '#17a37f'];
  lin.addColorStop(0, cs[0]!);
  lin.addColorStop(0.55, cs[1]!);
  lin.addColorStop(1, cs[2]!);
  g.fillStyle = lin;
  g.fillRect(0, 0, W, H);
  // Strahlen hinter der Siegerkarte
  const cy = 610;
  g.save();
  g.translate(W / 2, cy);
  g.rotate(-Math.PI / 40);
  const ray = g.createRadialGradient(0, 0, 80, 0, 0, 900);
  ray.addColorStop(0, mix(accent, '#ffffff', 0.25, 0.75));
  ray.addColorStop(0.55, mix(accent, '#ffffff', 0.1, 0.2));
  ray.addColorStop(1, mix(accent, '#ffffff', 0, 0));
  g.fillStyle = ray;
  for (let i = 0; i < 20; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 1100, (i / 20) * Math.PI * 2, ((i + 0.5) / 20) * Math.PI * 2);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 0.6;
  g.beginPath();
  g.arc(0, 0, 900, 0, 7);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 2;
  for (const r of [430, 446, 620]) {
    g.beginPath();
    g.arc(W / 2, cy, r, 0, 7);
    g.stroke();
  }
  const signs = wiz ? [STAR, STAR, STAR, STAR] : [SUIT.heart, SUIT.spade, SUIT.diamond, SUIT.club];
  const at: [number, number, number, number][] = [
    [96, 430, 54, 0.5],
    [984, 392, 70, 0.45],
    [70, 860, 40, 0.3],
    [1010, 830, 46, 0.35],
  ];
  at.forEach(([x, y, s, a], i) => icon(g, signs[i]!, x, y, s, `rgba(255,255,255,${a})`));
  beams(g, accent);
  const dark = g.createLinearGradient(0, H * 0.62, 0, H);
  dark.addColorStop(0, 'rgba(8,6,20,0)');
  dark.addColorStop(1, 'rgba(8,6,20,0.72)');
  g.fillStyle = dark;
  g.fillRect(0, H * 0.62, W, H * 0.38);
}

function logo(g: G, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  g.scale(s / 64, s / 64);
  const card = (cx: number, cy: number, w: number, h: number, r: number, deg: number, a: string, b: string) => {
    g.save();
    g.translate(cx, cy);
    g.rotate((deg * Math.PI) / 180);
    const l = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    l.addColorStop(0, a);
    l.addColorStop(1, b);
    g.fillStyle = l;
    rr(g, -w / 2, -h / 2, w, h, r);
    g.fill();
    g.restore();
  };
  card(24, 33, 30, 42, 7.5, -13, '#53e4f5', '#12a88a');
  card(40, 31, 32, 44, 8, 8, '#a294ff', '#8a3df0');
  icon(g, STAR, 40, 31, 23, '#fff');
  g.restore();
}

/** Punktestand Runde für Runde; Farben wie die Karten darüber, der Sieger liegt obenauf */
function course(g: G, x: number, y: number, w: number, h: number, sub: string, lines: readonly { v: readonly number[]; color: string }[]) {
  g.fillStyle = 'rgba(8,6,20,0.45)';
  rr(g, x, y, w, h, 22);
  g.fill();
  text(g, 'Spielverlauf', x + 26, y + h / 2 - 2, { size: 30, weight: 800 });
  text(g, sub, x + 26, y + h / 2 + 28, { size: 23, weight: 500, color: 'rgba(255,255,255,0.75)' });
  const all = lines.flatMap((l) => l.v);
  const lo = Math.min(0, ...all);
  const hi = Math.max(lo + 1, ...all);
  const n = Math.max(1, ...lines.map((l) => l.v.length - 1));
  const px = (i: number) => x + 256 + (i / n) * (w - 256 - 40);
  const py = (v: number) => y + h - 20 - ((v - lo) / (hi - lo)) * (h - 40);
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(px(0), py(0));
  g.lineTo(px(n), py(0));
  g.stroke();
  g.lineJoin = g.lineCap = 'round';
  [...lines].reverse().forEach(({ v, color }, k) => {
    const top = k === lines.length - 1;
    const path = () => {
      g.beginPath();
      v.forEach((p, i) => (i ? g.lineTo(px(i), py(p)) : g.moveTo(px(i), py(p))));
    };
    path();
    g.strokeStyle = 'rgba(8,6,20,0.6)';
    g.lineWidth = top ? 13 : 10;
    g.stroke();
    path();
    g.strokeStyle = mix(color, '#ffffff', 0.18);
    g.lineWidth = top ? 7 : 5;
    g.stroke();
    const e = v.length - 1;
    g.beginPath();
    g.arc(px(e), py(v[e]!), top ? 11 : 8, 0, 7);
    g.fillStyle = mix(color, '#ffffff', 0.18);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
  });
}

/** zeichnet das Bild; `null`, wenn der Browser keine Leinwand hergibt */
export async function reportCanvas(card: ReportCard, players: ReadonlyMap<string, Who>): Promise<HTMLCanvasElement | null> {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  if (!g || typeof g.roundRect !== 'function') return null;
  await Promise.all([600, 700, 800, 900].map((w) => document.fonts?.load(`${w} 40px ${FONT}`).catch(() => undefined)));
  const wiz = card.type === 'wizard';
  const st = card.standings;
  const first = st[0]!;
  const accent = players.get(first.playerIds[0] ?? '')?.color ?? '#f7cf62';
  const winners = st.filter((s) => s.place === 1);
  const base = wiz ? '#a98bff' : '#4fe3d0';
  const [cup, gold] = await Promise.all([trophy(card, winners, players), picture(CROWN_PIC)]);
  const crown = (cx: number, y: number, w: number) => gold && g.drawImage(gold, cx - w / 2, y, w, w * 0.75);
  backdrop(g, wiz, accent);
  burst(g, wiz ? 'star' : 'heart', 150, 452, 118, '#f7cf62', 3);
  burst(g, wiz ? 'spade' : 'diamond', W - 146, 420, 132, base, 5);
  burst(g, 'peony', W - 300, 336, 74, mixHex(accent, '#ffffff', 0.3), 8);
  confetti(g, [accent, '#f7cf62', '#ffffff', base]);
  logo(g, 56, 50, 84);
  text(g, 'Stichwerk', 156, 106, { size: 42, weight: 800, stretch: 'expanded' });
  text(g, card.date, W - 60, 104, { size: 34, weight: 600, align: 'right', color: 'rgba(255,255,255,0.85)' });
  const won = `${winners.map((s) => s.label).join(' & ')} ${winners.flatMap((s) => s.playerIds).length > 1 ? 'gewinnen' : 'gewinnt'}`;
  metal(g, won, 58, 232, accent, 7, { size: 100, weight: 800, stretch: 'expanded', max: W - 120 });
  text(g, `${card.title} · ${card.subtitle}`, 62, 290, { size: 32, weight: 600, color: 'rgba(255,255,255,0.88)', max: W - 120 });

  const fan = (ids: readonly string[], cx: number, top: number, w: number, place: number, step = 0.66) => {
    const mid = (ids.length - 1) / 2;
    ids.forEach((id, i) => playerCard(g, players.get(id), cx + (i - mid) * w * step, top + Math.abs(i - mid) * 10, w, String(place), ids.length > 1 ? (i - mid) * 0.15 : 0));
  };
  const medal: Record<number, [string, string]> = { 1: ['#ffe9a8', '#e9b440'], 2: ['#f4f7fc', '#aab6c9'], 3: ['#ffd9bd', '#cb7d48'] };
  const eloText = (d: number | null) => (d === null ? '' : `Elo ${fmtSigned(d, 0)}`);

  let listFrom = 3;
  if (st.length === 2) {
    listFrom = 2;
    st.forEach((s, i) => {
      const n = s.playerIds.length;
      const cx = i === 0 ? (n > 1 ? 272 : 292) : W - (n > 1 ? 272 : 292);
      const w = n > 2 ? 186 : n > 1 ? 232 : 300;
      const step = n > 2 ? 0.62 : 0.82;
      fan(s.playerIds, cx, 440, w, s.place, step);
      if (s.place === 1) s.playerIds.forEach((_, k) => crown(cx + (k - (n - 1) / 2) * w * step, 440 - (n > 1 ? 66 : 86), n > 1 ? 96 : 122));
      text(g, s.label, cx, 900, { size: 38, weight: 700, align: 'center', max: cup ? 404 : 460 });
      text(g, fmtInt(s.score), cx, 990, { size: 88, weight: 800, align: 'center', stretch: 'expanded', max: 460, color: s.place === 1 ? '#fff' : 'rgba(255,255,255,0.78)' });
      text(g, eloText(s.eloDelta), cx, 1040, { size: 32, weight: 600, align: 'center', color: 'rgba(255,255,255,0.85)' });
    });
    g.fillStyle = 'rgba(10,8,26,0.72)';
    g.beginPath();
    g.arc(W / 2, 640, 50, 0, 7);
    g.fill();
    text(g, 'vs', W / 2, 654, { size: 40, weight: 800, align: 'center' });
    if (cup) stand(g, cup, W / 2, 1010, 256);
  } else {
    const spot: [number, number, number, number][] = [
      [W / 2, 400, 300, 150],
      [212, 520, 234, 104],
      [W - 212, 520, 234, 74],
    ];
    const order = [1, 2, 0].filter((i) => st[i]);
    for (const i of order) {
      const s = st[i]!;
      const [cx, top, w, step] = spot[i]!;
      const floor = top + (s.playerIds.length > 1 ? w * 0.72 : w) * 1.4 - 8;
      const sw = w + 46;
      const [hi, base] = medal[s.place] ?? ['#cbd3e1', '#66728a'];
      const f = g.createLinearGradient(0, floor, 0, floor + step + 60);
      f.addColorStop(0, mix(base, '#140f2c', 0.45, 0.96));
      f.addColorStop(1, mix(base, '#140f2c', 0.8, 0.96));
      g.fillStyle = f;
      rr(g, cx - sw / 2, floor, sw, 940 - floor, 14);
      g.fill();
      for (let x = cx - sw / 2 + 12; x < cx + sw / 2 - 8; x += 9) {
        g.fillStyle = 'rgba(255,255,255,0.055)';
        g.fillRect(x, floor + 14, 3, 922 - floor);
      }
      const t = g.createLinearGradient(cx - sw / 2, 0, cx + sw / 2, 0);
      t.addColorStop(0, base);
      t.addColorStop(0.45, hi);
      t.addColorStop(1, base);
      g.fillStyle = t;
      rr(g, cx - sw / 2, floor, sw, 12, 6);
      g.fill();
      fan(s.playerIds, cx, top - (s.playerIds.length > 1 ? -w * 0.02 : 0), s.playerIds.length > 1 ? w * 0.72 : w, s.place);
      if (i === 0) crown(cx, top - 86, 122);
      const mid = floor + (940 - floor) / 2;
      text(g, fmtInt(s.score), cx, mid + (i === 0 ? 16 : 10), { size: i === 0 ? 68 : 50, weight: 800, align: 'center', stretch: 'expanded', max: sw - 24 });
      text(g, eloText(s.eloDelta), cx, mid + (i === 0 ? 50 : 39), { size: 26, weight: 600, align: 'center', color: 'rgba(255,255,255,0.85)' });
    }
    if (cup) stand(g, cup, W / 2 + 146, 824, 182);
  }

  let y = st.length === 2 ? 1096 : 984;
  for (const s of st.slice(listFrom)) {
    g.fillStyle = 'rgba(255,255,255,0.1)';
    rr(g, 60, y, W - 120, 74, 20);
    g.fill();
    text(g, `${s.place}`, 104, y + 50, { size: 36, weight: 800, align: 'center', color: 'rgba(255,255,255,0.75)' });
    s.playerIds.forEach((id, i) => {
      const p = players.get(id);
      g.fillStyle = p?.color ?? '#64748b';
      g.beginPath();
      g.arc(172 + i * 38, y + 37, 25, 0, 7);
      g.fill();
      text(g, p?.initials ?? '?', 172 + i * 38, y + 46, { size: 24, weight: 900, align: 'center', max: 42 });
    });
    text(g, s.label, 214 + (s.playerIds.length - 1) * 38, y + 49, { size: 36, weight: 700, max: 440 });
    text(g, eloText(s.eloDelta), W - 250, y + 48, { size: 28, weight: 600, align: 'right', color: 'rgba(255,255,255,0.8)' });
    text(g, fmtInt(s.score), W - 90, y + 51, { size: 42, weight: 800, align: 'right' });
    y += 84;
  }

  const notes = [card.mvp, card.comeback, card.keyRound, card.sharpest].filter((h) => h !== null).slice(0, 2);
  const room = H - 50 - y;
  const foot = notes.length ? H - 50 - 118 - 20 : H - 50;
  const gap = st.length === 2 ? 1070 : y;
  if (foot - gap >= 88 && (card.course[0]?.length ?? 0) > 2) {
    const lines = st.map((s) => ({ v: card.course[card.sideIds.findIndex((ids) => ids[0] === s.playerIds[0])] ?? [], color: players.get(s.playerIds[0] ?? '')?.color ?? s.color })).filter((l) => l.v.length > 1);
    const h = Math.min(170, foot - gap);
    course(g, 60, foot - h, W - 120, h, card.subtitle.split(' · ').find((t) => /Runde|Hand|Hände/.test(t)) ?? '', lines);
  }
  if (room > 96) {
    const cw = (W - 120 - 20) / 2;
    const top = Math.max(y + 8, H - 50 - 118);
    notes.forEach((n, i) => {
      const x = 60 + i * (cw + 20);
      g.fillStyle = 'rgba(8,6,20,0.45)';
      rr(g, x, top, cw, 118, 22);
      g.fill();
      text(g, n.title, x + 26, top + 40, { size: 26, weight: 500, color: 'rgba(255,255,255,0.75)' });
      text(g, n.label, x + 26, top + 76, { size: 34, weight: 800, max: cw - 52 });
      text(g, n.detail.split(' · ')[0]!, x + 26, top + 103, { size: 23, weight: 500, color: 'rgba(255,255,255,0.8)', max: cw - 52 });
    });
  }
  return cv;
}

export async function reportImage(card: ReportCard, players: ReadonlyMap<string, Who>): Promise<File | null> {
  const cv = await reportCanvas(card, players);
  if (!cv) return null;
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'));
  const day = card.date.split('.').reverse().join('-');
  return blob && new File([blob], `Stichwerk-${card.title}-${day}.png`, { type: 'image/png' });
}
