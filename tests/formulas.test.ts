import { describe, expect, it } from 'vitest';
import { FORMULAS } from '../src/analytics/formulas';
import type { FormulaDef } from '../src/analytics/formulaDef';
import { texToMathML } from '../src/ui/mathml';

const isPlainText = (m: string) => /^\\text\{[^{}]*\}$/.test(m.trim());

describe('Formel-Lupe: jede Kennzahl mathematisch + in Worten', () => {
  for (const [k, f] of Object.entries(FORMULAS) as [string, FormulaDef][]) {
    it(k, () => {
      expect(f.title.trim().length).toBeGreaterThan(2);
      expect(f.math.length).toBeGreaterThan(0);
      for (const m of f.math) expect(() => texToMathML(m)).not.toThrow();
      // mindestens eine echte Formel (nicht nur Fließtext in \text{})
      expect(f.math.some((m) => !isPlainText(m))).toBe(true);
      for (const [sym, desc] of f.where ?? []) {
        expect(() => texToMathML(sym, 'inline')).not.toThrow();
        expect(desc.trim().length).toBeGreaterThan(2);
      }
      expect(f.words.trim().length).toBeGreaterThan(80);
      expect(f.words).not.toBe(f.title);
      expect(JSON.stringify(f)).not.toMatch(/undefined|NaN|TODO|Platzhalter|\[object/);
    });
  }
});
