/** Rechnet in ruhigen Momenten vor, was der nächste Seitenwechsel braucht: Kartenmuster und Siegchancen je Partie. */
import { useEffect } from 'react';
import { warmRosette } from './components/art';
import { usePlayerList, usePrepared } from './hooks';

/** Führt die Aufgaben einzeln in Leerlaufpausen aus; der Rückgabewert bricht ab. */
export function whenIdle(jobs: readonly (() => void)[], delay: number): () => void {
  let i = 0;
  let cancel = () => {};
  const plan = () => {
    if (i >= jobs.length) return;
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(step, { timeout: 2000 });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(step, 70);
      cancel = () => window.clearTimeout(id);
    }
  };
  const step = () => {
    jobs[i++]!();
    plan();
  };
  const id = window.setTimeout(plan, delay);
  cancel = () => window.clearTimeout(id);
  return () => cancel();
}

export function Warmup(): null {
  const prep = usePrepared();
  const players = usePlayerList();
  useEffect(
    () =>
      whenIdle(
        [
          ...[...players.filter((p) => !p.archived).map((p) => p.id), 'cross', 'wizard', 'canasta'].map((id) => () => warmRosette(id)),
          ...[...prep.canasta].reverse().map((e) => () => void prep.wpaCanasta(e)),
          ...[...prep.wizard].reverse().map((e) => () => void prep.wpaWizard(e)),
        ],
        1500,
      ),
    [prep, players],
  );
  return null;
}
