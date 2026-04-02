import type { ReactNode } from 'react';
import type { ResourceStatus } from '../../admin-types';

type Column<T> = {
  key: string;
  label: string;
  render: (item: T) => ReactNode;
};

type ResourceListProps<T extends { id: string }> = {
  items: T[];
  loading: boolean;
  error: string | null;
  columns: Column<T>[];
  statusFilter: ResourceStatus | 'all';
  onStatusFilterChange: (status: ResourceStatus | 'all') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  resourceLabel: string;
};

const STATUSES: (ResourceStatus | 'all')[] = ['all', 'draft', 'active', 'deprecated'];

export default function ResourceList<T extends { id: string }>({
  items, loading, error, columns, statusFilter, onStatusFilterChange,
  searchQuery, onSearchChange, onEdit, onNew, resourceLabel,
}: ResourceListProps<T>) {
  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-pixel text-sm uppercase tracking-wider">{resourceLabel}</h2>
        <button
          onClick={onNew}
          className="px-4 py-2 text-sm bg-accent text-bg-primary font-semibold hover:brightness-110"
        >
          + New {resourceLabel.replace(/s$/i, '')}
        </button>
      </div>

      {/* Filters */}
      <div className="flex items-center justify-between mb-4 gap-4">
        <div className="flex gap-1">
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => onStatusFilterChange(s)}
              className={`px-3 py-1 font-pixel text-[8px] uppercase tracking-wider border ${
                statusFilter === s
                  ? 'bg-accent/20 text-accent border-accent/50'
                  : 'text-text-muted border-border hover:text-text-secondary'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search..."
          className="bg-bg-input border border-border px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent outline-none w-48"
        />
      </div>

      {/* Content */}
      {loading && <div className="text-text-muted text-sm py-8 text-center">Loading...</div>}
      {error && <div className="text-error text-sm py-8 text-center">{error}</div>}
      {!loading && !error && items.length === 0 && (
        <div className="text-text-muted text-sm py-8 text-center">No {resourceLabel.toLowerCase()} found.</div>
      )}
      {!loading && !error && items.length > 0 && (
        <div className="flex flex-col">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between py-3 px-4 border-b border-border-subtle hover:bg-bg-hover cursor-pointer"
              onClick={() => onEdit(item.id)}
            >
              <div className="flex items-center gap-6 flex-1 min-w-0">
                {columns.map((col) => (
                  <div key={col.key} className="shrink-0">{col.render(item)}</div>
                ))}
              </div>
              <span className="font-pixel text-[8px] text-text-muted uppercase tracking-wider hover:text-accent">
                Edit
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
