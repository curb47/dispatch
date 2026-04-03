const NAV_ITEMS = [
  { path: '/admin/agents', label: 'Agents', icon: '◈' },
  { path: '/admin/tools', label: 'Tools', icon: '⚙' },
  { path: '/admin/skills', label: 'Skills', icon: '✦' },
  { path: '/admin/workflows', label: 'Workflows', icon: '◇' },
  { path: '/admin/metrics', label: 'Metrics', icon: '▤' },
];

type AdminSidebarProps = {
  currentPath: string;
  navigate: (to: string) => void;
};

export default function AdminSidebar({ currentPath, navigate }: AdminSidebarProps) {
  return (
    <>
      {/* Mobile: Horizontal tabs */}
      <div className="md:hidden border-b border-border bg-bg-elevated flex gap-0 overflow-x-auto">
        {NAV_ITEMS.map(({ path, label, icon }) => {
          const active = currentPath.startsWith(path);
          return (
            <button
              key={path}
              type="button"
              onClick={() => navigate(path)}
              className={`flex items-center gap-1.5 px-3 py-3 text-xs whitespace-nowrap border-b-2 ${
                active
                  ? 'text-accent border-accent'
                  : 'text-text-secondary border-transparent hover:text-text-primary'
              }`}
            >
              <span>{icon}</span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Desktop: Vertical sidebar */}
      <nav className="hidden md:flex w-[180px] shrink-0 border-r border-border bg-bg-elevated p-4 flex-col gap-1">
        <span className="font-pixel text-[8px] uppercase tracking-wider text-text-muted mb-3 px-2">
          Manage
        </span>
        {NAV_ITEMS.map(({ path, label, icon }) => {
          const active = currentPath.startsWith(path);
          return (
            <button
              key={path}
              type="button"
              onClick={() => navigate(path)}
              className={`flex items-center gap-2.5 px-2 py-2 text-sm text-left rounded-sm ${
                active
                  ? 'text-accent bg-accent/10'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
              }`}
            >
              <span className="text-xs">{icon}</span>
              {label}
            </button>
          );
        })}
      </nav>
    </>
  );
}
