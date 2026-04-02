import { MODEL_CATALOG, type ModelOverride } from '../model-catalog';

interface ModelPickerProps {
  override: ModelOverride;
  onChange: (override: ModelOverride) => void;
}

export default function ModelPicker({ override, onChange }: ModelPickerProps) {
  const isDefault = override === null;

  return (
    <div>
      <p className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-muted mb-3">
        Model Override
      </p>

      <div className="space-y-1 max-h-56 overflow-y-auto">
        {/* Agent Default option */}
        <button
          onClick={() => onChange(null)}
          className={`w-full text-left px-3 py-2.5 border transition-colors hover:bg-bg-hover ${
            isDefault ? 'border-accent bg-bg-hover' : 'border-transparent'
          }`}
        >
          <div className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-primary">
            Agent Default
          </div>
          <div className="text-xs text-text-muted mt-0.5">Use the model configured on each agent</div>
        </button>

        {/* Provider groups */}
        {MODEL_CATALOG.map((group) => (
          <div key={group.providerId}>
            <p className="font-pixel font-bold text-[8px] uppercase tracking-wider text-text-muted px-3 pt-2 pb-1">
              {group.label}
            </p>
            {group.models.map((model) => {
              const isSelected = !isDefault &&
                override.providerId === model.providerId &&
                override.model === model.id;
              return (
                <button
                  key={model.id}
                  onClick={() => onChange({ providerId: model.providerId, model: model.id })}
                  className={`w-full text-left px-3 py-2 border transition-colors hover:bg-bg-hover ${
                    isSelected ? 'border-accent bg-bg-hover' : 'border-transparent'
                  }`}
                >
                  <span className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-primary">
                    {model.label}
                  </span>
                  <span className="text-[10px] text-text-muted ml-2">{model.id}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
