import { getBrowserBrainStore, inferHistoricalEventDate, ingestMemoryLocally, isLocalFirstMode, updatePhoneCopy } from '@/lib/local-runtime/local-brain-client';
import { swapWords } from '@/lib/storage/forget';

const changed = () => window.dispatchEvent(new CustomEvent('vb:graph-updated', { detail: { source: 'memory' } }));

/** The memory itself is already safe; the second copy catches up with the next one if this fails. */
const copyToPhone = () => updatePhoneCopy().catch((e) => console.error('The phone copy was not updated:', e));

async function send(path: string, method: string, body?: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const said = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!res.ok) throw new Error(typeof said?.error === 'string' ? said.error : 'That did not work. Check your connection and try again.');
  return said ?? {};
}

/** Keeps the person's exact words, on this device or in their account, and gives back the memory's id. */
export async function saveMemory(text: string): Promise<string> {
  if (isLocalFirstMode()) {
    const { entry } = await ingestMemoryLocally(text, { source: 'typed' });
    await copyToPhone();
    return entry.id;
  }
  const { entryId } = await send('/api/brief', 'POST', { action: 'log_note', source: 'typed', text, eventDate: inferHistoricalEventDate(text) });
  changed();
  return String(entryId);
}

export async function removeMemory(id: string): Promise<void> {
  if (isLocalFirstMode()) {
    await (await getBrowserBrainStore()).forget(id);
    await copyToPhone();
  } else {
    await send(`/api/entries/${id}`, 'DELETE');
  }
  await (await import('@/lib/brain')).forgetTraces(id);
  changed();
}

/** Puts new words in place of the old ones. The memory keeps its date and its recording. */
export async function changeMemory(id: string, text: string): Promise<void> {
  if (isLocalFirstMode()) {
    const store = await getBrowserBrainStore();
    const old = (await store.listEntries()).find((e) => e.id === id);
    if (!old) throw new Error('That memory is not here any more.');
    await swapWords(store, old, () => ingestMemoryLocally(text, { source: old.source ?? undefined, eventDate: old.event_date ?? undefined, as: { id, enteredAt: old.entered_at ?? undefined } }));
    await copyToPhone();
  } else {
    await send(`/api/entries/${id}`, 'PATCH', { text });
  }
  await (await import('@/lib/brain')).forgetTraces(id, true);
  changed();
}
