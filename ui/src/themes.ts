export interface Theme {
  id: string;
  label: string;
  colors: {
    bgPrimary: string;
    bgElevated: string;
    bgCard: string;
    bgUser: string;
    bgInput: string;
    bgHover: string;
    bgTool: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentWarm: string;
    border: string;
    borderSubtle: string;
    toolBorder: string;
    error: string;
  };
}

export const THEMES: Record<string, Theme> = {
  'midnight-peach': {
    id: 'midnight-peach',
    label: 'Midnight Peach',
    colors: {
      bgPrimary: '#1c1b22',
      bgElevated: '#24222a',
      bgCard: '#24222a',
      bgUser: '#2a2830',
      bgInput: '#2a2830',
      bgHover: '#33303a',
      bgTool: '#24222a',
      textPrimary: '#e8e4df',
      textSecondary: '#b0aaa0',
      textMuted: '#6a6670',
      accent: '#e07850',
      accentWarm: '#e07850',
      border: '#35333d',
      borderSubtle: '#2e2c36',
      toolBorder: '#35333d',
      error: '#e85040',
    },
  },
  arctic: {
    id: 'arctic',
    label: 'Arctic',
    colors: {
      bgPrimary: '#f0f3f7',
      bgElevated: '#ffffff',
      bgCard: '#ffffff',
      bgUser: '#dce4ee',
      bgInput: '#ffffff',
      bgHover: '#d0d8e4',
      bgTool: '#f5f7fa',
      textPrimary: '#1a2030',
      textSecondary: '#3a4560',
      textMuted: '#7a8494',
      accent: '#0891b2',
      accentWarm: '#0891b2',
      border: '#c8d0da',
      borderSubtle: '#d8dfe8',
      toolBorder: '#c8d0da',
      error: '#dc4545',
    },
  },
  'terminal-amber': {
    id: 'terminal-amber',
    label: 'Terminal Amber',
    colors: {
      bgPrimary: '#1a1612',
      bgElevated: '#241f18',
      bgCard: '#241f18',
      bgUser: '#2d2820',
      bgInput: '#2d2820',
      bgHover: '#352f26',
      bgTool: '#241f18',
      textPrimary: '#f5d56e',
      textSecondary: '#d4a460',
      textMuted: '#8a7a5a',
      accent: '#f5d56e',
      accentWarm: '#f0a040',
      border: '#4a3f35',
      borderSubtle: '#362f26',
      toolBorder: '#5a4f45',
      error: '#e87040',
    },
  },
  vapor: {
    id: 'vapor',
    label: 'Vapor',
    colors: {
      bgPrimary: '#f3eff8',
      bgElevated: '#ffffff',
      bgCard: '#ffffff',
      bgUser: '#e4daf0',
      bgInput: '#ffffff',
      bgHover: '#d8cee6',
      bgTool: '#f7f3fc',
      textPrimary: '#2a1f3d',
      textSecondary: '#5a4870',
      textMuted: '#8a7ea0',
      accent: '#c04080',
      accentWarm: '#c04080',
      border: '#d0c4e0',
      borderSubtle: '#ddd4ea',
      toolBorder: '#d0c4e0',
      error: '#d04040',
    },
  },
};

export const DEFAULT_THEME_ID = 'midnight-peach';
const STORAGE_KEY = 'agent-playground-theme';

export function loadThemeId(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function saveThemeId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // localStorage unavailable
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  const c = theme.colors;
  root.style.setProperty('--color-bg-primary', c.bgPrimary);
  root.style.setProperty('--color-bg-elevated', c.bgElevated);
  root.style.setProperty('--color-bg-card', c.bgCard);
  root.style.setProperty('--color-bg-user', c.bgUser);
  root.style.setProperty('--color-bg-input', c.bgInput);
  root.style.setProperty('--color-bg-hover', c.bgHover);
  root.style.setProperty('--color-bg-tool', c.bgTool);
  root.style.setProperty('--color-text-primary', c.textPrimary);
  root.style.setProperty('--color-text-secondary', c.textSecondary);
  root.style.setProperty('--color-text-muted', c.textMuted);
  root.style.setProperty('--color-accent', c.accent);
  root.style.setProperty('--color-accent-warm', c.accentWarm);
  root.style.setProperty('--color-border', c.border);
  root.style.setProperty('--color-border-subtle', c.borderSubtle);
  root.style.setProperty('--color-tool-border', c.toolBorder);
  root.style.setProperty('--color-error', c.error);
}
