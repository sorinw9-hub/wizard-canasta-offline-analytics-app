/** Siegchance einer Canasta-Partie: aktueller Balken und Verlauf je Hand – im Tracker und in den Partie-Details. */
import { useMemo } from 'react';
import { liveCanastaWp } from '../../../analytics/prepare';
import type { CanastaGame } from '../../../domain/types';
import { WinProbBar, WinProbHistory } from '../../charts/charts';
import { Card } from '../../components/ui';
import { usePrepared } from '../../hooks';

export function CanastaWinProbCard({ game, labels, shorts, colors, height = 170, className }: { game: CanastaGame; labels: string[]; shorts: string[]; colors: string[]; height?: number; className?: string }) {
  const prep = usePrepared();
  const wp = useMemo(() => liveCanastaWp(game, prep.canWp), [game, prep.canWp]);
  const played = game.hands.length;
  const last = wp[wp.length - 1] ?? [];
  const items = game.config.sides.map((_, i) => ({ id: String(i), label: labels[i] ?? '', short: shorts[i] ?? '', color: colors[i] ?? '#94A3B8' }));
  return (
    <Card
      className={className}
      title="Siegchance"
      subtitle={game.status === 'finished' ? 'Verlauf je Hand' : played > 0 ? `nach Hand ${played} · ▲▼ durch Hand ${played}` : 'vor der ersten Hand'}
      info="winProb"
      n={played}
    >
      <WinProbBar items={items.map((it, i) => ({ ...it, short: it.label, p: last[i] ?? 0 }))} prev={wp[wp.length - 2]} />
      {wp.length >= 2 && (
        <div className="mt-3 border-t border-white/[0.06] pt-2">
          <WinProbHistory
            items={items}
            history={wp}
            height={height}
            legend={false}
            xLabel={(i) => (i === 0 ? 'Start' : `H${i}`)}
            tipTitle={(i) => (i === 0 ? 'Vor der ersten Hand' : `Nach Hand ${i}`)}
            ariaLabel="Verlauf der Siegchance je Hand"
          />
        </div>
      )}
    </Card>
  );
}
