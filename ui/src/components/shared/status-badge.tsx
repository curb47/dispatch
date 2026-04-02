import type { ResourceStatus } from '../../admin-types';

const STATUS_STYLES: Record<ResourceStatus, string> = {
  active: 'bg-green-900/50 text-green-400 border-green-700/50',
  draft: 'bg-amber-900/30 text-amber-400 border-amber-700/50',
  deprecated: 'bg-bg-elevated text-text-muted border-border',
};

type StatusBadgeProps = {
  status: ResourceStatus;
};

export default function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`inline-block font-pixel text-[8px] uppercase tracking-wider px-2 py-0.5 border ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
