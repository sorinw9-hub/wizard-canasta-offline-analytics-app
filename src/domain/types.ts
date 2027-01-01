/**
 * Stichwerk – Phase 1: versioniertes Datenmodell (IndexedDB-Schema v1).
 *
 * Grundprinzip: Es werden NUR Roh-Eingaben persistiert (Ansagen, Stiche, Canasta-Details).
 * Alle Punkte, Ränge, Elo-Werte und Statistiken sind deterministisch abgeleitet (pure functions),
 * dadurch ist jede nachträgliche Rundenkorrektur automatisch konsistent.
 */

export const SCHEMA_VERSION = 1 as const;
export const DB_NAME = 'stichwerk';
export const DB_VERSION = 1;

export type ID = string;
export type GameType = 'wizard' | 'canasta';
export type GameStatus = 'active' | 'paused' | 'finished';

export interface Player {
  id: ID;
  name: string;
  /** 2–3 Zeichen */
  initials: string;
  /** Hex-Akzentfarbe, z. B. #6366F1 */
  color: string;
  notes?: string;
  createdAt: number;
  archived?: boolean;
  isDemo?: boolean;
}

/** Spielabend (optional einer Saison zugeordnet) */
export interface GameSession {
  id: ID;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  season?: string;
  createdAt: number;
  isDemo?: boolean;
}

interface GameBase {
  id: ID;
  schema: number;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
  status: GameStatus;
  sessionId: ID | null;
  /** Spieler-IDs in Sitzreihenfolge (im Uhrzeigersinn) */
  seats: ID[];
  /** Partie wurde manuell vor regulärem Ende beendet */
  endedEarly?: boolean;
  /** Nachgetragene Partie: Zeitpunkt, zu dem sie wirklich gespielt wurde (wird beim Beenden zu `finishedAt`) */
  playedAt?: number;
  isDemo?: boolean;
}

/* ------------------------------------------------------------------ Wizard */

export type Trump = 'red' | 'yellow' | 'green' | 'blue' | 'none';
export const TRUMPS: readonly Trump[] = ['red', 'yellow', 'green', 'blue', 'none'];

export interface WizardConfig {
  /** Anzahl Runden; Standard 60 / n, Custom 1 … floor(60 / n) */
  rounds: number;
  /** "Stiche dürfen nicht aufgehen": Geber darf nicht so ansagen, dass Σ Ansagen === k */
  noEvenBids: boolean;
  /** Runde 1 verdeckt (Stirnrunde) */
  blindFirstRound: boolean;
  trackTrump: boolean;
  /** Sitzindex des ersten Gebers */
  firstDealer: number;
}

/** Abgeschlossene, validierte Runde. Runde r (0-basiert) wird mit k = r + 1 Karten gespielt. */
export interface WizardRound {
  /** Gewertete Ansagen je Sitz (nach einer Wolke) */
  bids: number[];
  /** Gemachte Stiche je Sitz, Σ === k (mit Bombe k − 1) */
  tricks: number[];
  trump: Trump | null;
  /** Wolke je Sitz (−1 | 0 | +1); ursprüngliche Ansage = bids − cloud. Fehlt, wenn keine verzeichnet ist. */
  cloud?: number[];
  /** Vom Zettel nachgetragen und nicht eindeutig: Zu Ansagen und Punkten passten mehrere Stichverteilungen. */
  estimated?: boolean;
}

export interface WizardDraft {
  phase: 'bid' | 'tricks';
  bids: (number | null)[];
  tricks: (number | null)[];
  trump: Trump | null;
  /**
   * Wolke (Sonderkarte): Korrektur je Sitz relativ zur ursprünglichen Ansage (−1 | 0 | +1).
   * `bids` enthält bereits die korrigierte Ansage; ursprünglich = bids − cloud. Fehlt bei alten Drafts.
   */
  cloud?: number[];
}

export interface WizardGame extends GameBase {
  type: 'wizard';
  /** Eingabe vom Zettel: Ansagen und Punkte statt Stiche (siehe engine/sheet.ts) */
  fromSheet?: boolean;
  config: WizardConfig;
  rounds: WizardRound[];
  draft: WizardDraft | null;
}

/* ----------------------------------------------------------------- Canasta */

