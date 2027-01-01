import { DEFAULT_SETTINGS, ELO_V, type Settings } from './types';

/** Grenzen der Elo-Lernrate K in den Einstellungen */
export const ELO_K = { min: 16, max: 128, step: 8 } as const;

/** Gespeicherte Einstellungen lesen: Fehlendes ergänzen, Werte älterer Versionen umrechnen. */
export function readSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const s: Settings = { ...DEFAULT_SETTINGS, ...r };
  if ((r.eloV ?? 0) < ELO_V) {
    // Bis Elo 3.1 war K = 32 der Standard, in Elo 4.0 ist es 64. Wer K verstellt hatte, behält das Verhältnis dazu.
    if (typeof r.eloK === 'number') s.eloK = Math.max(ELO_K.min, Math.min(ELO_K.max, r.eloK * 2));
    s.eloV = ELO_V;
  }
  return s;
}
