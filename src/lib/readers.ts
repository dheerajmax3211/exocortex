import { answerFromMemories, type ChatTurn, type ReadableMemory } from './memory-reader';
import type { MemoryEntryRecord, SymbolicAnswer } from './neuro-symbolic/types';

/** Thrown by an AI that was given more text than it can take in. */
export class MemoryTooLong extends Error {}

/** An AI that can read memories and answer from them. */
export interface Reader {
  id: 'computer' | 'phone' | 'cloud';
  /** Characters of memories to send, largest first. A smaller amount is tried when the AI says it was too much. */
  limits: number[];
  /** How long to wait for an answer. Left out when `read` gives up by itself. */
  waitMs?: number;
  read: (messages: ChatTurn[], memories: ReadableMemory[]) => Promise<string>;
}

function within<T>(ms: number | undefined, work: Promise<T>): Promise<T> {
  if (!ms) return work;
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('It took too long.')), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Asks each AI in turn and stops at the first that answers, so the rest never see the memories. */
export async function readWithFirst(
  readers: Reader[],
  args: { question: string; entries: MemoryEntryRecord[]; symbolic: SymbolicAnswer; speakAsMe: boolean; history?: ChatTurn[]; first?: string[]; portrait?: string },
): Promise<{ by: Reader['id']; answer: SymbolicAnswer } | null> {
  for (const reader of readers) {
    for (const maxChars of reader.limits) {
      try {
        const answer = await answerFromMemories({ ...args, maxChars, complete: (messages, memories) => within(reader.waitMs, reader.read(messages, memories)) });
        if (answer) return { by: reader.id, answer };
        break;
      } catch (error) {
        if (!(error instanceof MemoryTooLong)) break;
      }
    }
  }
  return null;
}
