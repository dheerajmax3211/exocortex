import type { ChatTurn, ReadableMemory } from '../memory-reader';

const CHOICE_KEY = 'exocortex_cloud_ai';

/** Off unless this person turned it on, because it sends memories away from this device. */
export const cloudAiIsOn = () => typeof window !== 'undefined' && localStorage.getItem(CHOICE_KEY) === 'on';

export function setCloudAi(on: boolean): void {
  if (on) localStorage.setItem(CHOICE_KEY, 'on');
  else localStorage.removeItem(CHOICE_KEY);
}

/** Whether this person could use cloud AI, or null when that cannot be found out. */
export async function cloudAiAccess(): Promise<{ signedIn: boolean; paid: boolean } | null> {
  return fetch('/api/ask/read').then((r) => (r.ok ? r.json() : null), () => null);
}

export async function askCloudAi(args: { question: string; memories: ReadableMemory[]; speakAsMe: boolean; history: ChatTurn[] }): Promise<string> {
  const res = await fetch('/api/ask/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      consent: true,
      question: args.question,
      speakAsMe: args.speakAsMe,
      history: args.history.slice(-4).map(({ role, content }) => ({ role, content: content.slice(0, 600) })),
      memories: args.memories.map(({ n, date, text }) => ({ n, date, text })),
    }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = await res.json().catch(() => null) as { reply?: string; error?: string } | null;
  if (!res.ok || !body?.reply) throw new Error(body?.error ?? `Cloud AI answered ${res.status}`);
  return body.reply;
}
