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
      <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
        <h2 className="font-pixel text-xs sm:text-sm uppercase tracking-wider">{resourceLabel}</h2>
        <button
          onClick={onNew}
          className="px-3 sm:px-4 py-2 text-xs sm:text-sm bg-accent text-bg-primary font-semibold hover:brightness-110 whitespace-nowrap"
        >
          + New
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-4">
        <div className="flex flex-wrap gap-1">
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => onStatusFilterChange(s)}
              className={`px-2 sm:px-3 py-1 font-pixel text-[7px] sm:text-[8px] uppercase tracking-wider border ${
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
          className="bg-bg-input border border-border px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent outline-none w-full sm:w-48"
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
          {/* Desktop column headers */}
          <div className="hidden sm:flex sm:items-center py-2 px-4 border-b border-border">
            {columns.map((col, idx) => (
              <div key={col.key} className={`${idx === 0 ? 'flex-1' : 'w-40 shrink-0'} text-[8px] text-text-muted uppercase tracking-wider font-pixel`}>
                {col.label}
              </div>
            ))}
            <div className="text-[8px] text-text-muted uppercase tracking-wider font-pixel shrink-0 w-16 text-right">
              Action
            </div>
          </div>

          {/* Rows */}
          <div className="flex flex-col gap-3 sm:gap-0">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className="flex flex-col sm:flex-row sm:items-center py-4 sm:py-3 px-4 sm:px-4 border border-border sm:border-b sm:border-x-0 sm:border-t-0 bg-bg-card sm:bg-transparent hover:bg-bg-hover cursor-pointer rounded-sm sm:rounded-none gap-3 sm:gap-0 text-left w-full"
                onClick={() => onEdit(item.id)}
              >
                <div className="flex flex-col sm:flex-row sm:items-center w-full">
                  {columns.map((col, idx) => (
                    <div key={col.key} className={`${idx === 0 ? 'flex-1 flex flex-col' : 'hidden sm:flex sm:flex-col w-40 shrink-0'}`}>
                      {/* Mobile labels only */}
                      {idx > 0 && <span className="text-[8px] text-text-muted uppercase tracking-wider mb-0.5 sm:hidden">{col.label}</span>}
                      <div className="overflow-hidden">
                        {col.render(item)}
                      </div>
                    </div>
                  ))}
                </div>
                <span className="font-pixel text-[8px] text-text-muted uppercase tracking-wider hover:text-accent self-start sm:self-center ml-auto sm:ml-0 shrink-0 w-16 sm:text-right">
                  Edit
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
