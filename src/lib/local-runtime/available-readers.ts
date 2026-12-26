import { askPhoneAi, phoneAiState } from '@/lib/native/phone-ai';
import type { Reader } from '@/lib/readers';
import { askCloudAi, cloudAiIsOn } from './cloud-ai';
import { askLocalModel, getLocalModel } from './local-model';

/** The AIs that may read this person's memories, in order: ones on this device first, then the cloud if they allowed it. */
export async function availableReaders(args: { question: string; speakAsMe: boolean; history: Parameters<typeof askCloudAi>[0]['history'] }): Promise<Reader[]> {
  const readers: Reader[] = [];
  const model = getLocalModel();
  if (model) readers.push({ id: 'computer', limits: [14_000], read: (messages) => askLocalModel(model, messages) });
  // The phone's own AI takes in about 4,000 tokens, which is far fewer characters in some languages than in English.
  if ((await phoneAiState()) === 'ready') readers.push({ id: 'phone', limits: [6_000, 2_000], waitMs: 60_000, read: askPhoneAi });
  if (cloudAiIsOn()) readers.push({ id: 'cloud', limits: [14_000], read: (_, memories) => askCloudAi({ ...args, memories }) });
  return readers;
}
