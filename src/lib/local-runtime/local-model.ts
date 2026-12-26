import type { ChatTurn } from '../memory-reader';

/** Ollama's own address. It is fixed so that memories can only ever go to this computer. */
const OLLAMA = 'http://localhost:11434';
const CHOICE_KEY = 'exocortex_local_model';
/** 7.7 GB to download; its makers say it runs in 16 GB of memory. */
export const SUGGESTED_MODEL = 'gemma4:12b';

const REPLY_SHAPE = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    answer: { type: 'string' },
    sources: { type: 'array', items: { type: 'integer' } },
  },
  required: ['found', 'answer', 'sources'],
};

export function getLocalModel(): string | null {
  return typeof window === 'undefined' ? null : localStorage.getItem(CHOICE_KEY);
}

export function setLocalModel(name: string | null): void {
  if (name) localStorage.setItem(CHOICE_KEY, name);
  else localStorage.removeItem(CHOICE_KEY);
}

/** The models that run on this computer, or null when Ollama is not running. */
export async function listLocalModels(base = OLLAMA): Promise<string[] | null> {
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const body = await res.json() as { models?: Array<{ name: string; remote_host?: string }> };
    return (body.models ?? [])
      // Ollama can pass questions on to its own servers. Those models are left out.
      .filter((m) => !m.remote_host && !/[:-]cloud$/i.test(m.name) && !/embed/i.test(m.name))
      .map((m) => m.name);
  } catch {
    return null;
  }
}

export async function askLocalModel(model: string, messages: ChatTurn[], base = OLLAMA): Promise<string> {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: false, format: REPLY_SHAPE, options: { temperature: 0, num_ctx: 8192 } }),
    // The first answer waits for the model to load from disk.
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
  const body = await res.json() as { message?: { content?: string } };
  return body.message?.content ?? '';
}
