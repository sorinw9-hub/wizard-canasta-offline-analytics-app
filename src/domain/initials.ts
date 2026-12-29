/** Initialen: Vorschläge aus dem Namen und eindeutige Kürzel für Diagramme und Tabellen. */
import type { Player } from './types';

const up = (s: string) => s.toLocaleUpperCase('de-DE');

/** Mögliche Kürzel eines Namens, das naheliegendste zuerst: „Mia Kern“ → MK, MIK, MKE, …; „Nora“ → NO, NOR, NR, NA */
export function initialOptions(name: string): string[] {
  const [first = '', second = ''] = name.trim().split(/\s+/).filter(Boolean);
  const a = [...first];
  const b = [...second];
  const out = b.length
    ? [a[0]! + b[0]!, a.slice(0, 2).join('') + b[0]!, a[0]! + b.slice(0, 2).join(''), ...a.slice(2).map((c) => a[0]! + c + b[0]!)]
    : [a.slice(0, 2).join(''), a.slice(0, 3).join(''), ...a.slice(2).map((c) => a[0]! + c)];
  return [...new Set(out.map(up))].filter((x) => x.length > 0 && x.length <= 3);
}

/** Vorschlag für neue Spieler, weicht schon vergebenen Kürzeln aus. */
export function suggestInitials(name: string, taken: Iterable<string> = []): string {
  const used = new Set([...taken].map(up));
  const options = initialOptions(name);
  return options.find((o) => o.length >= 2 && !used.has(o)) ?? options[0] ?? '??';
}

/**
 * Tragen mehrere Spieler dieselben Initialen, bekommt in der Anzeige jeder von ihnen ein eigenes Kürzel aus dem Namen
 * (z. B. MAM und MAN statt zweimal MA). Gespeicherte Initialen bleiben unverändert.
 */
export function withDistinctInitials(players: readonly Player[]): Player[] {
  const groups = new Map<string, Player[]>();
  for (const p of players) groups.set(up(p.initials), [...(groups.get(up(p.initials)) ?? []), p]);
  if (groups.size === players.length) return players as Player[];
  const used = new Set([...groups].filter(([, g]) => g.length === 1).map(([k]) => k));
  const shown = new Map<string, string>();
  for (const [key, g] of groups) {
    if (g.length === 1) continue;
    used.add(key);
    g.forEach((p, i) => {
      const pick = initialOptions(p.name).find((o) => o.length >= 2 && !used.has(o)) ?? `${key.slice(0, 2)}${i + 1}`;
      used.add(pick);
      shown.set(p.id, pick);
    });
  }
  return players.map((p) => (shown.has(p.id) ? { ...p, initials: shown.get(p.id)! } : p));
}
