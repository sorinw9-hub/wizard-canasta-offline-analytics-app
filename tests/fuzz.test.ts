import { describe, expect, it } from 'vitest';
import { runFuzz } from '../src/selftest/fuzz';

describe('500-Partien-Fuzz-Test', () => {
  const report = runFuzz(1337, 300, 200);
  for (const c of report.checks) {
    it(c.name, () => {
      expect(c.ok, c.detail).toBe(true);
    });
  }
  it('Timings protokollieren', () => {
    console.log(Object.entries(report.timings).map(([k, v]) => `${k}: ${v.toFixed(0)} ms`).join('\n'));
    expect(report.ok).toBe(true);
  });
});

describe('Fuzz mit weiteren Seeds', () => {
  for (const seed of [1, 2, 3]) {
    it(`Seed ${seed}: alle Invarianten`, () => {
      const r = runFuzz(seed, 60, 40);
      const failed = r.checks.filter((c) => !c.ok);
      expect(failed.map((f) => `${f.name}: ${f.detail}`)).toEqual([]);
    });
  }
});
