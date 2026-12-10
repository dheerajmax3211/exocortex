import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { setRuntimeLlmConfig, chatWithTools, getEnvConfig } from '@/lib/llm';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const provider = String(body.provider || 'openai').trim().toLowerCase();
    const baseUrl = String(body.baseUrl || '').trim();
    const apiKey = String(body.apiKey || '').trim();
    const model = String(body.model || '').trim();

    if (!model) {
      return NextResponse.json({ error: 'Model name is required' }, { status: 400 });
    }
    if (!apiKey && provider !== 'ollama' && provider !== 'local' && provider !== 'lmstudio') {
      return NextResponse.json({ error: 'API key is required for cloud providers' }, { status: 400 });
    }

    const previous = getEnvConfig();
    setRuntimeLlmConfig({ provider, baseUrl, apiKey, model });

    const start = Date.now();
    try {
      await chatWithTools({
        system: 'Reply with OK.',
        messages: [{ role: 'user', content: 'ping' }],
        tools: [],
        maxSteps: 1,
      });
      const latencyMs = Date.now() - start;

      const res = NextResponse.json({
        ok: true,
        provider,
        model,
        baseUrl: getEnvConfig().baseUrl,
        latencyMs,
        message: `Connected & saved! Using ${provider} (${model}) — ${latencyMs}ms`,
      });
      res.cookies.set('vb_llm_cfg', JSON.stringify({ provider, baseUrl, apiKey, model }), {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      });
      return res;
    } catch (err: any) {
      // Revert runtime override if validation failed
      setRuntimeLlmConfig(
        previous.apiKey ? { provider: previous.provider, baseUrl: previous.baseUrl, apiKey: previous.apiKey, model: previous.model } : null
      );
      return NextResponse.json(
        {
          ok: false,
          error: err?.message || 'Connection test failed — check API key, base URL, and model name.',
        },
        { status: 400 }
      );
    }
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to save LLM config' }, { status: 500 });
  }
}

export async function DELETE() {
  setRuntimeLlmConfig(null);
  const res = NextResponse.json({ ok: true, message: 'Reset to environment defaults.' });
  res.cookies.delete('vb_llm_cfg');
  return res;
}