export interface CanastaBonuses {
  pure: number; // Reines Canasta +500
  mixed: number; // Gemischtes Canasta +300
  wild: number; // Wildcard-/Samba-Canasta (optional) +1000
  redThree: number; // je Rote Drei +100
  allRedThrees: number; // alle 4 Roten Dreien +800
  goOut: number; // Ausmachen +100
  goOutConcealed: number; // Verdeckt (Hand) ausmachen +200
}

export const DEFAULT_CANASTA_BONUSES: CanastaBonuses = {
  pure: 500,
  mixed: 300,
  wild: 1000,
  redThree: 100,
  allRedThrees: 800,
  goOut: 100,
  goOutConcealed: 200,
};

export type CanastaMode = 'single' | 'teams';
export type GoOut = 'none' | 'regular' | 'concealed';

export interface CanastaConfig {
  mode: CanastaMode;
  /** Parteien: single → [[a],[b],…]; teams → [[a,c],[b,d]] bzw. 3v3 */
  sides: ID[][];
  /** 5000 | 7500 | 10000 | null (Open End) */
  target: number | null;
  bonuses: CanastaBonuses;
  wildCanastas: boolean;
  firstDealer: number;
}

export interface CanastaSideDetail {
  out: GoOut;
  pure: number;
  mixed: number;
  wild: number;
  /** 0 … 4 */
  redThrees: number;
  /** false → keine Auslage: Rote Dreien zählen negativ */
  melded: boolean;
  /** Kartenpunkte der Auslage (≥ 0) */
  table: number;
  /** Handkarten-Abzug als positiver Betrag (≥ 0) */
  hand: number;
}

export interface CanastaHand {
  /** false → Quick-Modus; Detail-Analytics ignorieren diese Hand strikt */
  isDetailed: boolean;
  detail: CanastaSideDetail[] | null;
  /** Nur im Quick-Modus: Endpunkte je Partei */
  quick: number[] | null;
}

export interface CanastaGame extends GameBase {
  type: 'canasta';
  config: CanastaConfig;
  hands: CanastaHand[];
}

export type Game = WizardGame | CanastaGame;

/* ---------------------------------------------------------------- Settings */

export interface Settings {
  /** Elo-Lernrate K */
  eloK: number;
  /** Elo-Fassung, zu der `eloK` gehört (fehlt bis Elo 3.1, siehe domain/settings.ts) */
  eloV?: number;
  eloStart: number;
  /** Elo-Einspielphase: neue Spieler und Rückkehrer lernen anfangs schneller (bis ×3) */
  eloBoost: boolean;
  /** Prior-Stärke m für Empirical-Bayes-Shrinkage */
  bayesM: number;
  haptics: boolean;
  wakeLock: boolean;
  demoActive: boolean;
  lastExportAt: number | null;
  finishedSinceExport: number;
  /** Backup-Erinnerung verschoben: bis zu so vielen ungesicherten Partien nicht mehr nachfragen */
  backupSnooze?: number;
  canastaBonuses: CanastaBonuses;
  persistGranted: boolean | null;
  /** Tischdesign (Farbwelt der App) */
  theme?: ThemeId;
}

export const THEMES = [
  { id: 'mitternacht', name: 'Mitternacht' },
  { id: 'samt', name: 'Samt' },
  { id: 'filz', name: 'Filz' },
  { id: 'nebula', name: 'Nebula' },
  { id: 'polar', name: 'Polar' },
  { id: 'onyx', name: 'Onyx' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];
/** Unbekannte oder fehlende Werte (ältere Backups) → Standard */
export const themeOf = (t: unknown): ThemeId => THEMES.find((x) => x.id === t)?.id ?? 'mitternacht';

/** Aktuelle Elo-Fassung */
export const ELO_V = 4;

export const DEFAULT_SETTINGS: Settings = {
  eloK: 64,
  eloV: ELO_V,
  eloStart: 1500,
  eloBoost: true,
  bayesM: 5,
  haptics: true,
  wakeLock: true,
  demoActive: false,
  lastExportAt: null,
  finishedSinceExport: 0,
  canastaBonuses: DEFAULT_CANASTA_BONUSES,
  persistGranted: null,
};

export interface DataSnapshot {
  players: Player[];
  sessions: GameSession[];
  games: Game[];
  settings: Settings;
}

export interface BackupFile extends DataSnapshot {
  app: 'stichwerk';
  schemaVersion: number;
  exportedAt: string;
}
