/** Zentrale Formel-Registry für die Formel-Lupe (ⓘ): jede Kennzahl mathematisch + in Worten. */
import type { FormulaDef } from './formulaDef';
import { CORE_FORMULAS } from './formulasCore';
import { EXTRA_FORMULAS } from './formulasExtra';

export type { FormulaDef } from './formulaDef';

export const FORMULAS = { ...CORE_FORMULAS, ...EXTRA_FORMULAS } satisfies Record<string, FormulaDef>;

export type FormulaKey = keyof typeof FORMULAS;
