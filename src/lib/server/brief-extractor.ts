import { chatWithTools } from '@/lib/llm';
import type { LlmConfig } from '@/lib/llm-config';

export interface StructuredBriefExtraction {
  clients: Array<{ name: string; roleOrOrg?: string }>;
  promises: Array<{ owner: 'you' | 'client'; text: string; verbatimQuote: string }>;
  metrics: Array<{ label: string; value: string; verbatimQuote: string }>;
  nextCallDate?: string | null;
}

/**
 * Verifies that a quote returned by an LLM actually exists verbatim inside the raw note
 * (case-insensitive whitespace-normalized substring check) so invented quotes are rejected.
 */
export function isVerbatimSubstring(rawText: string, quote: string): boolean {
  const normRaw = rawText.replace(/\s+/g, ' ').trim().toLowerCase();
  const normQuote = String(quote || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (normQuote.length < 6) return false;
  return normRaw.includes(normQuote);
}

/**
 * Optional LLM-assisted structured extraction for messy post-call notes.
 * Fails gracefully to `null` when no LLM key is configured or provider is unreachable,
 * letting the deterministic Neuro-Symbolic engine run instantaneously.
 */
export async function extractBriefStructureWithLlm(
  rawText: string,
  config?: LlmConfig
): Promise<StructuredBriefExtraction | null> {
  const hasKey = Boolean(config?.apiKey || process.env.LLM_API_KEY || config?.provider === 'ollama');
  if (!hasKey || rawText.trim().length < 15) return null;

  try {
    const res = await chatWithTools({
      config,
      system:
        'You extract structured client call data strictly from the note provided. Return ONLY valid JSON matching: ' +
        '{"clients":[{"name":"","roleOrOrg":""}],"promises":[{"owner":"you|client","text":"","verbatimQuote":""}],"metrics":[{"label":"","value":"","verbatimQuote":""}],"nextCallDate":"YYYY-MM-DD or null"}. ' +
        'Every verbatimQuote MUST be copied character-for-character from the user note. Never invent facts.',
      messages: [{ role: 'user', content: rawText }],
      tools: [],
      maxSteps: 1,
    });

    const content = String(res?.content || '').trim();
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);

    const clients = Array.isArray(parsed.clients)
      ? parsed.clients
          .filter((c: any) => typeof c?.name === 'string' && c.name.trim().length >= 2)
          .map((c: any) => ({
            name: c.name.trim(),
            roleOrOrg: typeof c.roleOrOrg === 'string' && c.roleOrOrg.trim() ? c.roleOrOrg.trim() : undefined,
          }))
      : [];

    const promises = Array.isArray(parsed.promises)
      ? parsed.promises
          .filter(
            (p: any) =>
              typeof p?.text === 'string' &&
              typeof p?.verbatimQuote === 'string' &&
              isVerbatimSubstring(rawText, p.verbatimQuote)
          )
          .map((p: any) => ({
            owner: p.owner === 'client' ? ('client' as const) : ('you' as const),
            text: p.text.trim(),
            verbatimQuote: p.verbatimQuote.trim(),
          }))
      : [];

    const metrics = Array.isArray(parsed.metrics)
      ? parsed.metrics
          .filter(
            (m: any) =>
              typeof m?.label === 'string' &&
              typeof m?.value === 'string' &&
              typeof m?.verbatimQuote === 'string' &&
              isVerbatimSubstring(rawText, m.verbatimQuote)
          )
          .map((m: any) => ({
            label: m.label.trim(),
            value: m.value.trim(),
            verbatimQuote: m.verbatimQuote.trim(),
          }))
      : [];

    const nextCallDate =
      typeof parsed.nextCallDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.nextCallDate)
        ? parsed.nextCallDate
        : null;

    return { clients, promises, metrics, nextCallDate };
  } catch {
    return null;
  }
}
