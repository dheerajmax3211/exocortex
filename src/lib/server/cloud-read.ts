import { z } from 'zod';
import { asOneMessage, readerMessages } from '@/lib/memory-reader';

const MAX_CHARS = 15_000;

const Body = z.object({
  consent: z.unknown(),
  question: z.string().trim().min(1).max(2000),
  speakAsMe: z.boolean(),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).max(8),
  memories: z.array(z.object({ n: z.number().int(), date: z.string().max(40), text: z.string().max(MAX_CHARS) })).min(1).max(400),
}).refine((b) => b.memories.reduce((sum, m) => sum + m.text.length, 0) <= MAX_CHARS);

export interface CloudReadDeps {
  userId: string | null;
  paid: () => Promise<boolean>;
  limited: () => boolean;
  complete: (system: string, user: string) => Promise<string>;
}

/**
 * Lets a paying person's own memories be read by the cloud AI, after they agreed to it.
 * The server writes the instructions, and keeps nothing it is sent.
 */
export async function answerCloudRead(input: unknown, deps: CloudReadDeps): Promise<{ status: number; body: { reply?: string; error?: string } }> {
  const refuse = (status: number, error: string) => ({ status, body: { error } });
  if (!deps.userId) return refuse(401, 'Sign in to use cloud AI.');
  if ((input as { consent?: unknown } | null)?.consent !== true) return refuse(403, 'Cloud AI is off until you turn it on.');
  if (!(await deps.paid())) return refuse(402, 'Cloud AI is part of the paid plan.');
  if (deps.limited()) return refuse(429, 'That is a lot of questions at once. Try again in a minute.');

  const parsed = Body.safeParse(input);
  if (!parsed.success) return refuse(400, 'That question could not be read.');
  const { question, memories, speakAsMe, history } = parsed.data;
  const [system, ...turns] = readerMessages(question, memories.map((m) => ({ ...m, id: String(m.n) })), speakAsMe, history);
  try {
    return { status: 200, body: { reply: await deps.complete(system.content, asOneMessage(turns)) } };
  } catch (error) {
    console.error('[ask/read] cloud AI failed:', error instanceof Error ? error.message : error);
    return refuse(502, 'The cloud AI did not answer.');
  }
}
