import { cookies } from 'next/headers';
import { z } from 'zod';
import { resolveLlmConfig, type LlmConfig } from '../llm-config';
import { assertUrlSafeForFetch } from './url-safety';

export const LLM_COOKIE = 'vb_llm_cfg';

const savedConfig = z.object({
  provider: z.string(),
  baseUrl: z.string(),
  apiKey: z.string(),
  model: z.string(),
});

async function readSavedConfig(): Promise<LlmConfig | null> {
  let raw: string | undefined;
  try {
    raw = (await cookies()).get(LLM_COOKIE)?.value;
  } catch {
    return null; // Not inside a request: command-line scripts use the environment.
  }
  if (!raw) return null;
  try {
    return savedConfig.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** On a deployed site this rejects private and local network addresses. */
export async function assertCustomerLlmUrl(config: LlmConfig): Promise<void> {
  await assertUrlSafeForFetch(new URL(config.baseUrl));
}

/** The AI provider for the current request: the customer's own, or the server's. */
export async function getLlmConfig(): Promise<LlmConfig> {
  const saved = await readSavedConfig();
  const config = resolveLlmConfig(saved);
  if (saved) await assertCustomerLlmUrl(config);
  return config;
}
