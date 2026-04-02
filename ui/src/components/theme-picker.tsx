import { THEMES, type Theme } from '../themes';

interface ThemePickerProps {
  currentThemeId: string;
  onSelect: (id: string) => void;
}

export default function ThemePicker({ currentThemeId, onSelect }: ThemePickerProps) {
  return (
    <div>
      <p className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-muted mb-3">
        Theme
      </p>
      <div className="grid grid-cols-2 gap-2">
        {Object.values(THEMES).map((theme: Theme) => (
          <button
            key={theme.id}
            onClick={() => onSelect(theme.id)}
            className={`flex items-center gap-3 px-3 py-2.5 border text-left transition-colors hover:bg-bg-hover ${
              theme.id === currentThemeId
                ? 'border-accent bg-bg-hover'
                : 'border-border-subtle'
            }`}
          >
            <div className="flex gap-1 shrink-0">
              <span className="w-3 h-3 border border-border" style={{ background: theme.colors.bgPrimary }} />
              <span className="w-3 h-3 border border-border" style={{ background: theme.colors.accent }} />
              <span className="w-3 h-3 border border-border" style={{ background: theme.colors.textPrimary }} />
            </div>
            <span className="font-pixel font-bold text-[8px] uppercase tracking-wider text-text-secondary">
              {theme.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
