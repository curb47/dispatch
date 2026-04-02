type Option = {
  id: string;
  name: string;
};

type MultiSelectPillsProps = {
  options: Option[];
  selected: string[];
  onChange: (selected: string[]) => void;
  loading?: boolean;
};

export default function MultiSelectPills({ options, selected, onChange, loading }: MultiSelectPillsProps) {
  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  }

  if (loading) return <div className="text-text-muted text-sm">Loading...</div>;
  if (options.length === 0) return <div className="text-text-muted text-sm">None available</div>;

  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const isSelected = selected.includes(opt.id);
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => toggle(opt.id)}
            className={`px-3 py-1 text-xs border transition-colors ${
              isSelected
                ? 'bg-accent/15 text-accent border-accent/40'
                : 'bg-bg-input text-text-muted border-border hover:text-text-secondary hover:border-border'
            }`}
          >
            {isSelected && <span className="mr-1">&#10003;</span>}
            {opt.name}
          </button>
        );
      })}
    </div>
  );
}
