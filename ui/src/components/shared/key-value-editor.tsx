type KeyValuePair = { key: string; value: string };

type KeyValueEditorProps = {
  label: string;
  pairs: KeyValuePair[];
  onChange: (pairs: KeyValuePair[]) => void;
};

export default function KeyValueEditor({ label, pairs, onChange }: KeyValueEditorProps) {
  function updatePair(index: number, field: 'key' | 'value', val: string) {
    const updated = pairs.map((p, i) => (i === index ? { ...p, [field]: val } : p));
    onChange(updated);
  }

  function removePair(index: number) {
    onChange(pairs.filter((_, i) => i !== index));
  }

  function addPair() {
    onChange([...pairs, { key: '', value: '' }]);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className="font-pixel text-[9px] uppercase tracking-wider text-text-secondary">{label}</label>
      <div className="flex flex-col gap-2">
        {pairs.map((pair, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="text"
              value={pair.key}
              onChange={(e) => updatePair(i, 'key', e.target.value)}
              placeholder="Key"
              className="flex-1 bg-bg-input border border-border px-2 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent outline-none"
            />
            <input
              type="text"
              value={pair.value}
              onChange={(e) => updatePair(i, 'value', e.target.value)}
              placeholder="Value"
              className="flex-1 bg-bg-input border border-border px-2 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent outline-none"
            />
            <button type="button" onClick={() => removePair(i)} className="text-text-muted hover:text-error text-sm px-1">&times;</button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={addPair}
        className="text-xs text-text-muted hover:text-accent self-start mt-1"
      >
        + Add Header
      </button>
    </div>
  );
}
