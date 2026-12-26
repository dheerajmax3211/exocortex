import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { chatWithTools } from '@/lib/llm';
import { getLlmConfig } from '@/lib/server/llm-settings';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const cfg = await getLlmConfig();
    const hasKey = Boolean(cfg.apiKey && cfg.apiKey.trim());

    if (!hasKey && cfg.provider !== 'ollama' && cfg.provider !== 'local' && cfg.provider !== 'lmstudio') {
      return NextResponse.json({
        ok: false,
        provider: cfg.provider,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        status: 'missing_key',
        message: 'LLM_API_KEY is not set. Running in deterministic GraphRAG fallback mode.',
      });
    }

    const start = Date.now();
    try {
      await chatWithTools({
        system: 'Reply with OK.',
        messages: [{ role: 'user', content: 'ping' }],
        tools: [],
        maxSteps: 1,
      });
      const latencyMs = Date.now() - start;
      return NextResponse.json({
        ok: true,
        provider: cfg.provider,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        latencyMs,
        status: 'connected',
        message: `Connected to ${cfg.provider} (${cfg.model}) in ${latencyMs}ms`,
      });
    } catch (llmErr: any) {
      const latencyMs = Date.now() - start;
      const msg = llmErr?.message || String(llmErr);
      const is401 = msg.includes('401') || msg.toLowerCase().includes('unauthorized');
      return NextResponse.json({
        ok: false,
        provider: cfg.provider,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        latencyMs,
        status: is401 ? 'unauthorized' : 'error',
        message: is401
          ? `401 Unauthorized from ${cfg.provider}. Update LLM_API_KEY in your environment variables.`
          : msg.slice(0, 160),
      });
    }
  } catch (err: any) {
    return NextResponse.json({
      ok: false,
      status: 'unreachable',
      message: err?.message || 'Failed to reach LLM provider',
    });
  }
}
