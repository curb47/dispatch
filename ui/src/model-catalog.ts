export type ModelOverride = {
  providerId: string;
  model: string;
} | null;

export type ModelOption = {
  id: string;
  label: string;
  providerId: string;
};

export type ProviderGroup = {
  providerId: string;
  label: string;
  models: ModelOption[];
};

export const MODEL_CATALOG: ProviderGroup[] = [
  {
    providerId: 'anthropic',
    label: 'Anthropic',
    models: [
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6', providerId: 'anthropic' },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', providerId: 'anthropic' },
      { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5', providerId: 'anthropic' },
    ],
  },
  {
    providerId: 'openai',
    label: 'OpenAI',
    models: [
      { id: 'gpt-5.4', label: 'GPT-5.4', providerId: 'openai' },
      { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini', providerId: 'openai' },
      { id: 'gpt-5.4-nano', label: 'GPT-5.4 Nano', providerId: 'openai' },
    ],
  },
  {
    providerId: 'gemini',
    label: 'Google',
    models: [
      { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview', providerId: 'gemini' },
      { id: 'gemini-3.1-flash-preview', label: 'Gemini 3.1 Flash Preview', providerId: 'gemini' },
      { id: 'gemini-3.1-flash-lite-preview', label: 'Gemini 3.1 Flash Lite Preview', providerId: 'gemini' },
    ],
  },
];

const STORAGE_KEY = 'agent-playground-model-override';

export function loadModelOverride(): ModelOverride {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ModelOverride) : null;
  } catch {
    return null;
  }
}

export function saveModelOverride(override: ModelOverride): void {
  try {
    if (override === null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(override));
    }
  } catch {
    // localStorage unavailable
  }
}
