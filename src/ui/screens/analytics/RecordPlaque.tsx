/** Rekordtafel: große Zahl in der Farbe der Person, das Motiv des Rekords eingelassen im Hintergrund */
import type { ReactNode } from 'react';
import type { RecordItem } from '../../../analytics/crossAnalytics';
import type { Player } from '../../../domain/types';
import { IconBolt, IconBomb, IconCards, IconFlame, IconHourglass, IconLayers, IconMoon, IconRocket, IconTrend, IconTrophy } from '../../components/icons';
import { Avatar } from '../../components/ui';

const ICON: Record<string, (p: { size?: number }) => ReactNode> = {
  'wiz-high': IconTrophy,
  'wiz-low': IconMoon,
  'wiz-late': IconHourglass,
  'wiz-streak': IconFlame,
  'wiz-wpa': IconBolt,
  'wiz-comeback': IconRocket,
  'can-high': IconCards,
  'can-hand': IconLayers,
  'can-ded': IconBomb,
  'can-comeback': IconRocket,
};

export function RecordPlaque({ r, players, onClick }: { r: RecordItem; players: Map<string, Player>; onClick?: () => void }) {
  const Icon = ICON[r.key] ?? IconTrend;
  const [big, ...unit] = r.display.split(/\s/);
  const color = (i: number) => players.get(r.playerIds[i] ?? r.playerIds[0]!)?.color ?? '#64748B';
  return (
    <button type="button" disabled={!onClick} onClick={onClick} className="press plaque" style={{ '--c': color(0), '--c2': color(1) } as React.CSSProperties}>
      <span className="plaque-ico" aria-hidden="true">
        <Icon size={104} />
      </span>
      <span className="line-clamp-3 pr-6 text-[13px] leading-tight font-medium text-white/85">{r.label}</span>
      <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5 pt-3">
        <span className="num text-[30px] leading-none text-white">{big}</span>
        {unit.length > 0 && <span className="text-[13px] font-semibold text-white/85">{unit.join(' ')}</span>}
      </span>
      <span className="mt-2.5 flex min-w-0 max-w-full items-center gap-2">
        <span className="flex shrink-0 -space-x-2">
          {r.playerIds.slice(0, 3).map((id) => (
            <Avatar key={id} player={players.get(id)} size={26} solid className="ring-2 ring-black/30" />
          ))}
        </span>
        <span className="line-clamp-2 min-w-0 text-[13px] leading-tight font-semibold break-words text-white">{r.playerIds.map((id) => players.get(id)?.name ?? '?').join(' & ')}</span>
      </span>
    </button>
  );
}
