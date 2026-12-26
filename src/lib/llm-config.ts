export interface LlmConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

type ServerEnv = Partial<Record<'LLM_PROVIDER' | 'LLM_BASE_URL' | 'LLM_API_KEY' | 'LLM_MODEL', string>>;

const DEFAULTS: Record<string, { baseUrl: string; apiKey: string; model: string }> = {
  ollama: { baseUrl: 'http://localhost:11434', apiKey: 'ollama', model: 'llama3.2' },
  local: { baseUrl: 'http://localhost:1234', apiKey: 'local', model: 'local-model' },
  lmstudio: { baseUrl: 'http://localhost:1234', apiKey: 'local', model: 'local-model' },
  commandcode: { baseUrl: 'https://api.commandcode.ai', apiKey: '', model: 'deepseek/deepseek-v4-flash' },
};
const OPENAI_COMPATIBLE = { baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-flash' };

/**
 * A customer's setting and the server's environment are never mixed: combining
 * them would send the server's key to a customer's address, or the reverse.
 */
export function resolveLlmConfig(
  customer: LlmConfig | null,
  env: ServerEnv = process.env as ServerEnv,
): LlmConfig {
  const source = customer ?? {
    provider: env.LLM_PROVIDER || '',
    baseUrl: env.LLM_BASE_URL || '',
    apiKey: env.LLM_API_KEY || '',
    model: env.LLM_MODEL || '',
  };
  const provider = (source.provider || 'openai').toLowerCase();
  const defaults = DEFAULTS[provider] ?? OPENAI_COMPATIBLE;
  return {
    provider,
    baseUrl: source.baseUrl || defaults.baseUrl,
    apiKey: source.apiKey || defaults.apiKey,
    model: source.model || defaults.model,
  };
}
