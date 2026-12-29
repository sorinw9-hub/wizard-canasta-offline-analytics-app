export class AssertionError extends Error {}

export function ok(cond: unknown, msg = 'Bedingung verletzt'): asserts cond {
  if (!cond) throw new AssertionError(msg);
}

export function eq<T>(actual: T, expected: T, msg = ''): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new AssertionError(`${msg} erwartet ${e}, erhalten ${a}`.trim());
}

export function near(actual: number, expected: number, eps = 1e-9, msg = ''): void {
  if (!(Math.abs(actual - expected) <= eps)) throw new AssertionError(`${msg} erwartet ≈${expected} (±${eps}), erhalten ${actual}`.trim());
}

export interface TestCase {
  group: string;
  name: string;
  fn: () => void;
}

export interface TestResult {
  group: string;
  name: string;
  ok: boolean;
  ms: number;
  error?: string;
}

export function runCases(cases: readonly TestCase[]): TestResult[] {
  return cases.map((c) => {
    const t0 = performance.now();
    try {
      c.fn();
      return { group: c.group, name: c.name, ok: true, ms: performance.now() - t0 };
    } catch (e) {
      return { group: c.group, name: c.name, ok: false, ms: performance.now() - t0, error: e instanceof Error ? e.message : String(e) };
    }
  });
}

/** Tiefensuche nach NaN / ±Infinity / undefined in beliebigen Strukturen. */
export function findBadValues(root: unknown, path = '$', out: string[] = [], seen = new WeakSet<object>(), limit = 25): string[] {
  if (out.length >= limit) return out;
  if (root === undefined) {
    out.push(`${path} = undefined`);
    return out;
  }
  if (typeof root === 'number') {
    if (!Number.isFinite(root)) out.push(`${path} = ${root}`);
    return out;
  }
  if (typeof root !== 'object' || root === null) return out;
  if (seen.has(root)) return out;
  seen.add(root);
  if (root instanceof Map) {
    for (const [k, v] of root) findBadValues(v, `${path}<${String(k)}>`, out, seen, limit);
    return out;
  }
  if (root instanceof Set) return out;
  if (ArrayBuffer.isView(root)) return out;
  if (Array.isArray(root)) {
    root.forEach((v, i) => findBadValues(v, `${path}[${i}]`, out, seen, limit));
    return out;
  }
  for (const [k, v] of Object.entries(root)) {
    if (typeof v === 'function') continue;
    findBadValues(v, `${path}.${k}`, out, seen, limit);
  }
  return out;
}

const PCT_KEYS = new Set(['rate', 'winRate', 'podiumRate', 'placement', 'purity', 'goOutRate', 'concealedRate', 'negRate', 'lo', 'hi', 'hitRate', 'baseline', 'last5']);

/** Prüft, dass alle Prozent-Felder in [0, 100] liegen. */
export function findOutOfRangePercents(root: unknown, path = '$', out: string[] = [], seen = new WeakSet<object>()): string[] {
  if (typeof root !== 'object' || root === null || seen.has(root)) return out;
  seen.add(root);
  const visit = (k: string, v: unknown, p: string) => {
    if (typeof v === 'number' && PCT_KEYS.has(k) && !(v >= 0 && v <= 100)) out.push(`${p} = ${v}`);
    else findOutOfRangePercents(v, p, out, seen);
  };
  if (root instanceof Map) for (const [k, v] of root) visit(String(k), v, `${path}<${String(k)}>`);
  else if (Array.isArray(root)) root.forEach((v, i) => findOutOfRangePercents(v, `${path}[${i}]`, out, seen));
  else for (const [k, v] of Object.entries(root)) visit(k, v, `${path}.${k}`);
  return out;
}
