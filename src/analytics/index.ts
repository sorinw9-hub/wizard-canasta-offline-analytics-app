import { canastaAnalytics, type CanastaAnalytics } from './canastaAnalytics';
import {
  archetypes,
  formCurves,
  headToHead,
  participations,
  performanceOf,
  playerDna,
  recordBook,
  type Archetype,
  type DnaRow,
  type FormRow,
  type H2HCell,
  type Participation,
  type RecordItem,
} from './crossAnalytics';
import { crossExtras, type CrossExtras } from './crossExtras';
import { applyFilters, type FilteredSet, type Filters } from './filters';
import type { Prepared } from './prepare';
import { wizardAnalytics, type WizardAnalytics } from './wizardAnalytics';

export interface AnalyticsBundle {
  set: FilteredSet;
  wizard: WizardAnalytics;
  canasta: CanastaAnalytics;
  parts: Participation[];
  h2h: Map<string, H2HCell>;
  form: FormRow[];
  dna: DnaRow[];
  records: RecordItem[];
  archetypes: Map<string, Archetype[]>;
  /** Spielabende, Rivalitäten, Elo-Prognosegüte, Allrounder, Momentum, Abend-Verlauf */
  extras: CrossExtras;
  /** Bezugszeitpunkt (für σ inkl. Pause bis heute) */
  now: number;
  ms: number;
}

export function computeAnalytics(prep: Prepared, filters: Filters, bayesM: number, now = Date.now()): AnalyticsBundle {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const set = applyFilters(prep, filters, now);
  const wizard = wizardAnalytics(prep, set.wizard, bayesM);
  const canasta = canastaAnalytics(prep, set.canasta, bayesM);
  const parts = participations(set);
  const h2h = headToHead(parts);
  const form = formCurves(parts, (p) => performanceOf(prep, p));
  const dna = playerDna(parts, wizard, canasta);
  const records = recordBook(prep, set);
  const wm = new Map(wizard.players.map((p) => [p.playerId, p]));
  const cm = new Map(canasta.players.map((p) => [p.playerId, p]));
  const arch = new Map<string, Archetype[]>();
  for (const id of new Set([...wm.keys(), ...cm.keys()])) arch.set(id, archetypes(wm.get(id), cm.get(id), wizard, canasta));
  const extras = crossExtras(prep, set, parts, h2h);
  const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return { set, wizard, canasta, parts, h2h, form, dna, records, archetypes: arch, extras, now, ms };
}

export * from './filters';
export * from './prepare';
