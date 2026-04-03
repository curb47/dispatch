import { useState, useEffect, useCallback, useRef } from 'react';
import type { ResourceListParams, ResourceStatus } from '../admin-types';

type UseResourceListResult<T> = {
  items: T[];
  loading: boolean;
  error: string | null;
  statusFilter: ResourceStatus | 'all';
  setStatusFilter: (status: ResourceStatus | 'all') => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  refresh: () => void;
};

export function useResourceList<T>(
  listFn: (params?: ResourceListParams) => Promise<T[]>,
  defaultStatus: ResourceStatus | 'all' = 'all',
): UseResourceListResult<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ResourceStatus | 'all'>(defaultStatus);
  const [searchQuery, setSearchQuery] = useState('');
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (statusFilter === 'all') {
        // Agents API defaults to 'active' when no status is passed.
        // Fetch all three statuses in parallel and merge.
        const [draft, active, deprecated] = await Promise.all([
          listFn({ status: 'draft', q: searchQuery || undefined }),
          listFn({ status: 'active', q: searchQuery || undefined }),
          listFn({ status: 'deprecated', q: searchQuery || undefined }),
        ]);
        setItems([...draft, ...active, ...deprecated]);
      } else {
        const result = await listFn({ status: statusFilter, q: searchQuery || undefined });
        setItems(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [listFn, statusFilter, searchQuery]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(fetchItems, searchQuery ? 300 : 0);
    return () => clearTimeout(debounceRef.current);
  }, [fetchItems, searchQuery]);

  return { items, loading, error, statusFilter, setStatusFilter, searchQuery, setSearchQuery, refresh: fetchItems };
}
