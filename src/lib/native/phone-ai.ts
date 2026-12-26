import { Capacitor, registerPlugin } from '@capacitor/core';
import { asOneMessage, type ChatTurn } from '@/lib/memory-reader';
import { MemoryTooLong } from '@/lib/readers';

/**
 * ready: it can answer now. preparing: the phone is still downloading it.
 * off: the person has not turned it on in the phone's settings. missing: this phone has none.
 */
export type PhoneAiState = 'ready' | 'preparing' | 'off' | 'missing';

interface PhoneAiPlugin {
  state(): Promise<{ state: PhoneAiState }>;
  read(options: { system: string; user: string }): Promise<{ reply: string }>;
}

const PhoneAi = registerPlugin<PhoneAiPlugin>('PhoneAi');

/** The AI that came with the phone: Apple's on an iPhone, Gemini Nano on Android. */
export async function phoneAiState(): Promise<PhoneAiState> {
  if (!Capacitor.isNativePlatform()) return 'missing';
  return PhoneAi.state().then((r) => r.state, () => 'missing');
}

export async function askPhoneAi([system, ...turns]: ChatTurn[]): Promise<string> {
  try {
    return (await PhoneAi.read({ system: system.content, user: asOneMessage(turns) })).reply;
  } catch (error) {
    if ((error as { code?: string }).code === 'TOO_LONG') throw new MemoryTooLong();
    throw error;
  }
}
