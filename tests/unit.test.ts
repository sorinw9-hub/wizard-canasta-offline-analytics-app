import { describe, it } from 'vitest';
import { UNIT_TESTS } from '../src/selftest/unit';

const groups = [...new Set(UNIT_TESTS.map((t) => t.group))];
for (const g of groups) {
  describe(g, () => {
    for (const t of UNIT_TESTS.filter((x) => x.group === g)) it(t.name, t.fn);
  });
}
