/**
 * Creates a Provider instance based on an agent definition's
 * providerId and model. Reads API keys from environment variables.
 */

import type { Provider } from '../providers/types';
import { OpenAIProvider } from '../providers/openai';
import { AnthropicProvider } from '../providers/anthropic';
import { GeminiProvider } from '../providers/gemini';

const PROVIDER_CLASSES: Record<string, new (apiKey: string, model: string) => Provider> = {
  openai: OpenAIProvider,
  anthropic: AnthropicProvider,
  gemini: GeminiProvider,
};

const ENV_KEY_MAP: Record<string, string> = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  gemini: 'GEMINI_API_KEY',
};

export function createProviderForAgent(providerId: string, model: string): Provider {
  const ProviderClass = PROVIDER_CLASSES[providerId];
  if (!ProviderClass) {
    throw new Error(`Unknown provider: "${providerId}". Supported: ${Object.keys(PROVIDER_CLASSES).join(', ')}`);
  }

  const envVar = ENV_KEY_MAP[providerId];
  const apiKey = process.env[envVar];
  if (!apiKey) {
    throw new Error(`Missing environment variable ${envVar} for provider "${providerId}"`);
  }

  return new ProviderClass(apiKey, model);
}
